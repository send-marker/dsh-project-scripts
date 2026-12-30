/** Build a PTY command from a validated manifest script and its package manager. */
import { ProjectScriptsError } from './errors.js'

const WINDOWS_UNSAFE = /[\0\r\n"%!&|<>^()]/

/** Package-manager executable names differ only through the Windows command shim suffix. */
export function packageManagerExecutable(packageManager, platform) {
  return platform === 'windows' ? `${packageManager}.cmd` : packageManager
}

/**
 * Construct the spawn request shared by start and restart.
 * POSIX execs the package manager directly; Windows uses cmd.exe so a .cmd shim starts in a PTY.
 * The Windows pieces stay separate argv entries: node-pty quotes them for CreateProcess without
 * embedding backslash-escaped quotes, which cmd.exe would treat as literal filename characters.
 */
export function buildLaunchSpec({ platform, executable, packageManager, script, cwd, comSpec }) {
  if (platform !== 'windows') {
    return { script, packageManager, cwd, command: `${packageManager} run ${script}`, argv: [executable, 'run', script] }
  }
  if (WINDOWS_UNSAFE.test(script)) {
    throw new ProjectScriptsError('unsupported-script-name', 422, 'This script name contains characters that cannot safely pass through cmd.exe')
  }
  const shell = comSpec || 'cmd.exe'
  return {
    script,
    packageManager,
    cwd,
    command: `${packageManager} run ${script}`,
    argv: [shell, '/d', '/s', '/c', executable, 'run', script],
  }
}

/**
 * Let fnm load the project's pinned Node version before the package manager starts.
 * Wrapping preserves the existing package-manager resolution while project scripts inherit fnm's PATH.
 */
export function wrapLaunchWithFnm(launch, fnm, versionFile) {
  return {
    ...launch,
    argv: [fnm, 'exec', '--using', versionFile, '--', ...launch.argv],
  }
}
