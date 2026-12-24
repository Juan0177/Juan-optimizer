/** Runs `fn` when the page is idle, after `timeout` ms at most; returns what calls it off */
export function whenIdle(fn: () => void, timeout: number): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout })
    return () => cancelIdleCallback(id)
  }
  // (Safari)
  const id = setTimeout(fn, 16)
  return () => clearTimeout(id)
}
