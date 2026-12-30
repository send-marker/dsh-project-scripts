/** Read runnable scripts from one workspace's package.json without trusting browser input. */
import { access, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ProjectScriptsError, diagnostic } from './errors.js'

export const MAX_MANIFEST_BYTES = 1024 * 1024
export const MAX_NODE_VERSION_BYTES = 4096
export const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun'])
// 与 fnm 本地版本文件策略一致：.node-version 优先于 .nvmrc。
export const NODE_VERSION_FILES = ['.node-version', '.nvmrc']

const LOCKFILE_PRIORITY = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
]

/** Select the package manager that owns the project when package.json does not name one. */
export async function inferPackageManager(cwd) {
  const found = await Promise.all(LOCKFILE_PRIORITY.map(async ([file, manager]) => {
    try {
      await access(join(cwd, file))
      return manager
    } catch {
      return undefined
    }
  }))
  return found.find(Boolean) ?? 'npm'
}

/** Accept the common `name@version` spelling and ignore unsupported or malformed values. */
export function packageManagerFromField(value) {
  if (typeof value !== 'string') return undefined
  const name = value.trim().split('@', 1)[0]
  return PACKAGE_MANAGERS.has(name) ? name : undefined
}

/** Parse a known manifest and return only executable script entries, in manifest order. */
export function scriptsFromManifest(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ProjectScriptsError('manifest-invalid', 422, 'package.json must contain a JSON object')
  }
  const scripts = raw.scripts
  if (scripts === undefined) return []
  if (scripts === null || typeof scripts !== 'object' || Array.isArray(scripts)) {
    throw new ProjectScriptsError('manifest-invalid', 422, 'package.json scripts must be an object')
  }
  return Object.keys(scripts).filter(name => typeof scripts[name] === 'string')
}

/**
 * Read the workspace main directory's package.json and its package manager.
 * @param {string} cwd - absolute workspace main directory already resolved on the Host.
 */
export async function readProjectScripts(cwd) {
  const file = join(cwd, 'package.json')
  let info
  try {
    info = await stat(file)
  } catch (error) {
    if (error?.code === 'ENOENT') throw new ProjectScriptsError('manifest-missing', 404, 'package.json was not found')
    throw new ProjectScriptsError('manifest-unreadable', 422, `package.json is unavailable: ${diagnostic(error)}`)
  }
  if (!info.isFile() || info.size > MAX_MANIFEST_BYTES) {
    throw new ProjectScriptsError('manifest-invalid', 422, 'package.json is not a regular file within the size limit')
  }
  let raw
  try {
    raw = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    const code = error instanceof SyntaxError ? 'manifest-invalid' : 'manifest-unreadable'
    throw new ProjectScriptsError(code, 422, `package.json could not be read: ${diagnostic(error)}`)
  }
  const scripts = scriptsFromManifest(raw)
  const declared = packageManagerFromField(raw.packageManager)
  const packageManager = declared ?? await inferPackageManager(cwd)
  return { scripts, packageManager }
}

/**
 * Read the project's Node version declaration for fnm.
 * The original file path is returned so fnm itself resolves aliases and reports missing versions.
 * @param {string} cwd - absolute workspace main directory already resolved on the Host.
 */
export async function readProjectNodeVersion(cwd) {
  for (const name of NODE_VERSION_FILES) {
    const file = join(cwd, name)
    let info
    try {
      info = await stat(file)
    } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw new ProjectScriptsError('node-version-invalid', 422, `${name} is unavailable: ${diagnostic(error)}`)
    }
    if (!info.isFile() || info.size > MAX_NODE_VERSION_BYTES) {
      throw new ProjectScriptsError('node-version-invalid', 422, `${name} is not a regular file within the size limit`)
    }
    let version
    try {
      version = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').trim()
    } catch (error) {
      throw new ProjectScriptsError('node-version-invalid', 422, `${name} could not be read: ${diagnostic(error)}`)
    }
    if (version.length === 0) {
      throw new ProjectScriptsError('node-version-invalid', 422, `${name} does not declare a Node version`)
    }
    return { file: name, path: file, version }
  }
  return undefined
}
