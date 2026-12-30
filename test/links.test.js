import test from 'node:test'
import assert from 'node:assert/strict'
import { createHttpLinkProvider, findHttpLinks } from '../src/client/links.js'

function lineOf(text, wrapped = false) {
  const chars = [...text]
  const cells = []
  for (const char of chars) {
    const width = /[\u2e80-\uffef]/.test(char) ? 2 : 1
    cells.push({ chars: char, width })
    if (width === 2) cells.push({ chars: '', width: 0 })
  }
  return {
    isWrapped: wrapped,
    length: cells.length,
    translateToString(trimRight) {
      return trimRight ? text.replace(/\s+$/u, '') : text
    },
    getCell(column) {
      const cell = cells[column]
      if (cell === undefined) return undefined
      return { getChars: () => cell.chars || ' ', getWidth: () => cell.width }
    },
  }
}

function providerFor(rows, openExternal = () => {}) {
  const term = { buffer: { active: { length: rows.length, getLine: index => rows[index] } } }
  return createHttpLinkProvider(term, openExternal)
}

test('findHttpLinks accepts Vite local and network URLs and trims surrounding punctuation', () => {
  assert.deepEqual(findHttpLinks('  ➜  Local:   http://localhost:4000/').map(link => link.text), ['http://localhost:4000/'])
  assert.deepEqual(findHttpLinks('  ➜  Network: http://192.168.31.250:4000/').map(link => link.text), ['http://192.168.31.250:4000/'])
  assert.deepEqual(findHttpLinks('See https://example.test/path?q=1#top, or (http://localhost:3000/a).').map(link => link.text), [
    'https://example.test/path?q=1#top',
    'http://localhost:3000/a',
  ])
  assert.deepEqual(findHttpLinks('https://example.test/wiki/Function_(math) works').map(link => link.text), ['https://example.test/wiki/Function_(math)'])
  assert.deepEqual(findHttpLinks('ftp://example.test and http:// are not links'), [])
})

test('a URL wrapped across terminal rows is returned as one clickable link', () => {
  const rows = [
    lineOf('  Local:   http://localhost'),
    lineOf(':4000/', true),
  ]
  let links
  providerFor(rows).provideLinks(1, value => { links = value })
  assert.equal(links.length, 1)
  assert.equal(links[0].text, 'http://localhost:4000/')
  assert.deepEqual(links[0].range, {
    start: { x: 12, y: 1 },
    end: { x: 6, y: 2 },
  })
  assert.equal(links[0].decorations.pointerCursor, true)
  assert.equal(links[0].decorations.underline, true)

  let fromContinuation
  providerFor(rows).provideLinks(2, value => { fromContinuation = value })
  assert.equal(fromContinuation[0].text, 'http://localhost:4000/')
})

test('clicking a link opens only validated HTTP(S) URLs and ignores non-primary buttons', () => {
  const opened = []
  const rows = [lineOf('  Network: http://192.168.31.250:4000/')]
  let links
  providerFor(rows, href => opened.push(href)).provideLinks(1, value => { links = value })
  links[0].activate({ button: 1 }, links[0].text)
  links[0].activate({ button: 0 }, 'javascript:alert(1)')
  links[0].activate({ button: 0 }, links[0].text)
  assert.deepEqual(opened, ['http://192.168.31.250:4000/'])
})

test('wide characters before a URL still map to the correct cell columns', () => {
  const rows = [lineOf('本地服务 http://localhost:4000/')]
  let links
  providerFor(rows).provideLinks(1, value => { links = value })
  assert.deepEqual(links[0].range.start, { x: 10, y: 1 })
  assert.equal(links[0].range.end.x, 31)
})
