/** Workspace-owned PTYs: one retained process and bounded replay log per workspace. */
import { StringDecoder } from 'node:string_decoder'
import { ProjectScriptsError, diagnostic } from './errors.js'

const MIN_COLS = 20
const MAX_COLS = 400
const MIN_ROWS = 4
const MAX_ROWS = 200
const DEFAULT_COLS = 80
const DEFAULT_ROWS = 24
const MAX_BUFFER_BYTES = 256 * 1024
const MAX_EVENT_BYTES = 32 * 1024
const GRACE_MS = 5000

function errorInfo(code, error, fallback) {
  return { code, message: diagnostic(error, fallback) }
}

function splitUtf8(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return [text]
  const pieces = []
  let current = ''
  let bytes = 0
  for (const char of text) {
    const size = Buffer.byteLength(char, 'utf8')
    if (current.length > 0 && bytes + size > maxBytes) {
      pieces.push(current)
      current = ''
      bytes = 0
    }
    current += char
    bytes += size
  }
  if (current.length > 0) pieces.push(current)
  return pieces
}

function publicInfo(ws) {
  return {
    workspaceId: ws.id,
    generation: ws.generation,
    status: ws.status,
    script: ws.script,
    command: ws.command,
    exitCode: ws.exitCode,
    signal: ws.signal,
    error: ws.error,
    cols: ws.cols,
    rows: ws.rows,
    seq: ws.seq,
    hasRun: ws.script !== null,
    startedAt: ws.startedAt,
    endedAt: ws.endedAt,
  }
}

function newWorkspace(id) {
  return {
    id,
    generation: 0,
    status: 'idle',
    script: null,
    command: null,
    exitCode: null,
    signal: null,
    error: null,
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    seq: 0,
    run: null,
    output: [],
    outputBytes: 0,
    truncated: false,
    subscribers: new Set(),
    startedAt: null,
    endedAt: null,
  }
}

/**
 * Owns the only PTY for each workspace. Browser followers and Sessions attach to this state
 * instead of owning processes, so switching views never ends a service.
 */
export class WorkspaceTerminalManager {
  /**
   * @param {object} options
   * @param {(spec: object) => Promise<any>} options.spawnTerminal - ctx.subprocess.spawnTerminal.
   * @param {number} [options.scrollbackBytes] - retained replay bound for one run.
   * @param {{error: Function}=} [options.logger] - Host diagnostic sink.
   */
  constructor({ spawnTerminal, scrollbackBytes = MAX_BUFFER_BYTES, logger = console }) {
    if (typeof spawnTerminal !== 'function') throw new TypeError('spawnTerminal is required')
    this.spawnTerminal = spawnTerminal
    this.scrollbackBytes = scrollbackBytes
    this.logger = logger
    this.workspaces = new Map()
    this.chains = new Map()
    this.pendingSpawns = new Set()
    this.cleanupFailures = []
    this.disposed = false
  }

  get(workspaceId) {
    return this.workspaces.get(workspaceId)
  }

  _workspace(workspaceId) {
    let ws = this.workspaces.get(workspaceId)
    if (ws === undefined) {
      ws = newWorkspace(workspaceId)
      this.workspaces.set(workspaceId, ws)
    }
    return ws
  }

  _assertOpen() {
    if (this.disposed) throw new ProjectScriptsError('disposed', 503, 'Project service manager is shutting down')
  }

  _serialize(workspaceId, task) {
    const previous = this.chains.get(workspaceId) ?? Promise.resolve()
    const result = previous.catch(() => {}).then(() => {
      this._assertOpen()
      return task()
    })
    const tail = result.catch(() => {})
    this.chains.set(workspaceId, tail)
    const release = () => {
      if (this.chains.get(workspaceId) === tail) this.chains.delete(workspaceId)
    }
    result.then(release, release)
    return result
  }

