import type { ComponentType, LazyExoticComponent } from 'react'
import { lazy } from 'react'

type PartModule = { default: ComponentType<any> }
type Part<T extends ComponentType<any>> = LazyExoticComponent<T> & {
  preload: () => Promise<unknown>
  ahead: () => Promise<unknown>
}

/** The scripts that are fetched before anything on the page needs them */
const fetchedAhead = new Set<string>()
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
 * `lazy()` plus `preload()`, to fetch the part before it is shown, and `ahead()`, the same for one
 * that may never be. Once loaded it renders without suspending (no skeleton flash, e.g. when
 * switching pages).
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
    if (script) fetchedAhead.delete(script)
    return start()
  }
  const ahead = () => {
    if (script && !loading) fetchedAhead.add(script)
    return start()
  }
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
