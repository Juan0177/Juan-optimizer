import type { ComponentType } from 'react'
import { lazy } from 'react'

type PartModule = { default: ComponentType<any> }
/**
 * `lazy()` plus `preload()`, to fetch the part before it is shown. Once loaded it renders without
 * suspending (no skeleton flash, e.g. when switching pages).
 */
export function lazyPart(load: () => Promise<unknown>) {
  let loaded: PartModule | undefined
  let loading: Promise<PartModule> | undefined
  const preload = () =>
    (loading ??= (load() as Promise<PartModule>).then(
      (mod) => (loaded = mod),
      (error) => {
        loading = undefined // allow a retry, e.g. after a network hiccup
        throw error
      }
    ))
  const Part = lazy(() => {
    const mod = loaded
    if (!mod) return preload()
    // A thenable that resolves synchronously: React renders the part without suspending.
    return {
      // biome-ignore lint/suspicious/noThenProperty: a sync thenable is the point here (see above)
      then: (resolve: (m: PartModule) => void) => resolve(mod),
    } as unknown as Promise<PartModule>
  })
  return Object.assign(Part, { preload })
}
