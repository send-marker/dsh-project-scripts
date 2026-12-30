import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildLaunchSpec, wrapLaunchWithFnm } from '../src/host/command.js'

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

test('a pinned project runs its scripts with the Node version selected by fnm', {
  skip: process.platform !== 'win32' ? 'Windows-specific fnm wrapper check' : false,
  timeout: 30_000,
}, async t => {
  let fnm
  let pnpm
  let target
  try {
    fnm = execFileSync('where.exe', ['fnm.exe'], { encoding: 'utf8' }).split(/\r?\n/).find(Boolean)
    pnpm = execFileSync('where.exe', ['pnpm.cmd'], { encoding: 'utf8' }).split(/\r?\n/).find(Boolean)
    const installed = execFileSync(fnm, ['list'], { encoding: 'utf8' }).split(/\r?\n/)
      .map(line => /^\*\s+v(\d+)\.(\d+)\.(\d+)/.exec(line))
      .filter(Boolean)
      .map(match => match.slice(1).map(Number))
    const compatible = installed
      .filter(([major, minor]) => major > 22 || (major === 22 && minor >= 13))
      .filter(([major, minor, patch]) => `${major}.${minor}.${patch}` !== process.versions.node)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
      .at(-1)
    if (compatible === undefined) {
      t.skip('a different fnm Node version compatible with pnpm is not installed')
      return
    }
    target = compatible.join('.')
  } catch {
    t.skip('fnm or pnpm is not installed on this machine')
    return
  }
  const cwd = await mkdtemp(join(tmpdir(), 'dsh project scripts fnm-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await writeFile(join(cwd, 'package.json'), JSON.stringify({
    scripts: { probe: "node -e \"console.log('NODE_RUNTIME=' + process.version)\"" },
  }))
  await writeFile(join(cwd, '.nvmrc'), `${target}\n`)
  const launch = buildLaunchSpec({
    platform: 'windows',
    executable: pnpm,
    packageManager: 'pnpm',
    script: 'probe',
    cwd,
    comSpec: process.env.ComSpec || 'cmd.exe',
  })
  const spec = wrapLaunchWithFnm(launch, fnm, join(cwd, '.nvmrc'))
  const result = spawnSync(spec.argv[0], spec.argv.slice(1), {
    cwd,
    encoding: 'utf8',
    timeout: 20_000,
    windowsHide: true,
  })
  assert.equal(result.error, undefined)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, new RegExp(`NODE_RUNTIME=v${target.replaceAll('.', '\\.')}`))
})
