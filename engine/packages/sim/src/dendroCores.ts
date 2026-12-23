import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { CoreReach } from './coreReach'
import type { Core, ReactionCore } from './reactionCore'
import type { ReactionOptions } from './reactionTables'
import type { SimContext } from './types'

/** Dendro cores from Bloom: their bursts, Hyperbloom, Burgeon, rupture and suppression */
export function createDendroCores(
  core: ReactionCore,
  { bountiful }: { bountiful: NonNullable<ReactionOptions['bountiful']> }
) {
  const { explodeCore, mark, reactionA } = core

  let cores: Core[] = []
  /** The bursts owed by attacks that reach only some of the cores, below half a core */
  let owed = 0
  /**
   * The game scatters the cores around the enemy, so an attack bursts its share of them: of those a
   * narrower one has missed, only the share it reaches beyond that one
   */
  const reaches = (core: Core, { share, side }: CoreReach) => {
    if (share >= 1) return true
    const missed = core.missedBy[side]
    if (share <= missed) return false
    owed += (share - missed) / (1 - missed)
    core.missedBy[side] = share
    if (owed < 0.5) return false
    owed--
    return true
  }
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
      const core: Core = {
        owner,
        born: c.now,
        alive: true,
        missedBy: { player: 0, any: 0 },
      }
      cores.push(core)
      c.at(300, (c2) => explodeCore(c2, core, 1))
    })
  }
  /** `reach`: the cores the attack's area covers */
  const hitCores = (
    ctx: SimContext,
    element: string,
    owner: CharacterKey,
    reach: CoreReach = { share: 1, side: 'any' }
  ) => {
    // (the cores are their own targets: no enemy ICD, the attack's own durability)
    if (element !== 'electro' && element !== 'pyro') return
    for (const core of cores) {
      if (!core.alive || !reaches(core, reach)) continue
      core.alive = false
      // (the reaction happens as the core is hit, its damage only later)
      if (element === 'electro') {
        mark(ctx, owner, 'hyperbloom')
        reactionA(ctx, 60, owner, 'hyperbloom', 'Hyperbloom')
      } else {
        mark(ctx, owner, 'burgeon')
        reactionA(ctx, 1, owner, 'burgeon', 'Burgeon')
      }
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
