/**
 * Keeps the site on its latest deploy. The build has an id (`__GO_BUILD_ID__`); the live site
 * says its own in version.json, which the service worker never caches. A page running an older
 * build reloads onto the new one only when the app has just opened and nothing was clicked yet;
 * otherwise it says so (`UpdateBanner`) and the user reloads when it suits them (`applyUpdate`),
 * so a run in progress is not lost. Nothing else reloads a page: a new deploy's service worker
 * waits for that Reload (public/sw.js). One automatic reload per build at most: a network that
 * keeps failing cannot make it loop.
 */
declare const __GO_BUILD_ID__: string

const RELOADED = 'go-reloaded-for'
let latest: string | undefined
/** The release version version.json gave with `latest` (sites deployed before 1.0.0 give none) */
let latestVersion: string | undefined
const listeners = new Set<() => void>()

/** The build this page runs */
export const currentBuild =
  typeof __GO_BUILD_ID__ === 'string' ? __GO_BUILD_ID__ : 'dev'

/** The live site's build, if it is newer than this page's (known after a check) */
export function newerBuild(): string | undefined {
  return latest && latest !== currentBuild ? latest : undefined
}

/** The live site's release version, when it is newer than this page's build and says it */
export function newerVersion(): string | undefined {
  return newerBuild() && latestVersion
}

/** Reloads the page once for `build`: never twice in a row for it */
function reloadOnce(build: string) {
  if (sessionStorage.getItem(RELOADED) === build) return
  sessionStorage.setItem(RELOADED, build)
  window.location.reload()
}

/** A waiting worker, once the one installing (if any) is done, or after `ms` */
function waitingWorker(reg: ServiceWorkerRegistration, ms: number) {
  const installing = reg.installing
  if (reg.waiting || !installing) return Promise.resolve(reg.waiting)
  return new Promise<ServiceWorker | null>((resolve) => {
    const settle = () => {
      installing.removeEventListener('statechange', done)
      resolve(reg.waiting)
    }
    const done = () => {
      if (installing.state !== 'installing') settle()
    }
    installing.addEventListener('statechange', done)
    setTimeout(settle, ms)
  })
}

let applying: Promise<void> | undefined
/**
 * Reloads onto the live build (the update notice's Reload): the new deploy's service worker,
 * once the browser has it, takes over first, so the page reloads once, under it
 */
export function applyUpdate(): Promise<void> {
  applying ??= (async () => {
    const container = navigator.serviceWorker
    const reg = await container?.getRegistration().catch(() => undefined)
    if (container && reg) {
      await reg.update().catch(() => undefined)
      const worker = await waitingWorker(reg, 5000)
      if (worker) {
        const taken = new Promise((resolve) =>
          container.addEventListener('controllerchange', resolve, {
            once: true,
          })
        )
        worker.postMessage('skipWaiting')
        await Promise.race([
          taken,
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ])
      }
    }
    window.location.reload()
  })().finally(() => {
    // (still here: the reload was cancelled, as at the unsaved-changes prompt; it may be asked again)
    setTimeout(() => {
      applying = undefined
    }, 2000)
  })
  return applying
}

async function check(): Promise<void> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!res.ok) return
    const { build, version } = (await res.json()) as {
      build?: string
      version?: string
    }
    if (!build || build === latest) return
    latest = build
    latestVersion = version
    for (const listener of listeners) listener()
  } catch {
    // offline: checked again when the network is back
  }
}

/** Starts checking: now, when the network comes back, and when the tab is shown again */
export function startUpdateCheck() {
  const opened = performance.now()
  // (a click or key press: the user started, the update notice says it instead)
  let used = false
  const use = () => {
    used = true
  }
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, use, { capture: true, once: true })
  // just opened on an old build (the offline cache's page): reload now, nothing to lose yet
  check().then(() => {
    const newer = newerBuild()
    if (newer && !used && performance.now() - opened < 15000) reloadOnce(newer)
  })
  window.addEventListener('online', () => void check())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check()
  })
  // and every 30 minutes, for a tab left open
  setInterval(() => void check(), 30 * 60 * 1000)
}

/** Subscribes to "a newer build is live" (for `UpdateBanner`) */
export function onNewerBuild(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
