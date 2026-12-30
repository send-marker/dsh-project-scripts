import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import xtermCss from '@xterm/xterm/css/xterm.css'
import { createHttpLinkProvider } from './links.js'

const BASE = '/project-scripts'
const NS = 'project-scripts'

const MESSAGES = {
  zh: {
    'section.title': '项目服务',
    'menu.start': '启动项目',
    'menu.running': '运行中',
    'menu.wrongState': '正在操作中',
    'menu.unavailable': '无法读取项目脚本',
    'notice.started': '已启动命令：',
    'notice.switched': '已启动新命令并停止原服务：',
    'picker.label': '命令',
    'picker.aria': '选择要运行的项目命令',
    'picker.current': '当前',
    'picker.empty': '没有可运行的脚本',
    'picker.loading': '正在读取命令…',
    'picker.stop': '停止服务',
    'card.noCommand': '未选择命令',
    'card.restart': '重启服务',
    'card.stop': '停止服务',
    'card.reconnecting': '连接中断，正在重连…',
    'card.offline': '等待连接 DSH…',
    'card.hint': '选择命令启动项目服务',
    'card.hintDetail': '终端由当前工作区共享，切换对话不会结束服务',
    'card.loadError': '无法读取项目服务信息',
    'card.retry': '重试',
    'card.noScripts': '此工作区没有可运行的 package.json scripts',
    'card.terminalAria': '项目服务终端',
    'status.idle': '未启动',
    'status.starting': '启动中',
    'status.running': '运行中',
    'status.stopping': '停止中',
    'status.exited': '已退出',
    'status.stopped': '已停止',
    'status.failed': '失败',
    'error.network': '无法连接到 DSH，请检查连接后重试',
    'error.actionFailed': '操作失败，请重试',
  },
  en: {
    'section.title': 'Project services',
    'menu.start': 'Start project',
    'menu.running': 'running',
    'menu.wrongState': 'Changing state',
    'menu.unavailable': 'Could not read project scripts',
    'notice.started': 'Started command: ',
    'notice.switched': 'Started the new command and stopped the previous service: ',
    'picker.label': 'Command',
    'picker.aria': 'Choose a project command to run',
    'picker.current': 'Current',
    'picker.empty': 'No runnable scripts',
    'picker.loading': 'Reading commands…',
    'picker.stop': 'Stop service',
    'card.noCommand': 'No command selected',
    'card.restart': 'Restart service',
    'card.stop': 'Stop service',
    'card.reconnecting': 'Connection lost. Reconnecting…',
    'card.offline': 'Waiting for DSH…',
    'card.hint': 'Choose a command to start the project service',
    'card.hintDetail': 'The workspace shares this terminal; switching conversations keeps it running',
    'card.loadError': 'Could not load project service information',
    'card.retry': 'Retry',
    'card.noScripts': 'This workspace has no runnable package.json scripts',
    'card.terminalAria': 'Project service terminal',
    'status.idle': 'Not started',
    'status.starting': 'Starting',
    'status.running': 'Running',
    'status.stopping': 'Stopping',
    'status.exited': 'Exited',
    'status.stopped': 'Stopped',
    'status.failed': 'Failed',
    'error.network': 'Could not reach DSH. Check the connection and try again.',
    'error.actionFailed': 'The operation failed. Try again.',
  },
}