  _emit(ws, event) {
    for (const listener of [...ws.subscribers]) {
      try {
        listener(event)
      } catch (error) {
        this.logger.error?.('[project-scripts] terminal subscriber failed:', error)
        ws.subscribers.delete(listener)
      }
    }
  }

  _publish(ws) {
    this._emit(ws, { type: 'state', info: publicInfo(ws) })
  }

  getInfo(workspaceId) {
    const ws = this.workspaces.get(workspaceId)
    return ws === undefined ? publicInfo(newWorkspace(workspaceId)) : publicInfo(ws)
  }

  activeWorkspaceIds() {
    return [...this.workspaces.values()].filter(ws => ws.run !== null).map(ws => ws.id)
  }

  /**
   * Attach one follower. The snapshot is captured synchronously before any later output event.
   * @returns {{snapshot: object, unsubscribe: () => void}}
   */
  subscribe(workspaceId, listener) {
    this._assertOpen()
    const ws = this._workspace(workspaceId)
    ws.subscribers.add(listener)
    return {
      snapshot: {
        info: publicInfo(ws),
        output: ws.output.map(part => part.data).join(''),
        truncated: ws.truncated,
        generation: ws.generation,
        seq: ws.seq,
      },
      unsubscribe: () => {
        ws.subscribers.delete(listener)
      },
    }
  }

  _clearRun(ws, { generation, script, command }) {
    ws.generation = generation
    ws.script = script
    ws.command = command
    ws.status = 'starting'
    ws.exitCode = null
    ws.signal = null
    ws.error = null
    ws.output = []
    ws.outputBytes = 0
    ws.truncated = false
    ws.seq = 0
    ws.startedAt = Date.now()
    ws.endedAt = null
  }

  _appendOutput(ws, run, text) {
    if (ws.run !== run || text.length === 0) return
    for (const data of splitUtf8(text, MAX_EVENT_BYTES)) {
      const bytes = Buffer.byteLength(data, 'utf8')
      ws.seq += 1
      const seq = ws.seq
      ws.output.push({ seq, data, bytes })
      ws.outputBytes += bytes
      while (ws.outputBytes > this.scrollbackBytes && ws.output.length > 0) {
        const removed = ws.output.shift()
        ws.outputBytes -= removed.bytes
        ws.truncated = true
      }
      this._emit(ws, { type: 'output', generation: run.generation, seq, data })
    }
  }

  _startOutputPump(ws, run, handle) {
    const decoder = new StringDecoder('utf8')
    run.outputDone = (async () => {
      try {
        for await (const chunk of handle.output) {
          if (ws.run !== run) continue
          const text = typeof chunk === 'string' ? chunk : decoder.write(chunk)
          this._appendOutput(ws, run, text)
        }
        if (ws.run === run) this._appendOutput(ws, run, decoder.end())
      } catch (error) {
        run.outputError = error
        if (ws.run === run) {
          ws.status = 'failed'
          ws.error = errorInfo('output-failed', error, 'Terminal output ended unexpectedly')
          ws.endedAt = Date.now()
          this._publish(ws)
        }
      }
    })()
  }

  _watchCompletion(ws, run, handle) {
    void (async () => {
      let outcome
      let doneError
      try {
        outcome = await handle.done
      } catch (error) {
        doneError = error
        try {
          handle.output.destroy(error instanceof Error ? error : undefined)
        } catch {
          // The stream may already have ended; the exit failure itself remains authoritative.
        }
      }
      await run.outputDone
      if (ws.run !== run || run.stopping) return
      if (doneError === undefined && run.outputError !== undefined) doneError = run.outputError

      // The top-level process can exit before detached children release the PTY. Prove the whole
      // managed range is gone before publishing a restartable exit or spawning its replacement.
      let cleanupError
      try {
        await handle.terminate()
      } catch (error) {
        cleanupError = error
      }
      if (ws.run !== run || run.stopping) return
      if (cleanupError !== undefined) {
        ws.status = 'failed'
        ws.error = errorInfo('cleanup-failed', cleanupError, 'The terminal process tree did not stop')
        ws.endedAt = Date.now()
        this._publish(ws)
        return
      }

      ws.run = null
      ws.endedAt = Date.now()
      if (doneError !== undefined) {
        ws.status = 'failed'
        ws.error = errorInfo('process-error', doneError, 'The terminal process ended abnormally')
      } else {
        ws.status = 'exited'
        ws.exitCode = outcome.exitCode
        ws.signal = outcome.signal
        ws.error = null
      }
      this._publish(ws)
    })().catch(error => {
      this.logger.error?.('[project-scripts] terminal completion handler failed:', error)
    })
  }

