import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { Core, ReactionCore } from './reactionCore'
import type { Attack, ReactionOptions } from './reactionTables'
import type { SimContext } from './types'

/** Dendro cores from Bloom: their bursts, Hyperbloom, Burgeon, rupture and suppression */
export function createDendroCores(
  core: ReactionCore,
  { bountiful }: { bountiful: NonNullable<ReactionOptions['bountiful']> }
) {
  const { explodeCore, reactionA } = core

  let cores: Core[] = []
  let coresSuppressedUntil = -1
  const addCore = (ctx: SimContext, owner: CharacterKey) => {
    if (ctx.now < coresSuppressedUntil) return
    ctx.at(30, (c) => {
      if (c.now < coresSuppressedUntil) return
      if (bountiful(owner, c.now)) {
        // Nilou: a Bountiful Core bursts 0.4 s later and cannot Hyperbloom or Burgeon
        reactionA(c, 25, owner, 'bloom', 'Bloom (Bountiful Core)')
        return
      }
      cores = cores.filter((x) => x.alive)
      if (cores.length >= 5) explodeCore(c, cores[0], 1)
      const core: Core = { owner, born: c.now, alive: true }
      cores.push(core)
      c.at(300, (c2) => explodeCore(c2, core, 1))
    })
  }
  const hitCores = (ctx: SimContext, a: Attack) => {
    // (the cores are their own targets: no enemy ICD, the attack's own durability)
    if (a.element !== 'electro' && a.element !== 'pyro') return
    for (const core of cores) {
      if (!core.alive) continue
      core.alive = false
      if (a.element === 'electro')
        reactionA(ctx, 60, a.hit.characterKey, 'hyperbloom', 'Hyperbloom')
      else reactionA(ctx, 1, a.hit.characterKey, 'burgeon', 'Burgeon')
    }
    cores = cores.filter((x) => x.alive)
  }
  const ruptureCores = (ctx: SimContext) => {
    for (const core of cores) explodeCore(ctx, core, 1)
    cores = cores.filter((x) => x.alive)
  }
  const suppressCores = (now: number, duration: number) => {
    coresSuppressedUntil = Math.max(coresSuppressedUntil, now + duration)
    let converted = 0
    for (const core of cores)
      if (core.alive) {
        core.alive = false
        converted++
      }
    cores = []
    return converted
  }

  return { addCore, hitCores, ruptureCores, suppressCores }
}