const ERROR_MESSAGES = {
  zh: {
    'owner-required': '没有权限执行该操作',
    'manifest-missing': '该工作区没有 package.json',
    'manifest-invalid': 'package.json 格式不正确',
    'manifest-unreadable': '无法读取 package.json',
    'script-not-found': '该脚本已不在 package.json 中',
    'package-manager-unavailable': '找不到项目使用的包管理器',
    'node-manager-unavailable': '找不到 fnm，无法应用项目的 Node 版本声明',
    'node-version-invalid': '项目声明的 Node 版本无效或无法读取',
    'spawn-failed': '项目服务启动失败',
    'cleanup-failed': '旧服务未能完全停止，请重试',
    'terminal-not-running': '终端当前不可写入',
    'no-script': '还没有选择过项目命令',
    'workspace-not-found': '工作区不存在或已被删除',
    'workspace-unavailable': '工作区主目录当前不可用',
    'session-not-found': '当前对话不属于任何工作区',
    'invalid-size': '终端尺寸无效',
    'input-failed': '终端输入失败',
    'resize-failed': '调整终端尺寸失败',
    'unsupported-script-name': '脚本名包含无法安全传给命令解释器的字符',
    'internal-error': '项目服务发生内部错误',
    'invalid-request': '请求参数无效',
    'payload-too-large': '请求内容过大',
    'method-not-allowed': '请求方法不受支持',
    'unsupported-media-type': '请求格式不受支持',
    'disposed': '插件正在关闭',
    'output-failed': '终端输出异常中断',
    'process-error': '终端进程异常结束',
    'no-workspace': '当前对话不属于任何工作区',
  },
  en: {
    'owner-required': 'You do not have permission for this operation',
    'manifest-missing': 'This workspace has no package.json',
    'manifest-invalid': 'package.json is malformed',
    'manifest-unreadable': 'package.json could not be read',
    'script-not-found': 'That script is no longer in package.json',
    'package-manager-unavailable': 'The project package manager could not be found',
    'node-manager-unavailable': 'fnm could not be found to apply the project Node version',
    'node-version-invalid': 'The project Node version declaration is invalid or unreadable',
    'spawn-failed': 'The project service could not start',
    'cleanup-failed': 'The previous service did not stop completely. Try again.',
    'terminal-not-running': 'The terminal is not accepting input',
    'no-script': 'No project command has been selected yet',
    'workspace-not-found': 'The workspace does not exist or was removed',
    'workspace-unavailable': 'The workspace main folder is unavailable',
    'session-not-found': 'This conversation does not belong to a workspace',
    'invalid-size': 'The terminal size is invalid',
    'input-failed': 'Terminal input failed',
    'resize-failed': 'The terminal could not be resized',
    'unsupported-script-name': 'The script name contains characters that cannot safely pass through the command interpreter',
    'internal-error': 'The project service hit an internal error',
    'invalid-request': 'The request parameters are invalid',
    'payload-too-large': 'The request is too large',
    'method-not-allowed': 'That request method is not supported',
    'unsupported-media-type': 'That request format is not supported',
    'disposed': 'The plugin is shutting down',
    'output-failed': 'Terminal output ended unexpectedly',
    'process-error': 'The terminal process ended abnormally',
    'no-workspace': 'This conversation does not belong to a workspace',
  },
}

const PLUGIN_CSS = `
.ps-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 4px 0 8px;
  overflow: visible;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  font-size: 12px;
}
.ps-card *, .ps-card *::before, .ps-card *::after { box-sizing: border-box; }
.ps-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding: 8px 8px 7px 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 24%, transparent);
  border-radius: 9px 9px 0 0;
}
.ps-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.ps-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ps-script { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: 12px; }
.ps-status { display: inline-flex; align-items: center; gap: 4px; flex: none; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.ps-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.ps-dot[data-status="running"], .ps-dot[data-status="exited"] { background: var(--dsw-alias-state-success-primary); }
.ps-dot[data-status="starting"], .ps-dot[data-status="stopping"] { background: var(--dsw-alias-state-warn-primary); }
.ps-dot[data-status="failed"] { background: var(--dsw-alias-state-error-primary); }
.ps-command { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-family: "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace; }
.ps-actions { display: flex; align-items: center; gap: 3px; flex: none; }
.ps-icon-button, .ps-picker-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  color: var(--dsw-alias-label-secondary);
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
}
.ps-icon-button { width: 26px; padding: 0; }
.ps-icon-button:hover:not(:disabled), .ps-picker-button:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.ps-icon-button[data-tone="stop"]:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
}
.ps-picker-button { gap: 3px; padding: 0 6px; }
.ps-picker-button[aria-expanded="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.ps-icon-button:disabled, .ps-picker-button:disabled { opacity: 0.42; cursor: default; }
.ps-icon-button:focus-visible, .ps-picker-button:focus-visible, .ps-menu-item:focus-visible, .ps-retry:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.ps-picker { display: flex; align-items: center; }
.ps-menu {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 226px;
  overflow: auto;
  margin: 0 8px 8px;
  padding: 4px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
}
.ps-menu-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 6px 7px;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  font: inherit;
}
.ps-menu-item:hover:not(:disabled), .ps-menu-item:focus-visible { background: var(--dsw-alias-bg-layer-2); }
.ps-menu-item:disabled { opacity: 0.45; cursor: default; }
.ps-menu-check { display: inline-flex; width: 14px; height: 16px; align-items: center; justify-content: center; flex: none; color: var(--dsw-alias-brand-primary); }
.ps-menu-copy { display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 1px; }
.ps-menu-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.ps-menu-command { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-family: "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace; }
.ps-menu-badge { flex: none; padding-top: 1px; color: var(--dsw-alias-state-success-primary); font-size: 10px; }
.ps-menu-sep { height: 1px; margin: 4px 4px; background: var(--dsw-alias-border-l1); }
.ps-menu-empty { padding: 9px 8px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.ps-banner { padding: 6px 10px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); font-size: 11px; line-height: 1.45; overflow-wrap: anywhere; }
.ps-banner[data-kind="connection"] { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.ps-terminal-shell {
  position: relative;
  min-height: 226px;
  height: 238px;
  overflow: hidden;
  background: transparent;
  border-top: 1px solid var(--dsw-alias-border-l1);
  border-radius: 0 0 9px 9px;
}
.ps-terminal { width: 100%; height: 100%; padding: 8px 2px 6px 9px; }
.ps-terminal .xterm { height: 100%; }
.ps-terminal .xterm-viewport { background-color: transparent !important; }
.ps-terminal .xterm .xterm-scrollable-element > .scrollbar.vertical {
  right: 2px !important;
  width: 8px !important;
}
.ps-terminal .xterm .xterm-scrollable-element > .scrollbar.vertical > .slider {
  left: 2px !important;
  width: 4px !important;
  border-radius: 999px;
}
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar { width: 8px; height: 8px; }
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-track { margin: 2px 0; background: transparent; }
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-thumb {
  min-height: 32px;
  border-radius: 999px;
  background-color: var(--dsw-alias-scrollbar-bg-l2, color-mix(in srgb, var(--dsw-alias-label-secondary) 32%, transparent));
}
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-thumb:hover {
  background-color: var(--dsw-alias-scrollbar-hover-l2, color-mix(in srgb, var(--dsw-alias-label-secondary) 52%, transparent));
}
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-thumb:active {
  background-color: var(--dsw-alias-label-secondary);
}
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
.ps-terminal .xterm .xterm-viewport::-webkit-scrollbar-corner { background: transparent; }
@supports not selector(::-webkit-scrollbar) {
  .ps-terminal .xterm .xterm-viewport {
    scrollbar-width: thin;
    scrollbar-color: var(--dsw-alias-scrollbar-bg-l2, color-mix(in srgb, var(--dsw-alias-label-secondary) 32%, transparent)) transparent;
  }
}
.ps-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-direction: column;
  padding: 16px;
  pointer-events: none;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
}
.ps-placeholder-title { color: var(--dsw-alias-label-primary); font-size: 12px; }
.ps-placeholder-detail { max-width: 225px; font-size: 10.5px; line-height: 1.45; opacity: 0.82; }
.ps-error-card { padding: 10px; color: var(--dsw-alias-label-secondary); }
.ps-error-title { color: var(--dsw-alias-state-error-primary); margin-bottom: 6px; }
.ps-retry {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  padding: 4px 9px;
  cursor: pointer;
  font: inherit;
}
`

