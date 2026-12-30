import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { WorkspaceTerminalManager } from '../src/host/manager.js'

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))

function deferred() {
  return Promise.withResolvers()
}

class FakeHandle {
  constructor(pid) {
    this.pid = pid
    this.output = new PassThrough()
    this.exit = deferred()
    this.done = this.exit.promise
    this.writeCalls = []
    this.resizeCalls = []
    this.terminated = 0
    this.failTerminate = false
    this.terminateGate = undefined
  }

  write(data) {
    if (this.finished) throw new Error('terminal has exited')
    this.writeCalls.push(data)
  }

  resize(cols, rows) {
    this.resizeCalls.push([cols, rows])
  }

  finish({ code = 0, signal = null } = {}) {
    if (this.finished) return
    this.finished = true
    this.output.end()
    this.exit.resolve({ exitCode: code, signal })
  }

  async terminate() {
    this.terminated += 1
    if (this.terminateGate) await this.terminateGate.promise
    if (this.failTerminate) throw new Error('process still alive')
    this.finish({ code: null, signal: 'SIGTERM' })
  }
}

function fixture(options = {}) {
  const handles = []
  const specs = []
  const spawnTerminal = async spec => {
    if (options.failSpawn) throw new Error('executable missing')
    const handle = new FakeHandle(handles.length + 1)
    handles.push(handle)
    specs.push(spec)
    return handle
  }
  const logger = { error() {} }
  const manager = new WorkspaceTerminalManager({ spawnTerminal, scrollbackBytes: 10_000, logger, ...options })
  return { manager, handles, specs }
}

function launch(script = 'dev', command = `pnpm run ${script}`) {
  return { script, command, argv: ['pnpm', 'run', script], cwd: '/work/app' }
}

test('start owns one workspace PTY and publishes ordered bounded output', async () => {
  const { manager, handles, specs } = fixture({ scrollbackBytes: 12 })
  const events = []
  const attached = manager.subscribe('w1', event => events.push(event))
  assert.equal(attached.snapshot.info.status, 'idle')

  const info = await manager.start('w1', launch())
  assert.equal(info.status, 'running')
  assert.equal(info.script, 'dev')
  assert.equal(info.generation, 1)
  assert.equal(specs[0].cwd, '/work/app')
  assert.equal(specs[0].terminalType, 'xterm-256color')
  await handles[0].write('x')
  assert.deepEqual(handles[0].writeCalls, ['x'])
  await manager.write('w1', 'q')
  assert.deepEqual(handles[0].writeCalls, ['x', 'q'])
  await manager.resize('w1', 101, 33)
  assert.deepEqual(handles[0].resizeCalls, [[101, 33]])
  assert.equal(manager.getInfo('w1').cols, 101)

  handles[0].output.write('hello ')
  handles[0].output.write(Buffer.from('世界'))
  await tick()
  const chunks = events.filter(event => event.type === 'output')
  assert.equal(chunks[0].seq, 1)
  assert.equal(chunks.map(event => event.data).join(''), 'hello 世界')
  const latest = manager.subscribe('w1', () => {})
  assert.equal(latest.snapshot.output, 'hello 世界')
})

test('output decoding preserves split UTF-8, and eviction drops whole chunks', async () => {
  const { manager, handles } = fixture({ scrollbackBytes: 12 })
  await manager.start('w1', launch())
  const text = '😀'
  const bytes = Buffer.from(text)
  handles[0].output.write(bytes.subarray(0, 2))
  await tick()
  assert.equal(manager.subscribe('w1', () => {}).snapshot.output, '')
  handles[0].output.write(bytes.subarray(2))
  await tick()
  handles[0].output.write('a'.repeat(11))
  await tick()
  const snapshot = manager.subscribe('w1', () => {}).snapshot
  assert.equal(snapshot.truncated, true)
  assert.equal(snapshot.output, 'aaaaaaaaaaa')
})

test('restart waits for the old tree before spawning and reset clears the replay log', async () => {
  const { manager, handles } = fixture()
  await manager.start('w1', launch())
  handles[0].output.write('old output')
  await tick()
  handles[0].terminateGate = deferred()
  const pending = manager.restart('w1', async script => launch(script, 'pnpm run dev'))
  await tick()
  assert.equal(handles.length, 1)
  assert.equal(manager.getInfo('w1').status, 'stopping')
  handles[0].terminateGate.resolve()
  const info = await pending
  assert.equal(handles.length, 2)
  assert.equal(info.status, 'running')
  assert.equal(info.generation, 2)
  assert.equal(manager.subscribe('w1', () => {}).snapshot.output, '')
  assert.equal(manager.subscribe('w1', () => {}).snapshot.seq, 0)
  assert.equal(handles[0].terminated, 1)
})