  async _spawn(ws, launch) {
    this._assertOpen()
    const run = {
      generation: ws.generation + 1,
      script: launch.script,
      handle: null,
      stopping: false,
      outputDone: null,
    }
    ws.run = run
    this._clearRun(ws, { generation: run.generation, script: launch.script, command: launch.command })
    this._publish(ws)
    this._emit(ws, { type: 'reset', generation: run.generation, info: publicInfo(ws) })

    let handle
    const pending = { controller: new AbortController(), handle: null, workspaceId: ws.id }
    this.pendingSpawns.add(pending)
    try {
      handle = await this.spawnTerminal({
        argv: launch.argv,
        cwd: launch.cwd,
        rows: ws.rows,
        cols: ws.cols,
        terminalType: 'xterm-256color',
        graceMs: GRACE_MS,
        signal: pending.controller.signal,
      })
    } catch (error) {
      if (ws.run === run) {
        ws.run = null
        ws.status = 'failed'
        ws.error = errorInfo('spawn-failed', error, 'The project service could not start')
        ws.endedAt = Date.now()
        this._publish(ws)
      }
      if (this.disposed) throw new ProjectScriptsError('disposed', 503, 'Project service manager is shutting down')
      throw new ProjectScriptsError('spawn-failed', 502, diagnostic(error, 'The project service could not start'))
    } finally {
      this.pendingSpawns.delete(pending)
    }
    pending.handle = handle

    if (this.disposed || ws.run !== run) {
      try {
        await this._terminateVerified(handle, 2)
      } catch (error) {
        this.cleanupFailures.push(error)
        if (this.disposed) throw new ProjectScriptsError('cleanup-failed', 500, diagnostic(error, 'The late terminal process did not stop'))
        this.logger.error?.('[project-scripts] could not release a superseded terminal:', error)
      }
      if (this.disposed) throw new ProjectScriptsError('disposed', 503, 'Project service manager is shutting down')
      return
    }

    run.handle = handle
    ws.status = 'running'
    this._publish(ws)
    this._startOutputPump(ws, run, handle)
    this._watchCompletion(ws, run, handle)
  }

