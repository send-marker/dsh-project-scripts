/** Detect plain HTTP(S) URLs in rendered terminal rows, including links wrapped across rows. */

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi
const TRAILING_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', '。', '，', '；', '：', '！', '？'])
const CLOSING_BRACKETS = new Map([[')', '('], [']', '['], ['}', '{'], ['）', '（'], ['】', '【'], ['》', '《']])

function trimUrlCandidate(raw) {
  let value = raw
  while (value.length > 0) {
    const last = value[value.length - 1]
    if (TRAILING_PUNCTUATION.has(last)) {
      value = value.slice(0, -1)
      continue
    }
    const opener = CLOSING_BRACKETS.get(last)
    if (opener !== undefined) {
      let opens = 0
      let closes = 0
      for (const char of value) {
        if (char === opener) opens += 1
        else if (char === last) closes += 1
      }
      if (closes > opens) {
        value = value.slice(0, -1)
        continue
      }
    }
    break
  }
  return value
}

function httpUrl(text) {
  try {
    const parsed = new URL(text)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined
  } catch {
    return undefined
  }
}

/**
 * Return validated HTTP(S) links and their UTF-16 offsets in one rendered string.
 * Punctuation that belongs to the surrounding prose or snapshot is removed.
 */
export function findHttpLinks(text) {
  const pattern = new RegExp(URL_PATTERN.source, URL_PATTERN.flags)
  const found = []
  let match
  while ((match = pattern.exec(text)) !== null) {
    const candidate = trimUrlCandidate(match[0])
    const href = httpUrl(candidate)
    if (href === undefined) continue
    found.push({ text: candidate, href, start: match.index, end: match.index + candidate.length })
  }
  return found
}

function logicalLine(term, bufferLineNumber) {
  const buffer = term.buffer.active
  const requested = bufferLineNumber - 1
  if (!Number.isInteger(requested) || requested < 0 || requested >= buffer.length) return undefined
  let first = requested
  while (first > 0 && buffer.getLine(first)?.isWrapped) first -= 1
  const segments = []
  let text = ''
  for (let row = first; row < buffer.length; row += 1) {
    const line = buffer.getLine(row)
    if (line === undefined) break
    if (row > first && !line.isWrapped) break
    const part = line.translateToString(true)
    segments.push({ row, line, start: text.length, end: text.length + part.length })
    text += part
  }
  return { requested, segments, text }
}

/** Map a UTF-16 offset in a row's trimmed text to xterm's 1-based cell column. */
function cellAt(line, offset) {
  let column = 0
  let consumed = 0
  while (column < line.length) {
    const cell = line.getCell(column)
    if (cell === undefined) break
    const width = cell.getWidth()
    if (width === 0) {
      column += 1
      continue
    }
    const chars = cell.getChars()
    const length = Math.max(chars.length, 1)
    if (offset < consumed + length) return column + 1
    consumed += length
    column += width
  }
  return column + 1
}

function positionAt(line, index) {
  const segment = line.segments.find(part => index >= part.start && index < part.end)
    ?? line.segments.findLast(part => part.start <= index)
  if (segment === undefined) return { x: 1, y: line.segments[0].row + 1 }
  return {
    x: cellAt(segment.line, index - segment.start),
    y: segment.row + 1,
  }
}

/**
 * Build an xterm link provider for URLs printed by a dev server. The xterm buffer
 * keeps visual wraps in separate rows marked `isWrapped`; rebuilding the logical
 * row lets a narrow card still expose the complete URL.
 */
export function createHttpLinkProvider(term, openExternal) {
  return {
    provideLinks(bufferLineNumber, callback) {
      const line = logicalLine(term, bufferLineNumber)
      if (line === undefined) {
        callback(undefined)
        return
      }
      const links = findHttpLinks(line.text).map(match => ({
        range: {
          start: positionAt(line, match.start),
          end: positionAt(line, match.end - 1),
        },
        text: match.text,
        decorations: { pointerCursor: true, underline: true },
        activate(event, text) {
          if (event?.button !== undefined && event.button !== 0) return
          const href = httpUrl(text)
          if (href !== undefined) openExternal(href, event)
        },
      }))
      callback(links.length > 0 ? links : undefined)
    },
  }
}
