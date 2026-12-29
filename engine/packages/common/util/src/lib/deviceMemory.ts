/** Safari's engine, in every browser on an iPhone too (Chrome's calls itself AppleWebKit/537.36) */
const IS_WEBKIT = /AppleWebKit\/(?!537\.36)/
/** What to go by there (GB): it closes a page out of sight that takes 4, and on a phone much sooner */
const WEBKIT_GB = 4

/**
 * The device's memory in GB, as the browser rounds it, on the page and in its workers. Undefined
 * where the browser doesn't say and lets a page take what there is (Firefox).
 */
export function deviceMemoryGb(): number | undefined {
  const { deviceMemory, userAgent = '' } = (globalThis.navigator ??
    {}) as Partial<Navigator> & { deviceMemory?: number }
  return deviceMemory ?? (IS_WEBKIT.test(userAgent) ? WEBKIT_GB : undefined)
}
