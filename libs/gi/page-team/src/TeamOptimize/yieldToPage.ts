/**
 * Lets the page paint and take input between long steps on the main thread: `scheduler.yield`
 * where there is one, else a message (not a timer, which a hidden tab holds to one a second)
 */
export function yieldToPage(): Promise<void> {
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
