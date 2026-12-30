/** Resolves once the page is in sight, with whether it was out of it: a phone loads nothing then */
async function inSight() {
  if (globalThis.document?.visibilityState !== 'hidden') return false
  await new Promise<void>((resolve) => {
    const look = () => {
      if (document.visibilityState === 'hidden') return
      document.removeEventListener('visibilitychange', look)
      resolve()
    }
    document.addEventListener('visibilitychange', look)
  })
  return true
}

/** Whether nothing comes from the site now: a page loaded anew would be the browser's error page */
async function isOffline() {
  try {
    await fetch(location.href, {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    return false
  } catch {
    return true
  }
}

/**
 * Runs `load`, and again when it fails for a file that did not arrive: a phone cuts what is loading
 * when the browser goes out of sight, and a page that misses a script is loaded anew. Three times,
 * and for half a minute while the connection is lost.
 */
async function tryAgain<T>(
  load: () => Promise<T>,
  isCut: (error: Error) => boolean
): Promise<T> {
  let tries = 0
  let began = Date.now()
  while (true) {
    try {
      return await load()
    } catch (error) {
      if (!isCut(error as Error)) throw error
      tries++
      if (await inSight()) {
        tries = 0
        began = Date.now()
      }
      if (tries > 2 && (Date.now() - began > 30_000 || !(await isOffline())))
        throw error
      await new Promise((resolve) =>
        setTimeout(resolve, tries < 2 ? 300 : 2000)
      )
      await inSight()
    }
  }
}

/**
 * An `import()`, asked for again when a script did not arrive. `resolve` gives the address of the
 * file it names, as `import.meta.resolve` does.
 */
export async function importAgain<T>(
  load: () => Promise<T>,
  resolve: (file: string) => string | undefined
): Promise<T> {
  const [, file] = /import\(\s*["'`]([^"'`]+)/.exec(String(load)) ?? []
  // (Vite names the scripts to preload only for one that needs others)
  const address = file && resolve(file)
  if (address) await arrives(address)
  try {
    return await tryAgain(load, (error) =>
      /imported module|module script failed/i.test(error?.message)
    )
  } catch (error) {
    const failed = error as Error & { script?: string }
    // (Chrome may name one it needs, and Safari none)
    failed.script = file
    if (file && /module script failed/i.test(failed?.message))
      failed.message += ` ${file}`
    throw failed
  }
}

/** Resolves once `file` arrived for an `import()`: ahead of it, and without running it */
const preload = (file: string) =>
  new Promise<void>((resolve, reject) => {
    const link = document.createElement('link')
    if (!link.relList.supports?.('modulepreload')) return reject()
    link.rel = 'modulepreload'
    link.as = 'script'
    link.crossOrigin = ''
    link.href = file
    link.onload = () => resolve()
    link.onerror = reject
    setTimeout(resolve, 20_000)
    document.head.append(link)
  })

const arriving: Record<string, Promise<unknown>> = {}
/**
 * Safari remembers that a script another one needs did not arrive, and fails every later import of
 * them. So there each script an import needs is waited for first; one that was cut is fetched, which
 * also makes Safari forget. Undefined where there is nothing to wait for.
 */
export function arrives(file: string): Promise<unknown> | undefined {
  if (!/Apple/.test(navigator.vendor) || !/\.js$/.test(file)) return undefined
  const links = Array.from(document.getElementsByTagName('link'))
  if (!(file in arriving) && links.some((link) => link.href === file))
    return undefined
  arriving[file] ??= preload(file).catch(() =>
    tryAgain(
      () => fetch(file).then((response) => response.arrayBuffer()),
      () => true
    ).catch(() => {
      delete arriving[file]
    })
  )
  return arriving[file]
}

/** All of the above as text, for Vite's import helper: these functions use nothing else */
export const importHelpers = [
  'const arriving = {}',
  `const preload = ${preload}`,
  inSight,
  isOffline,
  tryAgain,
  importAgain,
  arrives,
].join('\n')
