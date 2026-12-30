/** Stable failures crossing the Host/Client boundary. */

export class ProjectScriptsError extends Error {
  /**
   * @param {string} code - stable machine-readable failure code.
   * @param {number} status - HTTP status used by the local route layer.
   * @param {string} message - short technical description; the Client localizes codes.
   */
  constructor(code, status, message) {
    super(message)
    this.name = 'ProjectScriptsError'
    this.code = code
    this.status = status
  }
}

/** Keep only a bounded, non-stack diagnostic from an arbitrary failure. */
export function diagnostic(error, fallback = 'Unexpected project service failure') {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return text.length > 0 ? text.slice(0, 500) : fallback
}