test('a failed termination never leaves two services running; retry can recover', async () => {
  const { manager, handles } = fixture()
  await manager.start('w1', launch('dev'))
  handles[0].failTerminate = true
  await assert.rejects(manager.start('w1', launch('serve')), error => error.code === 'cleanup-failed')
  assert.equal(handles.length, 1)
  assert.equal(manager.getInfo('w1').status, 'failed')
  assert.equal(manager.getInfo('w1').error.code, 'cleanup-failed')

  handles[0].failTerminate = false
  const info = await manager.restart('w1', async () => launch('serve'))
  assert.equal(handles.length, 2)
  assert.equal(info.status, 'running')
  assert.equal(info.script, 'serve')
})

test('a failed manifest check on restart keeps the current service untouched', async () => {
  const { manager, handles } = fixture()
  await manager.start('w1', launch())
  await assert.rejects(manager.restart('w1', async () => {
    const error = new Error('gone')
    error.code = 'script-not-found'
    throw error
  }), error => error.code === 'script-not-found')
  assert.equal(handles.length, 1)
  assert.equal(handles[0].terminated, 0)
  assert.equal(manager.getInfo('w1').status, 'running')
})

test('natural exit publishes exit facts only after the tree is proven gone', async () => {
  const { manager, handles } = fixture()
  await manager.start('w1', launch())
  handles[0].output.write('finished')
  handles[0].finish({ code: 3 })
  await tick(10)
  const info = manager.getInfo('w1')
  assert.equal(info.status, 'exited')
  assert.equal(info.exitCode, 3)
  assert.equal(handles[0].terminated, 1)
  assert.equal(manager.subscribe('w1', () => {}).snapshot.output, 'finished')
  await assert.rejects(manager.write('w1', 'x'), error => error.code === 'terminal-not-running')
})

test('spawn failure is visible and stop/restart can recover', async () => {
  let fail = true
  const handles = []
  const manager = new WorkspaceTerminalManager({
    logger: { error() {} },
    spawnTerminal: async () => {
      if (fail) throw new Error('missing binary')
      const handle = new FakeHandle(1)
      handles.push(handle)
      return handle
    },
  })
  await assert.rejects(manager.start('w1', launch()), error => error.code === 'spawn-failed')
  assert.equal(manager.getInfo('w1').status, 'failed')
  assert.equal(manager.getInfo('w1').error.code, 'spawn-failed')
  assert.equal(manager.getInfo('w1').script, 'dev')
  await assert.rejects(manager.resize('w1', 1, 30), error => error.code === 'invalid-size')
  fail = false
  const info = await manager.restart('w1', async () => launch())
  assert.equal(info.status, 'running')
  assert.equal(handles.length, 1)
  const stopped = await manager.stop('w1')
  assert.equal(stopped.status, 'stopped')
  assert.equal(stopped.hasRun, true)
  assert.equal(stopped.exitCode, null)
})

test('dispose closes followers and terminates every workspace service', async () => {
  const { manager, handles } = fixture()
  const events = []
  manager.subscribe('w1', event => events.push(event))
  manager.subscribe('w2', event => events.push(event))
  await manager.start('w1', launch('dev'))
  await manager.start('w2', launch('serve'))
  await manager.dispose()
  assert.equal(handles[0].terminated, 1)
  assert.equal(handles[1].terminated, 1)
  assert.ok(events.some(event => event.type === 'closed'))
  await assert.rejects(manager.start('w1', launch()), error => error.code === 'disposed')
})

test('dispose aborts pending allocation and propagates late cleanup failure', async () => {
  const allocation = deferred()
  const handle = new FakeHandle(1)
  handle.failTerminate = true
  let receivedSignal
  const manager = new WorkspaceTerminalManager({
    logger: { error() {} },
    spawnTerminal: spec => {
      receivedSignal = spec.signal
      return allocation.promise
    },
  })
  const starting = manager.start('w1', launch())
  await tick()
  assert.ok(receivedSignal instanceof AbortSignal)
  const disposing = manager.dispose()
  assert.equal(receivedSignal.aborted, true)
  allocation.resolve(handle)
  await assert.rejects(starting, error => error.code === 'cleanup-failed')
  await assert.rejects(disposing, error => error instanceof AggregateError)
  assert.equal(handle.terminated, 2)
})
