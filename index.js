/** Host routes and workspace-owned terminals for package.json project scripts. */
import { basename } from 'node:path'
import { buildLaunchSpec, packageManagerExecutable, wrapLaunchWithFnm } from './src/host/command.js'
import { ProjectScriptsError, diagnostic } from './src/host/errors.js'
import { readProjectNodeVersion, readProjectScripts } from './src/host/manifest.js'
import { WorkspaceTerminalManager } from './src/host/manager.js'
import { createSseClient } from './src/host/sse.js'

export const name = 'project-scripts'
export const inject = ['webServer', 'workspaceRegistry', 'subprocess']

const BASE = '/project-scripts'
const MAX_BODY_BYTES = 64 * 1024
const MAX_INPUT_BYTES = 64 * 1024
const LOOKUP_TIMEOUT_MS = 10_000
const HEARTBEAT_MS = 15_000
const ORPHAN_SWEEP_MS = 30_000

function sendJson(res, status, payload) {
  if (res.headersSent || res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > MAX_BODY_BYTES) {
      throw new ProjectScriptsError('payload-too-large', 413, 'Request body is too large')
    }
    chunks.push(chunk)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
  } catch {
    throw new ProjectScriptsError('invalid-request', 400, 'Request body must be valid JSON')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProjectScriptsError('invalid-request', 400, 'Request body must be a JSON object')
  }
  return value
}

function requireString(value, name, { max = 512 } = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    throw new ProjectScriptsError('invalid-request', 400, `${name} must be a non-empty string within the size limit`)
  }
  return value
}

function queryValue(req, name) {
  try {
    return requireString(new URL(req.url ?? '/', 'http://project-scripts.local').searchParams.get(name), name, { max: 256 })
  } catch (error) {
    if (error instanceof ProjectScriptsError) throw new ProjectScriptsError('invalid-request', 400, `${name} is required`)
    throw error
  }
}

function describeError(error) {
  if (error instanceof ProjectScriptsError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message } } }
  }
  return { status: 500, body: { error: { code: 'internal-error', message: 'Unexpected project service failure' } } }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx - DSH Host context with the declared services.
 */