class ApiFailure extends Error {
  constructor(code, status, message) {
    super(message || code)
    this.name = 'ApiFailure'
    this.code = code
    this.status = status
  }
}

async function request(path, options = {}) {
  let response
  try {
    response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiFailure('network', 0, error?.message || 'Network error')
  }
  let data = null
  try {
    data = await response.json()
  } catch {
    // Non-JSON errors are represented by their HTTP status below.
  }
  if (!response.ok) {
    throw new ApiFailure(data?.error?.code || `http-${response.status}`, response.status, data?.error?.message)
  }
  return data
}

function getJson(path, signal) {
  return request(path, { method: 'GET', headers: { accept: 'application/json' }, ...(signal ? { signal } : {}) })
}

function postJson(operation, body, signal) {
  return request(`${BASE}/${operation}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  })
}

async function consumeSse(response, onEvent) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')
      while (true) {
        const boundary = buffer.indexOf('\n\n')
        if (boundary < 0) break
        const block = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        let event = 'message'
        const data = []
        for (const line of block.split('\n')) {
          if (line.startsWith(':') || line.length === 0) continue
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
        }
        if (data.length === 0) continue
        let payload
        try {
          payload = JSON.parse(data.join('\n'))
        } catch {
          throw new ApiFailure('invalid-stream', response.status, 'Invalid event payload')
        }
        onEvent(event, payload)
      }
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // The request was already cancelled or the stream closed.
    }
  }
}

function terminalTheme(element, colorScheme) {
  const style = getComputedStyle(element)
  const token = name => style.getPropertyValue(name).trim()
  const background = token('--dsw-alias-bg-base')
  const foreground = token('--dsw-alias-label-primary')
  const cursor = token('--dsw-alias-brand-primary')
  const selection = token('--dsw-alias-bg-layer-2')
  const dark = {
    black: '#1f2329', red: '#f47067', green: '#7ee787', yellow: '#e3b341', blue: '#79c0ff',
    magenta: '#d2a8ff', cyan: '#56d4dd', white: '#c9d1d9',
    brightBlack: '#6e7681', brightRed: '#ff7b72', brightGreen: '#a5d6ff', brightYellow: '#f2cc60',
    brightBlue: '#a5d6ff', brightMagenta: '#e2c5ff', brightCyan: '#76e3ea', brightWhite: '#f0f6fc',
  }
  const light = {
    black: '#24292f', red: '#cf222e', green: '#116329', yellow: '#9a6700', blue: '#0969da',
    magenta: '#8250df', cyan: '#1b7c83', white: '#6e7781',
    brightBlack: '#57606a', brightRed: '#a40e26', brightGreen: '#1a7f37', brightYellow: '#7d4e00',
    brightBlue: '#0550ae', brightMagenta: '#6639ba', brightCyan: '#1b7c83', brightWhite: '#8c959f',
  }
  const theme = { ...(colorScheme === 'light' ? light : dark) }
  theme.background = 'rgba(0, 0, 0, 0)'
  if (foreground) theme.foreground = foreground
  if (cursor) theme.cursor = cursor
  if (background) theme.cursorAccent = background
  if (selection) theme.selectionBackground = selection
  const scrollbar = token('--dsw-alias-scrollbar-bg-l2')
  const scrollbarHover = token('--dsw-alias-scrollbar-hover-l2')
  if (scrollbar) theme.scrollbarSliderBackground = scrollbar
  if (scrollbarHover || scrollbar) theme.scrollbarSliderHoverBackground = scrollbarHover || scrollbar
  if (scrollbarHover || foreground) theme.scrollbarSliderActiveBackground = scrollbarHover || foreground
  return theme
}

window.__ModuleLoader__.load({
  id: 'dsh-project-scripts',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useRef, useCallback } = React

    function TerminalGlyph({ size = 16 }) {
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.8" y="2.4" width="12.4" height="11.2" rx="2.2" stroke="currentColor" strokeWidth="1.25" />
          <path d="m4.4 6 2.1 2-2.1 2M8.3 10h3.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }

    function ChevronGlyph() {
      return (
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }

    function RestartGlyph() {
      return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M13 8a5 5 0 1 1-1.46-3.54M13 2.8v2.9h-2.9" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }

    function StopGlyph() {
      return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="3.25" y="3.25" width="9.5" height="9.5" rx="1.8" fill="currentColor" />
        </svg>
      )
    }

    function CheckGlyph() {
      return (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="m2.2 6.2 2.4 2.4 5.2-5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }

    function PlayGlyph({ size = 22 }) {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2.75" y="3.5" width="18.5" height="17" rx="4" stroke="currentColor" strokeWidth="1.35" />
          <path d="m9.6 8.1 6 3.9-6 3.9V8.1Z" fill="currentColor" />
        </svg>
      )
    }

    function PluginGlyph() {
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.75" y="2.5" width="12.5" height="11" rx="2.4" stroke="currentColor" strokeWidth="1.3" />
          <path d="M5.4 6.1 7.5 8 5.4 9.9M8.7 10h2.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }

    function statusKey(status) {
      return ['idle', 'starting', 'running', 'stopping', 'exited', 'stopped', 'failed'].includes(status) ? status : 'idle'
    }

    function messageForFailure(t, error, lang) {
      const code = error?.code || 'actionFailed'
      if (code === 'network') return t('error.network')
      const known = ERROR_MESSAGES[lang]?.[code]
      if (known) return known
      const translated = t(`error.${code}`)
      if (translated !== `error.${code}`) return translated
      return error?.message || t('error.actionFailed')
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'theme'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, MESSAGES), 'project-scripts: dictionaries')
        const t = ctx.locale.bind(NS)

        const localeLang = () => {
          try {
            return ctx.locale.getSnapshot().active?.startsWith('zh') ? 'zh' : 'en'
          } catch {
            return 'en'
          }
        }

        function ProjectScriptsCard({ sessionId, useTheme }) {
          const activeTheme = useTheme(snapshot => snapshot.active)
          const colorScheme = activeTheme?.colorScheme || 'dark'
          const [, setLocaleRevision] = useState(0)
          useEffect(() => ctx.locale.subscribe(() => setLocaleRevision(n => n + 1)), [ctx])
          const lang = localeLang()
          const [reloadKey, setReloadKey] = useState(0)
          const [boot, setBoot] = useState({ phase: 'loading' })
          const [info, setInfo] = useState(null)
          const [scripts, setScripts] = useState([])
          const [packageManager, setPackageManager] = useState(null)
          const [problem, setProblem] = useState(null)
          const [connection, setConnection] = useState('connecting')
          const [actionError, setActionError] = useState(null)
          const [busyAction, setBusyAction] = useState(null)
          const [menuOpen, setMenuOpen] = useState(false)
          const [menuBusy, setMenuBusy] = useState(false)
          const terminalHostRef = useRef(null)
          const runtimeRef = useRef(null)
          const workspaceRef = useRef(null)
          const infoRef = useRef(null)
          const generationRef = useRef(0)
          const sequenceRef = useRef(0)
          const commandQueueRef = useRef(Promise.resolve())
          const actionLockRef = useRef(false)
          const pickerRef = useRef(null)
          const menuRef = useRef(null)
          const pickerButtonRef = useRef(null)
          const reconnectRef = useRef(null)

          infoRef.current = info

          useEffect(() => {
            let stopped = false
            const controller = new AbortController()
            setBoot({ phase: 'loading' })
            getJson(`${BASE}/session?sessionId=${encodeURIComponent(sessionId)}`, controller.signal)
              .then(data => {
                if (stopped) return
                workspaceRef.current = data.workspaceId
                setScripts(Array.isArray(data.scripts) ? data.scripts : [])
                setPackageManager(data.packageManager || null)
                setProblem(data.problem || null)
                setInfo(data.state || null)
                setBoot({ phase: 'ready', data })
              })
              .catch(error => {
                if (stopped || error?.name === 'AbortError') return
                if (error?.code === 'session-not-found' || error?.code === 'workspace-not-found') {
                  setBoot({ phase: 'hidden' })
                } else {
                  setBoot({ phase: 'error', error })
                }
              })
            return () => {
              stopped = true
              controller.abort()
            }
          }, [sessionId, reloadKey])

          const data = boot.phase === 'ready' ? boot.data : null
          const workspaceId = data?.workspaceId
          const hasRun = Boolean(info?.hasRun)
          const hasCard = Boolean(data && (data.available || hasRun || problem))
          const status = statusKey(info?.status)

          const reportFailure = useCallback(error => {
            if (error?.name === 'AbortError') return
            setActionError(messageForFailure(t, error, localeLang()))
          }, [t])

          // The terminal object is browser-local. Its PTY belongs to the workspace manager.
          useEffect(() => {
            if (!hasCard || !workspaceId || terminalHostRef.current === null) return undefined
            const host = terminalHostRef.current
            const term = new Terminal({
              cols: infoRef.current?.cols || 80,
              rows: infoRef.current?.rows || 24,
              scrollback: 2000,
              cursorBlink: true,
              convertEol: false,
              allowProposedApi: false,
              allowTransparency: true,
              fontFamily: '"Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace',
              fontSize: 12,
              lineHeight: 1.15,
              theme: terminalTheme(host, colorScheme),
            })
            const fit = new FitAddon()
            term.loadAddon(fit)
            term.open(host)
            const runtime = { term, fit, lastSentCols: 0, lastSentRows: 0, frame: 0 }
            runtimeRef.current = runtime
            const linkProvider = term.registerLinkProvider(createHttpLinkProvider(term, href => {
              window.open(href, '_blank', 'noopener,noreferrer')
            }))

            const enqueue = task => {
              const next = commandQueueRef.current.then(task, task)
              commandQueueRef.current = next.catch(() => {})
              return next
            }
            const sendInput = data => {
              const id = workspaceRef.current
              if (!id || infoRef.current?.status !== 'running') return
              void enqueue(() => postJson('input', { workspaceId: id, data })).catch(reportFailure)
            }
            runtime.sendResize = force => {
              const id = workspaceRef.current
              if (!id) return
              if (!force && runtime.lastSentCols === term.cols && runtime.lastSentRows === term.rows) return
              runtime.lastSentCols = term.cols
              runtime.lastSentRows = term.rows
              void enqueue(() => postJson('resize', { workspaceId: id, cols: term.cols, rows: term.rows })).catch(reportFailure)
            }
            const fitAndResize = () => {
              if (!host.isConnected || host.clientWidth < 40 || host.clientHeight < 20) return
              try {
                fit.fit()
              } catch {
                return
              }
              runtime.sendResize(false)
            }
            runtime.fitAndResize = fitAndResize
            const dataSubscription = term.onData(sendInput)
            const onFocus = () => {
              cancelAnimationFrame(runtime.frame)
              runtime.frame = requestAnimationFrame(fitAndResize)
            }
            host.addEventListener('focusin', onFocus)
            runtime.frame = requestAnimationFrame(fitAndResize)
            let observer
            if (typeof ResizeObserver === 'function') {
              observer = new ResizeObserver(() => {
                cancelAnimationFrame(runtime.frame)
                runtime.frame = requestAnimationFrame(fitAndResize)
              })
              observer.observe(host)
            }

            return () => {
              cancelAnimationFrame(runtime.frame)
              observer?.disconnect()
              dataSubscription.dispose()
              host.removeEventListener('focusin', onFocus)
              linkProvider.dispose()
              term.dispose()
              if (runtimeRef.current === runtime) runtimeRef.current = null
            }
          }, [hasCard, workspaceId, sessionId, reportFailure])

          useEffect(() => {
            const runtime = runtimeRef.current
            if (!runtime) return undefined
            const frame = requestAnimationFrame(() => {
              if (runtimeRef.current !== runtime) return
              runtime.term.options.theme = terminalTheme(terminalHostRef.current, colorScheme)
            })
            return () => cancelAnimationFrame(frame)
          }, [colorScheme, activeTheme?.id, activeTheme])

          const enabled = Boolean(hasCard && workspaceId)
          useEffect(() => {
            if (!enabled || !workspaceId) return undefined
            let stopped = false
            let controller
            let retryTimer
            let attempt = 0

            const writeSnapshot = payload => {
              const runtime = runtimeRef.current
              if (!runtime) return
              runtime.term.reset()
              if (payload.truncated) runtime.term.write('\u001b[2m… earlier output was omitted …\u001b[0m\r\n')
              if (payload.output) runtime.term.write(payload.output)
            }

            const connect = async () => {
              if (stopped) return
              controller = new AbortController()
              setConnection(attempt === 0 ? 'connecting' : 'retrying')
              try {
                const response = await fetch(`${BASE}/stream?workspaceId=${encodeURIComponent(workspaceId)}`, {
                  method: 'GET',
                  credentials: 'same-origin',
                  cache: 'no-store',
                  headers: { accept: 'text/event-stream' },
                  signal: controller.signal,
                })
                if (!response.ok) {
                  let data
                  try { data = await response.json() } catch { /* status is enough */ }
                  throw new ApiFailure(data?.error?.code || `http-${response.status}`, response.status, data?.error?.message)
                }
                if (!response.body) throw new ApiFailure('invalid-stream', response.status, 'Missing event stream')
                attempt = 0
                setConnection('open')
                await consumeSse(response, (event, payload) => {
                  if (event === 'snapshot') {
                    generationRef.current = payload.generation
                    sequenceRef.current = payload.seq
                    setInfo(payload.info)
                    writeSnapshot(payload)
                  } else if (event === 'reset') {
                    generationRef.current = payload.generation
                    sequenceRef.current = 0
                    setInfo(payload.info)
                    runtimeRef.current?.term.reset()
                  } else if (event === 'state') {
                    setInfo(payload.info)
                    const runtime = runtimeRef.current
                    if (runtime && payload.info.status === 'running'
                      && (runtime.term.cols !== payload.info.cols || runtime.term.rows !== payload.info.rows)) {
                      runtime.term.resize(payload.info.cols, payload.info.rows)
                      runtime.lastSentCols = payload.info.cols
                      runtime.lastSentRows = payload.info.rows
                    }
                  } else if (event === 'output') {
                    if (payload.generation !== generationRef.current) return
                    if (payload.seq <= sequenceRef.current) return
                    if (payload.seq !== sequenceRef.current + 1) throw new ApiFailure('stream-gap', 0, 'Terminal output sequence gap')
                    sequenceRef.current = payload.seq
                    runtimeRef.current?.term.write(payload.data)
                  } else if (event === 'closed') {
                    throw new ApiFailure('stream-closed', 0, 'Terminal stream closed')
                  }
                })
              } catch (error) {
                if (stopped || error?.name === 'AbortError') return
              }
              if (stopped) return
              setConnection('retrying')
              attempt += 1
              retryTimer = setTimeout(connect, Math.min(1000 * 2 ** (attempt - 1), 5000))
            }
            reconnectRef.current = () => {
              try { controller?.abort() } catch { /* already closed */ }
              clearTimeout(retryTimer)
              attempt = 0
              void connect()
            }
            void connect()
            return () => {
              stopped = true
              clearTimeout(retryTimer)
              controller?.abort()
              if (reconnectRef.current) reconnectRef.current = null
            }
          }, [enabled, workspaceId])

          useEffect(() => {
            if (!menuOpen) return undefined
            const onPointer = event => {
              if (pickerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return
              setMenuOpen(false)
            }
            const onKey = event => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setMenuOpen(false)
                pickerButtonRef.current?.focus()
              }
            }
            document.addEventListener('pointerdown', onPointer, true)
            document.addEventListener('keydown', onKey, true)
            const frame = requestAnimationFrame(() => {
              const first = menuRef.current?.querySelector('.ps-menu-item:not(:disabled)')
              ;(first ?? menuRef.current)?.focus()
            })
            return () => {
              cancelAnimationFrame(frame)
              document.removeEventListener('pointerdown', onPointer, true)
              document.removeEventListener('keydown', onKey, true)
            }
          }, [menuOpen])

          const runAction = async (operation, body) => {
            if (!workspaceId || actionLockRef.current) return
            actionLockRef.current = true
            setBusyAction(operation)
            setActionError(null)
            try {
              const next = await postJson(operation, { workspaceId, ...body })
              if (next?.status) setInfo(next)
            } catch (error) {
              reportFailure(error)
            } finally {
              actionLockRef.current = false
              setBusyAction(null)
            }
          }

          const refreshScripts = async () => {
            if (!workspaceId) return
            setMenuBusy(true)
            try {
              const fresh = await getJson(`${BASE}/workspace?workspaceId=${encodeURIComponent(workspaceId)}`)
              setScripts(Array.isArray(fresh.scripts) ? fresh.scripts : [])
              setPackageManager(fresh.packageManager || null)
              setProblem(fresh.problem || null)
              setActionError(null)
            } catch (error) {
              reportFailure(error)
            } finally {
              setMenuBusy(false)
            }
          }

          const togglePicker = () => {
            if (menuOpen) {
              setMenuOpen(false)
              return
            }
            setMenuOpen(true)
            void refreshScripts()
          }

          const chooseScript = async script => {
            setMenuOpen(false)
            if (!script) return
            const active = status === 'running' || status === 'starting' || status === 'stopping'
            if (script === info?.script && active) return
            await runAction('start', { script })
          }

          const closePickerOnBlur = event => {
            const next = event.relatedTarget
            if (next && (pickerRef.current?.contains(next) || menuRef.current?.contains(next))) return
            setMenuOpen(false)
          }

          const onPickerButtonKeyDown = event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
            event.preventDefault()
            if (menuOpen) {
              menuRef.current?.querySelector('.ps-menu-item:not(:disabled)')?.focus()
            } else {
              setMenuOpen(true)
              void refreshScripts()
            }
          }

          const onMenuKeyDown = event => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
            const items = [...(menuRef.current?.querySelectorAll('.ps-menu-item:not(:disabled)') || [])]
            if (items.length === 0) return
            event.preventDefault()
            const index = items.indexOf(document.activeElement)
            let next = index
            if (event.key === 'ArrowDown') next = (index + 1 + items.length) % items.length
            if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
            if (event.key === 'Home') next = 0
            if (event.key === 'End') next = items.length - 1
            items[next]?.focus()
          }

          if (boot.phase === 'loading' || boot.phase === 'hidden') return null
          if (boot.phase === 'error') {
            return (
              <div className="ps-card">
                <style>{PLUGIN_CSS}</style>
                <div className="ps-error-card">
                  <div className="ps-error-title">{t('card.loadError')}</div>
                  <div>{messageForFailure(t, boot.error, lang)}</div>
                  <button type="button" className="ps-retry" onClick={() => setReloadKey(key => key + 1)}>{t('card.retry')}</button>
                </div>
              </div>
            )
          }
          if (!hasCard) return null

          const busy = busyAction !== null
          const transitioning = status === 'starting' || status === 'stopping'
          const serviceActive = status === 'running' || status === 'starting' || status === 'stopping'
          const canRestart = Boolean(info?.script) && !busy && !transitioning
          const canStop = (status === 'running' || status === 'starting') && !busy
          const showHint = !hasRun
          const visibleError = actionError || (status === 'failed' && info?.error ? messageForFailure(t, info.error, lang) : null)
          const problemText = problem ? messageForFailure(t, problem, lang) : null
          const dotTone = status === 'exited' && info?.exitCode !== null && info?.exitCode !== undefined && info.exitCode !== 0
            ? 'failed'
            : status === 'stopped' ? 'idle' : status

          const pickerMenu = menuOpen ? (
            <div
              ref={menuRef}
              className="ps-menu"
              role="menu"
              aria-label={t('picker.aria')}
              tabIndex={-1}
              onKeyDown={onMenuKeyDown}
              onBlur={closePickerOnBlur}
            >
              {scripts.length === 0 ? (
                <div className="ps-menu-empty">{menuBusy ? t('picker.loading') : t('picker.empty')}</div>
              ) : scripts.map(script => {
                const current = info?.script === script
                const unavailable = busy || (current && (status === 'running' || status === 'starting' || status === 'stopping'))
                return (
                  <button
                    key={script}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    className="ps-menu-item"
                    disabled={unavailable}
                    onClick={() => void chooseScript(script)}
                  >
                    <span className="ps-menu-check">{current ? <CheckGlyph /> : null}</span>
                    <span className="ps-menu-copy">
                      <span className="ps-menu-name">{script}</span>
                      <span className="ps-menu-command">{packageManager ? `${packageManager} run ${script}` : script}</span>
                    </span>
                    {current && <span className="ps-menu-badge">{t('picker.current')}</span>}
                  </button>
                )
              })}
              {info?.hasRun && (
                <>
                  <div className="ps-menu-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="ps-menu-item"
                    disabled={!canStop}
                    onClick={() => {
                      setMenuOpen(false)
                      void runAction('stop', {})
                    }}
                  >
                    <span className="ps-menu-check" />
                    <span className="ps-menu-copy"><span className="ps-menu-name">{t('picker.stop')}</span></span>
                  </button>
                </>
              )}
            </div>
          ) : null

          return (
            <div className="ps-card" data-project-scripts-workspace={workspaceId}>
              <style>{xtermCss}{'\n'}{PLUGIN_CSS}</style>
              <div className="ps-header">
                <div className="ps-heading">
                  <div className="ps-title-row">
                    <span className="ps-script" title={info?.script || undefined}>{info?.script || t('card.noCommand')}</span>
                    <span className="ps-status" aria-live="polite">
                      <span className="ps-dot" data-status={dotTone} />
                      <span>{t(`status.${status}`)}{info?.status === 'exited' && info.exitCode !== null && info.exitCode !== undefined ? ` ${info.exitCode}` : ''}</span>
                    </span>
                  </div>
                  <div className="ps-command" title={info?.command || undefined}>
                    {info?.command || (packageManager ? `${packageManager} run …` : 'package.json · scripts')}
                  </div>
                </div>
                <div className="ps-actions">
                  {serviceActive && (
                    <button
                      type="button"
                      className="ps-icon-button"
                      data-tone="stop"
                      aria-label={canStop ? t('card.stop') : `${t('card.stop')} · ${busyAction || t(`status.${status}`)}`}
                      title={t('card.stop')}
                      disabled={!canStop}
                      onClick={() => void runAction('stop', {})}
                    >
                      <StopGlyph />
                    </button>
                  )}
                  {info?.script && (
                    <button
                      type="button"
                      className="ps-icon-button"
                      aria-label={canRestart ? t('card.restart') : `${t('card.restart')} · ${busyAction || t(`status.${status}`)}`}
                      title={t('card.restart')}
                      disabled={!canRestart}
                      onClick={() => void runAction('restart', {})}
                    >
                      <RestartGlyph />
                    </button>
                  )}
                  <div className="ps-picker" ref={pickerRef}>
                    <button
                      ref={pickerButtonRef}
                      type="button"
                      className="ps-picker-button"
                      aria-label={t('picker.aria')}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      title={t('picker.aria')}
                      onClick={togglePicker}
                      onKeyDown={onPickerButtonKeyDown}
                      onBlur={closePickerOnBlur}
                    >
                      <TerminalGlyph size={14} />
                      <span>{t('picker.label')}</span>
                      <ChevronGlyph />
                    </button>
                  </div>
                </div>
              </div>
              {pickerMenu}
              {visibleError && <div className="ps-banner" role="alert">{visibleError}</div>}
              {!visibleError && problemText && <div className="ps-banner" role="alert">{problemText}</div>}
              {connection === 'retrying' && (
                <div className="ps-banner" data-kind="connection" role="status">{t('card.reconnecting')}</div>
              )}
              <div className="ps-terminal-shell" aria-label={t('card.terminalAria')}>
                <div ref={terminalHostRef} className="ps-terminal" />
                {showHint && (
                  <div className="ps-placeholder">
                    <PlayGlyph size={24} />
                    <div className="ps-placeholder-title">{scripts.length > 0 ? t('card.hint') : t('card.noScripts')}</div>
                    {scripts.length > 0 && <div className="ps-placeholder-detail">{t('card.hintDetail')}</div>}
                  </div>
                )}
              </div>
            </div>
          )
        }

        ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
          name: 'contextMenu.icon',
          key: 'project-scripts.icon',
        }, PluginGlyph))

        ctx.effect(() => ctx.contextMenus.register({
          id: 'project-scripts.workspace',
          target: 'workspace',
          order: 140,
          observe: () => [ctx.locale],
          resolve: async ({ workspaceId }) => {
            let data
            try {
              data = await getJson(`${BASE}/workspace?workspaceId=${encodeURIComponent(workspaceId)}`)
            } catch {
              return []
            }
            if (data.problem) {
              return [{
                id: 'start',
                label: t('menu.start'),
                icon: { key: 'project-scripts.icon' },
                disabled: true,
                children: [{ id: 'unavailable', label: t('menu.unavailable'), disabled: true }],
              }]
            }
            if (!Array.isArray(data.scripts) || data.scripts.length === 0) return []
            const state = data.state || {}
            const active = state.status === 'running' || state.status === 'starting' || state.status === 'stopping'
            return [{
              id: 'start',
              label: t('menu.start'),
              icon: { key: 'project-scripts.icon' },
              children: data.scripts.map(script => {
                const current = state.script === script
                const running = current && active
                return {
                  id: `script:${script}`,
                  label: running ? `${script} · ${t('menu.running')}` : script,
                  disabled: state.status === 'stopping' || running,
                  failureLabel: t('error.actionFailed'),
                  run: async () => {
                    try {
                      const next = await postJson('start', { workspaceId, script })
                      const switched = active && state.script && state.script !== script
                      ctx.contextMenus.notify(`${t(switched ? 'notice.switched' : 'notice.started')}${next?.command || script}`, true)
                    } catch (error) {
                      ctx.contextMenus.notify(messageForFailure(t, error, localeLang()), false)
                    }
                  },
                }
              }),
            }]
          },
        }), 'project-scripts: workspace menu')

        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id: 'project-scripts',
          order: 50,
          label: () => t('section.title'),
        }, ProjectScriptsCard))
      },
    }
  },
})
