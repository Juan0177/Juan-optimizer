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
 * (Firefox).
 */
export function deviceMemoryGb(): number | undefined {
  const { deviceMemory, userAgent = '' } = (globalThis.navigator ??
    {}) as Partial<Navigator> & { deviceMemory?: number }
  if (pageHolds() > LARGE_PAGE)
    return Math.min(deviceMemory ?? LARGE_PAGE_GB, LARGE_PAGE_GB)
  if (deviceMemory || !IS_WEBKIT.test(userAgent)) return deviceMemory
  return IS_PHONE.test(userAgent) ? PHONE_GB : WEBKIT_GB
}
