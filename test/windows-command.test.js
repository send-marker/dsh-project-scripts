import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildLaunchSpec } from '../src/host/command.js'

test('Windows cmd.exe wrapper runs a real package-manager script with spacing', {
  skip: process.platform !== 'win32' ? 'Windows-specific command shim check' : false,
  timeout: 30_000,
}, async t => {
  let pnpm
  try {
    pnpm = execFileSync('where.exe', ['pnpm.cmd'], { encoding: 'utf8' }).split(/\r?\n/).find(Boolean)
  } catch {
    t.skip('pnpm.cmd is not installed on this machine')
    return
  }
  const cwd = await mkdtemp(join(tmpdir(), 'dsh-project-scripts-cmd-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await writeFile(join(cwd, 'package.json'), JSON.stringify({
    scripts: { 'probe command': "node -e \"console.log('PROJECT_SCRIPTS_PROBE_OK')\"" },
  }))
  const spec = buildLaunchSpec({
    platform: 'windows',
    executable: pnpm,
    packageManager: 'pnpm',
    script: 'probe command',
    cwd,
    comSpec: process.env.ComSpec || 'cmd.exe',
  })
  const result = spawnSync(spec.argv[0], spec.argv.slice(1), {
    cwd,
    encoding: 'utf8',
    timeout: 20_000,
    windowsHide: true,
  })
  assert.equal(result.error, undefined)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /PROJECT_SCRIPTS_PROBE_OK/)
})