export function apply(ctx) {
  const manager = new WorkspaceTerminalManager({ spawnTerminal: spec => ctx.subprocess.spawnTerminal(spec) })

  function workspaceDirectory(workspace) {
    try {
      return ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
    } catch (error) {
      throw new ProjectScriptsError('workspace-unavailable', 404, diagnostic(error, 'The workspace main directory is unavailable'))
    }
  }

  function resolveWorkspace(workspaceId) {
    const workspace = ctx.workspaceRegistry.get(workspaceId)
    if (workspace === undefined) throw new ProjectScriptsError('workspace-not-found', 404, 'Workspace was not found')
    return { workspace, cwd: workspaceDirectory(workspace) }
  }

  function resolveSession(sessionId) {
    const workspace = ctx.workspaceRegistry.resolveBySession(sessionId)
    if (workspace === undefined) throw new ProjectScriptsError('session-not-found', 404, 'Session does not belong to a workspace')
    return { workspace, cwd: workspaceDirectory(workspace) }
  }

  async function projectPayload(workspaceId, cwd) {
    const base = {
      workspaceId,
      projectName: basename(cwd) || cwd,
      state: manager.getInfo(workspaceId),
    }
    try {
      const { scripts, packageManager } = await readProjectScripts(cwd)
      return { ...base, available: scripts.length > 0, scripts, packageManager, problem: null }
    } catch (error) {
      if (error instanceof ProjectScriptsError && error.code === 'manifest-missing') {
        return { ...base, available: false, scripts: [], packageManager: null, problem: null }
      }
      if (error instanceof ProjectScriptsError) {
        return { ...base, available: false, scripts: [], packageManager: null, problem: { code: error.code, message: error.message } }
      }
      throw error
    }
  }

  async function prepareLaunch(workspaceId, script) {
    const { cwd } = resolveWorkspace(workspaceId)
    const project = await readProjectScripts(cwd)
    if (!project.scripts.includes(script)) {
      throw new ProjectScriptsError('script-not-found', 404, 'That script is no longer present in package.json')
    }
    const nodeVersion = await readProjectNodeVersion(cwd)
    try {
      const signal = AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
      const environment = await ctx.subprocess.terminalEnvironment(signal)
      let fnm
      if (nodeVersion !== undefined) {
        try {
          fnm = await ctx.subprocess.resolveExecutable('fnm', undefined, signal)
        } catch (error) {
          throw new ProjectScriptsError(
            'node-manager-unavailable',
            502,
            `fnm is required by ${nodeVersion.file}: ${diagnostic(error, 'fnm could not be resolved')}`,
          )
        }
      }
      const executableName = packageManagerExecutable(project.packageManager, environment.platform)
      const executable = await ctx.subprocess.resolveExecutable(executableName, undefined, signal)
      const launch = buildLaunchSpec({
        platform: environment.platform,
        executable,
        packageManager: project.packageManager,
        script,
        cwd,
        comSpec: process.env.ComSpec || process.env.COMSPEC || 'cmd.exe',
      })
      return fnm === undefined ? launch : wrapLaunchWithFnm(launch, fnm, nodeVersion.path)
    } catch (error) {
      if (error instanceof ProjectScriptsError) throw error
      throw new ProjectScriptsError('package-manager-unavailable', 502, diagnostic(error, 'The package manager executable could not be resolved'))
    }
  }

  function requireOwner(peer) {
    if (peer?.principal.kind !== 'owner') {
      throw new ProjectScriptsError('owner-required', 403, 'Owner access is required')
    }
  }

  function jsonRoute(method, path, operation) {
    return {
      kind: 'exact',
      auth: 'required',
      path: `${BASE}${path}`,
      handler: async (req, res, peer) => {
        try {
          requireOwner(peer)
          if (req.method !== method) {
            res.setHeader('allow', method)
            throw new ProjectScriptsError('method-not-allowed', 405, `Use ${method}`)
          }
          let body
          if (method === 'POST') {
            const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase()
            if (essence !== 'application/json') {
              throw new ProjectScriptsError('unsupported-media-type', 415, 'content-type must be application/json')
            }
            body = await readJsonBody(req)
          }
          const payload = await operation({ req, res, body })
          if (payload !== undefined) sendJson(res, 200, payload)
        } catch (error) {
          const described = describeError(error)
          if (described.status >= 500) console.error(`[project-scripts] ${req.method} ${path} failed:`, error)
          else if (!(error instanceof ProjectScriptsError)) console.error(`[project-scripts] request failed:`, error)
          sendJson(res, described.status, described.body)
        }
      },
    }
  }

  const routes = [
    jsonRoute('GET', '/workspace', async ({ req }) => {
      const workspaceId = queryValue(req, 'workspaceId')
      const { cwd } = resolveWorkspace(workspaceId)
      return await projectPayload(workspaceId, cwd)
    }),
    jsonRoute('GET', '/session', async ({ req }) => {
      const { workspace, cwd } = resolveSession(queryValue(req, 'sessionId'))
      return await projectPayload(workspace.id, cwd)
    }),
    jsonRoute('POST', '/start', async ({ body }) => {
      const workspaceId = requireString(body.workspaceId, 'workspaceId', { max: 256 })
      const script = requireString(body.script, 'script')
      const launch = await prepareLaunch(workspaceId, script)
      return await manager.start(workspaceId, launch)
    }),
    jsonRoute('POST', '/restart', async ({ body }) => {
      const workspaceId = requireString(body.workspaceId, 'workspaceId', { max: 256 })
      resolveWorkspace(workspaceId)
      return await manager.restart(workspaceId, script => prepareLaunch(workspaceId, script))
    }),
    jsonRoute('POST', '/stop', async ({ body }) => {
      const workspaceId = requireString(body.workspaceId, 'workspaceId', { max: 256 })
      resolveWorkspace(workspaceId)
      return await manager.stop(workspaceId)
    }),
    jsonRoute('POST', '/input', async ({ body }) => {
      const workspaceId = requireString(body.workspaceId, 'workspaceId', { max: 256 })
      resolveWorkspace(workspaceId)
      if (typeof body.data !== 'string' || Buffer.byteLength(body.data, 'utf8') > MAX_INPUT_BYTES) {
        throw new ProjectScriptsError('invalid-request', 400, 'Terminal input is invalid or too large')
      }
      return await manager.write(workspaceId, body.data)
    }),
    jsonRoute('POST', '/resize', async ({ body }) => {
      const workspaceId = requireString(body.workspaceId, 'workspaceId', { max: 256 })
      resolveWorkspace(workspaceId)
      return await manager.resize(workspaceId, body.cols, body.rows)
    }),
  ]

  const heartbeat = new Set()
  const sseRoute = {
    kind: 'exact',
    auth: 'required',
    path: `${BASE}/stream`,
    handler: async (req, res, peer) => {
      try {
        requireOwner(peer)
        if (req.method !== 'GET') {
          res.setHeader('allow', 'GET')
          throw new ProjectScriptsError('method-not-allowed', 405, 'Use GET')
        }
        const workspaceId = queryValue(req, 'workspaceId')
        resolveWorkspace(workspaceId)
        res.statusCode = 200
        res.setHeader('content-type', 'text/event-stream; charset=utf-8')
        res.setHeader('cache-control', 'no-cache, no-store, no-transform')
        res.setHeader('connection', 'keep-alive')
        res.setHeader('x-accel-buffering', 'no')
        res.flushHeaders()

        let unsubscribe
        let timer
        let cleaned = false
        const cleanup = () => {
          if (timer !== undefined) {
            clearInterval(timer)
            timer = undefined
          }
          heartbeat.delete(entry)
          unsubscribe?.()
          if (cleaned) return
          cleaned = true
        }
        const client = createSseClient(res, cleanup)
        const entry = { workspaceId, client, cleanup }
        const attached = manager.subscribe(workspaceId, event => {
          if (event.type === 'closed') client.close()
          else client.send(event.type, event)
        })
        unsubscribe = attached.unsubscribe
        heartbeat.add(entry)
        if (!client.send('snapshot', attached.snapshot)) {
          cleanup()
          return
        }
        timer = setInterval(() => {
          if (client.closed) {
            cleanup()
            return
          }
          if (ctx.workspaceRegistry.get(workspaceId) === undefined) {
            void manager.stop(workspaceId).catch(() => {})
            client.close()
            return
          }
          client.ping()
        }, HEARTBEAT_MS)
        timer.unref?.()
      } catch (error) {
        const described = describeError(error)
        if (!res.headersSent) sendJson(res, described.status, described.body)
        else res.destroy()
      }
    },
  }

  ctx.effect(() => {
    const disposers = []
    const sweep = setInterval(() => {
      for (const workspaceId of manager.activeWorkspaceIds()) {
        if (ctx.workspaceRegistry.get(workspaceId) === undefined) {
          void manager.stop(workspaceId).catch(error => {
            console.error('[project-scripts] could not stop a removed workspace service:', error)
          })
        }
      }
    }, ORPHAN_SWEEP_MS)
    sweep.unref?.()
    try {
      for (const route of [...routes, sseRoute]) disposers.push(ctx.webServer.register(route))
    } catch (error) {
      for (const dispose of disposers.reverse()) dispose()
      clearInterval(sweep)
      throw error
    }
    return async () => {
      clearInterval(sweep)
      for (const entry of [...heartbeat]) entry.client.close()
      heartbeat.clear()
      for (const dispose of disposers.reverse()) dispose()
      await manager.dispose()
    }
  }, 'project-scripts: workspace routes and terminals')
}
