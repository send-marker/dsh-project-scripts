/** Bounded Server-Sent Events writer that can drop a slow follower without blocking the PTY. */

// A 256 KiB raw replay can expand to about 1.5 MiB inside JSON when every
// character is a control byte. Leave room for that encoded snapshot plus metadata.
export const MAX_SSE_BUFFER_BYTES = 4 * 1024 * 1024

/**
 * @param {import('node:http').ServerResponse} res - authenticated streaming response.
 * @param {() => void} close - detach manager and heartbeat listeners.
 */
export function createSseClient(res, close) {
  let closed = false
  let pending = 0
  let waitingDrain = false
  const queue = []

  const fail = () => {
    if (closed) return
    closed = true
    queue.length = 0
    close()
    res.destroy()
  }

  const flush = () => {
    if (closed || waitingDrain) return
    while (queue.length > 0) {
      const item = queue.shift()
      pending -= item.bytes
      let accepted
      try {
        accepted = res.write(item.frame)
      } catch {
        fail()
        return
      }
      if (!accepted) {
        waitingDrain = true
        return
      }
    }
  }

  res.on('drain', () => {
    waitingDrain = false
    flush()
  })
  res.on('close', () => {
    if (!closed) {
      closed = true
      queue.length = 0
      close()
    }
  })
  res.on('error', fail)

  return {
    /** Send one named event with JSON data. Returns false once this follower can no longer accept output. */
    send(event, payload) {
      if (closed) return false
      const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
      const bytes = Buffer.byteLength(frame, 'utf8')
      if (pending + bytes > MAX_SSE_BUFFER_BYTES) {
        fail()
        return false
      }
      pending += bytes
      queue.push({ frame, bytes })
      flush()
      return !closed
    },
    /** Send an SSE comment as a keep-alive; skip it while a slow follower already has queued output. */
    ping() {
      if (closed || waitingDrain || queue.length > 0) return
      try {
        if (!res.write(': ping\n\n')) waitingDrain = true
      } catch {
        fail()
      }
    },
    /** Close from Host teardown even when the socket is half-open. */
    close() {
      fail()
    },
    get closed() {
      return closed
    },
  }
}
