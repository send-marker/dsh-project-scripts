import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

test('bundle registers one client module with bundled xterm and no private Harness imports', async () => {
  const bundle = await readFile(join(root, 'client.js'), 'utf8')
  assert.match(bundle, /__ModuleLoader__\.load/)
  assert.match(bundle, /dsh-project-scripts/)
  assert.match(bundle, /xterm-screen/)
  assert.doesNotMatch(bundle, /@deepseek-ai\/dsh-client-/)
  assert.doesNotMatch(bundle, /from\s*["']@deepseek-ai\//)
  assert.ok(Buffer.byteLength(bundle) < 1024 * 1024)
})

test('display metadata, details and original icon are packaged', async () => {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.2')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  for (const locale of ['zh', 'en']) {
    const messages = JSON.parse(await readFile(join(root, 'locale', `${locale}.json`), 'utf8'))
    assert.ok(messages.meta.title.length > 0)
    assert.ok(messages.meta.description.length > 0)
    assert.equal(messages.meta.detail, 'docs/DETAIL.md')
  }
  const detail = await stat(join(root, 'docs', 'DETAIL.md'))
  assert.ok(detail.size > 0)
  const icon = await stat(join(root, 'icon.svg'))
  assert.ok(icon.size > 0 && icon.size <= 256 * 1024)
  const files = manifest.files
  for (const required of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    assert.ok(files.includes(required), `manifest.files should include ${required}`)
  }
})
