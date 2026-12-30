import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outfile = resolve(root, 'client.js')
const entry = resolve(root, 'src/client/index.jsx')
const checkOnly = process.argv.includes('--check')

const result = await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120'],
  charset: 'utf8',
  legalComments: 'none',
  loader: { '.css': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
})

const [output] = result.outputFiles
if (output === undefined) throw new Error('esbuild produced no client output')
const next = output.text
if (checkOnly) {
  let current = ''
  try {
    current = await readFile(outfile, 'utf8')
  } catch {
    // A missing artifact is a failed check, reported with the same actionable message.
  }
  if (current !== next) {
    console.error('client.js is stale; run pnpm build')
    process.exitCode = 1
  } else {
    console.log('client.js matches its sources')
  }
} else {
  await writeFile(outfile, next)
  console.log(`built client.js (${Buffer.byteLength(next)} bytes)`)
}
