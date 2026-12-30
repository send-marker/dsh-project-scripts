import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { apply } from '../index.js'

class RouteHandle {
  constructor() {
    this.output = new PassThrough()
    this.exit = Promise.withResolvers()
    this.done = this.exit.promise
    this.writeCalls = []
    this.resizeCalls = []
    this.terminated = 0
  }

  write(data) { this.writeCalls.push(data) }
  resize(cols, rows) { this.resizeCalls.push([cols, rows]) }
  finish(code = 0) {
    this.output.end()
    this.exit.resolve({ exitCode: code, signal: null })
  }
  async terminate() {
    this.terminated += 1
    this.finish()
  }
}

test('authenticated routes validate workspace scripts and drive the shared manager', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'dsh-project-scripts-route-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ scripts: { dev: 'vite', serve: 'vite preview', count: 2 } }))
  await writeFile(join(cwd, 'pnpm-lock.yaml'), '')
  await writeFile(join(cwd, '.nvmrc'), '20.20.2\n')

  const workspace = { id: 'w1', title: 'demo', defaultEnvironmentId: 'e1' }
  const routes = new Map()
  const handles = []
  const specs = []
  let cleanup
  const ctx = {
    effect(callback) {
      cleanup = callback()
    },
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => {}
      },
    },
    workspaceRegistry: {
      get(id) { return id === 'w1' ? workspace : undefined },
      environments: { mainDirectory(id) { return id === 'e1' ? cwd : undefined } },
      resolveBySession(id) { return id === 's1' ? workspace : undefined },
    },
    subprocess: {
      terminalEnvironment: async () => ({ platform: 'posix', defaultShell: '/bin/sh' }),
      resolveExecutable: async name => `/fake/bin/${name}`,
      spawnTerminal: async spec => {
        const handle = new RouteHandle()
        handles.push(handle)
        specs.push(spec)
        return handle
      },
    },
  }
  apply(ctx)
  t.after(async () => {
    await cleanup?.()
  })

  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname
    const route = routes.get(pathname)
    if (!route) {
      res.statusCode = 404
      res.end()
      return
    }
    const peer = req.headers['x-test-anon'] ? undefined : { principal: { kind: 'owner' } }
    await route.handler(req, res, peer)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`

  const get = path => fetch(`${base}${path}`)
  const post = (operation, body, headers = { 'content-type': 'application/json' }) => fetch(`${base}/project-scripts/${operation}`, {
    method: 'POST', headers, body: JSON.stringify(body),
  })

  const scoped = await get('/project-scripts/session?sessionId=s1')
  assert.equal(scoped.status, 200)
  const payload = await scoped.json()
  assert.equal(payload.workspaceId, 'w1')
  assert.deepEqual(payload.scripts, ['dev', 'serve'])
  assert.equal(payload.packageManager, 'pnpm')
  assert.equal(payload.available, true)
  assert.equal(payload.state.status, 'idle')

  assert.equal((await get('/project-scripts/workspace?workspaceId=missing')).status, 404)
  const anonymous = await fetch(`${base}/project-scripts/workspace?workspaceId=w1`, { headers: { 'x-test-anon': '1' } })
  assert.equal(anonymous.status, 403)
  assert.equal((await anonymous.json()).error.code, 'owner-required')

  assert.equal((await post('start', { workspaceId: 'w1', script: 'dev' }, {})).status, 415)
  const missingScript = await post('start', { workspaceId: 'w1', script: 'count' })
  assert.equal(missingScript.status, 404)
  assert.equal((await missingScript.json()).error.code, 'script-not-found')
  assert.equal(handles.length, 0)

  const started = await post('start', { workspaceId: 'w1', script: 'dev' })
  assert.equal(started.status, 200)
  assert.equal((await started.json()).status, 'running')
  assert.deepEqual(specs[0].argv, [
    '/fake/bin/fnm', 'exec', '--using', join(cwd, '.nvmrc'), '--', '/fake/bin/pnpm', 'run', 'dev',
  ])
  assert.equal(specs[0].cwd, cwd)

  assert.equal((await post('input', { workspaceId: 'w1', data: 'q' })).status, 200)
  assert.deepEqual(handles[0].writeCalls, ['q'])
  const resized = await post('resize', { workspaceId: 'w1', cols: 99, rows: 31 })
  assert.equal((await resized.json()).cols, 99)
  assert.deepEqual(handles[0].resizeCalls, [[99, 31]])
  assert.equal((await post('resize', { workspaceId: 'w1', cols: 1, rows: 31 })).status, 400)

  const restarted = await post('restart', { workspaceId: 'w1' })
  assert.equal(restarted.status, 200)
  assert.equal(handles.length, 2)
  assert.equal(handles[0].terminated, 1)
  assert.equal((await restarted.json()).status, 'running')

  const stopped = await post('stop', { workspaceId: 'w1' })
  assert.equal(stopped.status, 200)
  assert.equal((await stopped.json()).status, 'stopped')
  assert.equal(handles[1].terminated, 1)

  const streamController = new AbortController()
  const sse = await fetch(`${base}/project-scripts/stream?workspaceId=w1`, { signal: streamController.signal })
  assert.equal(sse.status, 200)
  assert.match(sse.headers.get('content-type'), /^text\/event-stream/)
  const reader = sse.body.getReader()
  const first = await reader.read()
  const text = Buffer.from(first.value).toString('utf8')
  assert.match(text, /^event: snapshot\ndata: /)
  assert.match(text, /"status":"stopped"/)
  streamController.abort()
})
