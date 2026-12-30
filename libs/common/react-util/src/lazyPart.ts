import type { ComponentType, LazyExoticComponent } from 'react'
// biome-ignore lint/style/noRestrictedImports: lazyPart itself
import { lazy } from 'react'

type PartModule = { default: ComponentType<any> }
type Part<T extends ComponentType<any>> = LazyExoticComponent<T> & {
  preload: () => Promise<unknown>
  ahead: () => Promise<unknown>
}

/** The scripts that are fetched before anything on the page needs them */
const fetchedAhead = new Set<string>()
/** The scripts the page may need later that nothing asked for yet, with what fetches them */
const unasked = new Map<string, () => Promise<unknown>>()
/** The file that a built `import()` names */
const scriptOf = (load: () => unknown) =>
  /import\(\s*["'`]([^"'`]+)/.exec(String(load))?.[1]
/** Whether nothing on the page waits for the script an `import()` failed for (see importAgain.ts) */
export const isOnlyAhead = (error: unknown) =>
  fetchedAhead.has((error as { script?: string } | undefined)?.script ?? '')

/** Runs `load`, the `import()` of a script that nothing waits for yet */
export function fetchAhead<T>(load: () => Promise<T>): Promise<T> {
  const script = scriptOf(load)
  if (script) fetchedAhead.add(script)
  return load().finally(() => script && fetchedAhead.delete(script))
}

/**
 * Fetches one more script that the page may need later; undefined once it has them all. A tab left
 * open for long outlives its build: what it has not fetched by then, the site no longer has.
 */
export function fetchNextAhead(): Promise<unknown> | undefined {
  for (const [script, ahead] of unasked) {
    unasked.delete(script)
    return ahead()
  }
  return undefined
}

function need(script: string | undefined) {
  if (!script) return
  unasked.delete(script)
  fetchedAhead.delete(script)
}

/** `load`, the `import()` of a script needed later: `fetchNextAhead` fetches it before that */
export function onDemand<T>(load: () => Promise<T>): () => Promise<T> {
  const script = scriptOf(load)
  if (script) unasked.set(script, () => fetchAhead(load))
  return () => {
    need(script)
    return load()
  }
}

/**
 * `lazy()` plus `preload()`, to fetch the part before it is shown, and `ahead()`, the same for one
 * that may never be (`fetchNextAhead` does so for all parts). Once loaded it renders without
 * suspending (no skeleton flash, e.g. when switching pages).
 */
export function lazyPart<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>
): Part<T>
// (a page's package: TypeScript takes the whole module for its default export)
export function lazyPart(load: () => Promise<unknown>): Part<ComponentType<any>>
export function lazyPart(load: () => Promise<unknown>) {
  const script = scriptOf(load)
  let loaded: PartModule | undefined
  let loading: Promise<PartModule> | undefined
  const start = () =>
    (loading ??= (load() as Promise<PartModule>).then(
      (mod) => (loaded = mod),
      (error) => {
        loading = undefined // allow a retry, e.g. after a network hiccup
        throw error
      }
    ))
  const preload = () => {
    need(script)
    return start()
  }
  const ahead = () => {
    if (script) {
      unasked.delete(script)
      if (!loading) fetchedAhead.add(script)
    }
    return start()
  }
  if (script) unasked.set(script, ahead)
  const Part = lazy(() => {
    const mod = loaded
    if (!mod) return preload()
    // A thenable that resolves synchronously: React renders the part without suspending.
    return {
      // biome-ignore lint/suspicious/noThenProperty: a sync thenable is the point here (see above)
      then: (resolve: (m: PartModule) => void) => resolve(mod),
    } as unknown as Promise<PartModule>
  })
  return Object.assign(Part, { preload, ahead })
}