  async _terminateVerified(handle, attempts) {
    let last
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        await handle.terminate()
        return
      } catch (error) {
        last = error
      }
    }
    throw last
  }

  async _stopActive(ws, finalStatus) {
    const run = ws.run
    if (run === null) {
      if (finalStatus !== null) {
        ws.status = finalStatus
        ws.endedAt = Date.now()
        this._publish(ws)
      }
      return
    }
    run.stopping = true
    ws.status = 'stopping'
    ws.endedAt = null
    this._publish(ws)
    try {
      await run.handle.terminate()
    } catch (error) {
      run.stopping = false
      ws.status = 'failed'
      ws.error = errorInfo('cleanup-failed', error, 'The terminal process tree did not stop')
      ws.endedAt = Date.now()
      this._publish(ws)
      throw new ProjectScriptsError('cleanup-failed', 500, diagnostic(error, 'The terminal process tree did not stop'))
    }
    if (ws.run === run) ws.run = null
    if (finalStatus !== null) {
      ws.status = finalStatus
      ws.exitCode = null
      ws.signal = null
      ws.error = null
      ws.endedAt = Date.now()
      this._publish(ws)
    }
  }

  /**
   * Replace any current service with the validated launch. The old tree must quiesce first.
   */
  start(workspaceId, launch) {
    return this._serialize(workspaceId, async () => {
      const ws = this._workspace(workspaceId)
      await this._stopActive(ws, null)
      await this._spawn(ws, launch)
      return publicInfo(ws)
    })
  }

  /**
   * Validate the retained script inside the serialized operation, so a bad manifest leaves the
   * current service untouched. Only then stop it and launch the fresh request.
   * @param {(script: string) => Promise<object>} prepare - Host-side manifest check and launch builder.
   */
  restart(workspaceId, prepare) {
    return this._serialize(workspaceId, async () => {
      const ws = this._workspace(workspaceId)
      if (ws.script === null) throw new ProjectScriptsError('no-script', 409, 'No project command has been selected yet')
      const launch = await prepare(ws.script)
      await this._stopActive(ws, null)
      await this._spawn(ws, launch)
      return publicInfo(ws)
    })
  }

  stop(workspaceId) {
    return this._serialize(workspaceId, async () => {
      const ws = this._workspace(workspaceId)
      await this._stopActive(ws, 'stopped')
      return publicInfo(ws)
    })
  }

  write(workspaceId, data) {
    return this._serialize(workspaceId, async () => {
      const ws = this._workspace(workspaceId)
      if (ws.status !== 'running' || ws.run?.handle == null) {
        throw new ProjectScriptsError('terminal-not-running', 409, 'The project service is not accepting input')
      }
      try {
        await ws.run.handle.write(data)
      } catch (error) {
        throw new ProjectScriptsError('input-failed', 500, diagnostic(error, 'Terminal input failed'))
      }
      return publicInfo(ws)
    })
  }

  resize(workspaceId, cols, rows) {
    if (!Number.isSafeInteger(cols) || cols < MIN_COLS || cols > MAX_COLS || !Number.isSafeInteger(rows) || rows < MIN_ROWS || rows > MAX_ROWS) {
      return Promise.reject(new ProjectScriptsError('invalid-size', 400, 'Terminal dimensions are outside the supported range'))
    }
    return this._serialize(workspaceId, async () => {
      const ws = this._workspace(workspaceId)
      if (ws.cols === cols && ws.rows === rows) return publicInfo(ws)
      if (ws.run?.handle != null && ws.status === 'running') {
        try {
          await ws.run.handle.resize(cols, rows)
        } catch (error) {
          throw new ProjectScriptsError('resize-failed', 500, diagnostic(error, 'Terminal resize failed'))
        }
      }
      ws.cols = cols
      ws.rows = rows
      this._publish(ws)
      return publicInfo(ws)
    })
  }

  /** Terminate every workspace service; called only when the Host plugin unloads or DSH exits. */
  async dispose() {
    if (this.disposed) return
    this.disposed = true
    const failures = []
    for (const pending of this.pendingSpawns) pending.controller.abort()
    for (const ws of this.workspaces.values()) {
      for (const listener of [...ws.subscribers]) {
        try {
          listener({ type: 'closed' })
        } catch {
          // A broken follower must not prevent process cleanup.
        }
      }
      ws.subscribers.clear()
      const run = ws.run
      if (run?.handle != null) {
        run.stopping = true
        try {
          await this._terminateVerified(run.handle, 2)
        } catch (error) {
          failures.push(error)
        }
      }
      ws.run = null
    }
    await Promise.allSettled([...this.chains.values()])
    failures.push(...this.cleanupFailures.splice(0))
    if (failures.length > 0) throw new AggregateError(failures, 'One or more project services did not stop')
  }
}

export const TERMINAL_LIMITS = Object.freeze({ minCols: MIN_COLS, maxCols: MAX_COLS, minRows: MIN_ROWS, maxRows: MAX_ROWS })
