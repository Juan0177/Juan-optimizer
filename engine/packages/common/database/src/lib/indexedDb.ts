/*
 * Safari up to 18: once the process that keeps the browser's databases has ended (it can in the
 * background, or when memory runs low), a page gets no connection to them any more ("Connection to
 * Indexed Database server lost. Refresh the page to try again"). A document made after that does:
 * an empty frame's, kept in the page as its connections end with it.
 */
let frame: HTMLIFrameElement | undefined
/** What still waits in a replaced frame is answered long before (ms): never, once that is gone */
const FRAME_ENDS_MS = 60_000

const isServerLost = (error: unknown) =>
  /Indexed Database server lost/.test(
    (error as Partial<Error> | undefined)?.message ?? ''
  )

function factoryOf(from: HTMLIFrameElement | undefined): IDBFactory {
  const factory = from
    ? from.contentWindow?.indexedDB
    : (globalThis.indexedDB as IDBFactory | undefined)
  if (!factory) throw new Error('IndexedDB is not available')
  return factory
}

/**
 * Opens a database (`open`) with the page's IndexedDB, or with a frame's once the page's is cut off
 * for good. The errors of a frame's are of its own classes: no `instanceof` finds them.
 */
export async function withIndexedDb<T>(
  open: (factory: IDBFactory) => Promise<T>
): Promise<T> {
  const used = frame
  try {
    return await open(factoryOf(used))
  } catch (error) {
    if (!isServerLost(error) || typeof document === 'undefined') throw error
    // (unless it was replaced meanwhile, for another database)
    if (frame === used) {
      if (used) setTimeout(() => used.remove(), FRAME_ENDS_MS)
      frame = document.createElement('iframe')
      frame.hidden = true
      document.body.append(frame)
    }
    return open(factoryOf(frame))
  }
}
