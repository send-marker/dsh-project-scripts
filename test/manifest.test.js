import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  inferPackageManager,
  packageManagerFromField,
  readProjectScripts,
  scriptsFromManifest,
} from '../src/host/manifest.js'
import { buildLaunchSpec, packageManagerExecutable } from '../src/host/command.js'

async function project(t, files) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-project-scripts-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const [name, value] of Object.entries(files)) await writeFile(join(dir, name), value, 'utf8')
  return dir
}

test('scriptsFromManifest keeps string scripts in manifest order and drops other values', () => {
  assert.deepEqual(scriptsFromManifest({
    scripts: { dev: 'vite', empty: '', count: 3, missing: null, 'build:test': 'vite build' },
  }), ['dev', 'empty', 'build:test'])
  assert.deepEqual(scriptsFromManifest({}), [])
  assert.throws(() => scriptsFromManifest({ scripts: [] }), error => error.code === 'manifest-invalid')
  assert.throws(() => scriptsFromManifest(null), error => error.code === 'manifest-invalid')
})

test('packageManager field wins and lockfiles provide the fallbacks', async t => {
  assert.equal(packageManagerFromField('pnpm@10.1.0'), 'pnpm')
  assert.equal(packageManagerFromField('yarn'), 'yarn')
  assert.equal(packageManagerFromField('npm@11'), 'npm')
  assert.equal(packageManagerFromField('bun@1.2.0+build'), 'bun')
  assert.equal(packageManagerFromField('volta@1'), undefined)
  assert.equal(packageManagerFromField(42), undefined)

  const dir = await project(t, {
    'package.json': JSON.stringify({ scripts: { dev: 'vite' } }),
    'pnpm-lock.yaml': '',
    'package-lock.json': '{}',
  })
  assert.equal(await inferPackageManager(dir), 'pnpm')
  assert.deepEqual(await readProjectScripts(dir), { scripts: ['dev'], packageManager: 'pnpm' })

  await writeFile(join(dir, 'package.json'), JSON.stringify({ packageManager: 'yarn@4.0.0', scripts: { dev: 'vite' } }))
  assert.equal((await readProjectScripts(dir)).packageManager, 'yarn')
})

test('missing and malformed manifests have stable distinct failures', async t => {
  const empty = await project(t, {})
  await assert.rejects(readProjectScripts(empty), error => error.code === 'manifest-missing' && error.status === 404)

  const broken = await project(t, { 'package.json': '{ not json' })
  await assert.rejects(readProjectScripts(broken), error => error.code === 'manifest-invalid' && error.status === 422)
})

test('commands use direct argv on POSIX and a quoted cmd.exe wrapper on Windows', () => {
  assert.equal(packageManagerExecutable('pnpm', 'windows'), 'pnpm.cmd')
  assert.equal(packageManagerExecutable('pnpm', 'posix'), 'pnpm')
  assert.deepEqual(buildLaunchSpec({
    platform: 'posix', executable: '/usr/bin/pnpm', packageManager: 'pnpm', script: 'dev', cwd: '/work/app',
  }), {
    script: 'dev', packageManager: 'pnpm', cwd: '/work/app', command: 'pnpm run dev', argv: ['/usr/bin/pnpm', 'run', 'dev'],
  })
  assert.deepEqual(buildLaunchSpec({
    platform: 'windows',
    executable: 'C:\\Program Files\\nodejs\\pnpm.cmd',
    packageManager: 'pnpm',
    script: 'build:test mode',
    cwd: 'C:\\work\\app',
    comSpec: 'C:\\Windows\\System32\\cmd.exe',
  }).argv, [
    'C:\\Windows\\System32\\cmd.exe',
    '/d',
    '/s',
    '/c',
    'C:\\Program Files\\nodejs\\pnpm.cmd',
    'run',
    'build:test mode',
  ])
  assert.throws(() => buildLaunchSpec({
    platform: 'windows', executable: 'pnpm.cmd', packageManager: 'pnpm', script: 'dev&whoami', cwd: 'C:\\work',
  }), error => error.code === 'unsupported-script-name')
})
