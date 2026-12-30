import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createSseClient, MAX_SSE_BUFFER_BYTES } from '../src/host/sse.js'

class FakeResponse extends EventEmitter {
  constructor(writeResult = true) {
    super()
    this.writeResult = writeResult
    this.frames = []
    this.destroyed = false
  }

  write(frame) {
    this.frames.push(frame)
    return this.writeResult
  }

  destroy() {
    this.destroyed = true
  }
}

test('SSE frames named JSON events and releases its owner on close', () => {
  const res = new FakeResponse()
  let closes = 0
  const client = createSseClient(res, () => { closes += 1 })
  assert.equal(client.send('snapshot', { output: 'a\nb', seq: 2 }), true)
  assert.equal(res.frames[0], 'event: snapshot\ndata: {"output":"a\\nb","seq":2}\n\n')
  client.ping()
  assert.equal(res.frames[1], ': ping\n\n')
  res.emit('close')
  assert.equal(client.closed, true)
  assert.equal(closes, 1)
  assert.equal(client.send('state', {}), false)
})

test('a slow follower is detached instead of growing without bound', () => {
  const res = new FakeResponse(false)
  let closes = 0
  const client = createSseClient(res, () => { closes += 1 })
  const line = 'x'.repeat(128 * 1024)
  let sent = 0
  while (client.send('output', { data: line }) && sent < 200) sent += 1
  assert.equal(client.closed, true)
  assert.equal(res.destroyed, true)
  assert.equal(closes, 1)
  assert.ok(sent > 10)
  assert.ok((sent + 1) * (line.length + 30) >= MAX_SSE_BUFFER_BYTES)
  res.emit('drain')
  assert.equal(client.closed, true)
})

test('the worst-case encoded 256 KiB replay still fits in one snapshot frame', () => {
  const res = new FakeResponse(true)
  const client = createSseClient(res, () => {})
  const payload = { info: { status: 'running' }, output: '\0'.repeat(256 * 1024), seq: 8 }
  assert.equal(client.send('snapshot', payload), true)
  assert.equal(client.closed, false)
  assert.ok(res.frames[0].length > 1536 * 1024)
})

test('a ping that hits backpressure pauses later frames until drain', () => {
  const res = new FakeResponse(true)
  const client = createSseClient(res, () => {})
  res.writeResult = false
  client.ping()
  assert.equal(res.frames.length, 1)
  res.writeResult = true
  assert.equal(client.send('state', { status: 'running' }), true)
  assert.equal(res.frames.length, 1)
  res.emit('drain')
  assert.equal(res.frames.length, 2)
  assert.match(res.frames[1], /^event: state/)
})
