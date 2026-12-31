/** Safari's engine, in every browser on an iPhone too (Chrome's calls itself AppleWebKit/537.36) */
const IS_WEBKIT = /AppleWebKit\/(?!537\.36)/
const IS_PHONE = /iPhone|iPad|iPod/
/** What to go by there (GB): it closes a page that takes 4 (out of sight), and on a phone much sooner */
const WEBKIT_GB = 4
const PHONE_GB = 2

/**
 * Chrome gives a page and its workers 4 GB together, whatever the device has: beside a page that
 * holds this much (bytes) there is as little room for workers as on a device with 4
 */
const LARGE_PAGE = 1e9
const LARGE_PAGE_GB = 4

const NO_MEMORY =
  /out of memory|could not allocate|allocation failed|allocation size overflow|invalid array buffer length|memory access out of bounds/i

/** Whether the browser had no memory left for something (Firefox throws a plain text then) */
export const isOutOfMemory = (error: unknown) =>
  NO_MEMORY.test(String(Object(error).message ?? error))

/** In localStorage: when a run here last took more memory than there was */
const RAN_OUT_KEY = 'go_tab_died'
const RAN_OUT_MS = 7 * 24 * 60 * 60 * 1000

/**
 * A run ran out of memory, or the tab died during one: for a week the runs here take less
 * (`deviceMemoryGb`)
 */
export function noteOutOfMemory() {
  try {
    localStorage.setItem(RAN_OUT_KEY, String(Date.now()))
  } catch {
    // (no storage: the next one starts as this one did)
  }
}
const hasRunOut = () => {
  try {
    return Date.now() - Number(localStorage.getItem(RAN_OUT_KEY)) < RAN_OUT_MS
  } catch {
    return false
  }
}

/** What the page holds, where the browser says (Chrome, on the page only; up to 20 min old) */
const pageHolds = () =>
  (
    globalThis.performance as
      | { memory?: { totalJSHeapSize: number } }
      | undefined
  )?.memory?.totalJSHeapSize ?? 0

/**
 * The device's memory in GB, as the browser rounds it, on the page and in its workers; less where
 * the browser gives a page less. Undefined where it doesn't say and lets a page take what there is
 * (Firefox). A step less where that was too much (`noteOutOfMemory`; the page knows, its workers
 * don't).
 */
export function deviceMemoryGb(): number | undefined {
  const gb = memoryGb()
  if (!hasRunOut()) return gb
  return gb === undefined || gb > LARGE_PAGE_GB ? LARGE_PAGE_GB : PHONE_GB
}

function memoryGb(): number | undefined {
  const { deviceMemory, userAgent = '' } = (globalThis.navigator ??
    {}) as Partial<Navigator> & { deviceMemory?: number }
  if (pageHolds() > LARGE_PAGE)
    return Math.min(deviceMemory ?? LARGE_PAGE_GB, LARGE_PAGE_GB)
  if (deviceMemory || !IS_WEBKIT.test(userAgent)) return deviceMemory
  return IS_PHONE.test(userAgent) ? PHONE_GB : WEBKIT_GB
}
