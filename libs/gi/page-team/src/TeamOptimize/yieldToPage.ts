const nextTask = (): Promise<void> => {
  const scheduler = (
    globalThis as { scheduler?: { yield?: () => Promise<void> } }
  ).scheduler
  if (scheduler?.yield) return scheduler.yield()
  if (typeof MessageChannel === 'undefined')
    return new Promise((resolve) => setTimeout(resolve, 0))
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(undefined)
  })
}

/**
 * Lets the page paint and take input between long steps on the main thread. On a page in view,
 * after its next frame is drawn (a yield alone can run two steps in one frame); hidden, at once,
 * by `scheduler.yield` or a message (a timer, which a hidden tab holds to one a second, only if a
 * frame never comes)
 */
export function yieldToPage(): Promise<void> {
  if (
    typeof document === 'undefined' ||
    document.visibilityState !== 'visible' ||
    typeof requestAnimationFrame === 'undefined'
  )
    return nextTask()
  return new Promise((resolve) => {
    let done = false
    const go = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(go, 100)
    requestAnimationFrame(() => nextTask().then(go))
  })
}
