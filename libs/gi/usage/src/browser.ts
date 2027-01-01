import type { Device } from './names'

export function device(): Device {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return 'desktop'
  return Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet'
}

/** On a browser that is not counted: by the switch in Settings, or an address with `?notrack` */
export const OFF_KEY = 'stellar-notrack'
/** Whether this browser is counted (Settings) */
export function isCounted() {
  return readStored('localStorage', OFF_KEY) === undefined
}

/** This tab's source, from a page of the site before the app (`KEEP_SOURCE` in the SEO pages) */
export const FROM_KEY = 'stellar-from'
export const withoutWww = (host: string) => host.replace(/^www\./, '')
/** The app's own page, in any language: every other address of the site is a static page */
export const isApp = (path: string) =>
  /^\/(([a-z]{2}|zh-han[st])\/)?$/.test(path)

/** The page whose link was followed here, if it is one of this site's */
export function ownReferrer() {
  const { referrer } = document
  const isHere = referrer.startsWith(`${location.origin}/`)
  return isHere && navigationType() === 'navigate'
    ? new URL(referrer).pathname
    : undefined
}

/** The site whose link was followed here: its name, not the page. Each is told once */
export function takeSource() {
  const kept = readStored<string>('sessionStorage', FROM_KEY)
  store('sessionStorage', FROM_KEY, undefined)
  try {
    const host = withoutWww(new URL(document.referrer).host)
    return host === withoutWww(location.host) ? kept : host
  } catch {
    return kept
  }
}

/** How the page was opened: `navigate`, `reload` or `back_forward` */
export const navigationType = () =>
  (
    performance.getEntriesByType?.('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined
  )?.type
export const isReload = () => navigationType() === 'reload'

/** JavaScript memory in use, in MB (Chrome only) */
export function heapNow() {
  const { memory } = performance as { memory?: { usedJSHeapSize: number } }
  return memory && Math.round(memory.usedJSHeapSize / 1e6)
}

export function hardware() {
  const { deviceMemory, hardwareConcurrency } = navigator as Navigator & {
    deviceMemory?: number
  }
  const { memory } = performance as { memory?: { jsHeapSizeLimit: number } }
  return {
    ...(memory && { limit: Math.round(memory.jsHeapSizeLimit / 1e6) }),
    ...(deviceMemory && { memory: deviceMemory }),
    ...(hardwareConcurrency && { cores: hardwareConcurrency }),
  }
}

export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

type StorageName = 'localStorage' | 'sessionStorage'

export function readStored<T>(storage: StorageName, key: string) {
  try {
    const raw = window[storage].getItem(key)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}

/** (storage that is full or off: the counts do without) */
export function store(storage: StorageName, key: string, value: unknown) {
  try {
    if (value === undefined) window[storage].removeItem(key)
    else window[storage].setItem(key, JSON.stringify(value))
  } catch {}
}

/** Sends a post, also from a page that is going; tells whether it was taken */
export async function send(url: string, body: string) {
  try {
    if (!('keepalive' in Request.prototype))
      return navigator.sendBeacon(url, body)
    const { ok } = await fetch(url, {
      method: 'POST',
      // (plain text: a request the browser sends without asking the server first)
      headers: { 'Content-Type': 'text/plain' },
      body,
      keepalive: true,
      credentials: 'omit',
    })
    return ok
  } catch {
    return false
  }
}
