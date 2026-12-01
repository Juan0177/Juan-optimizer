import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { ReactionCore } from './reactionCore'
import type { Attack } from './reactionTables'
import type { SimContext } from './types'

/** Stellar Swirl and its vortexes */
export function createStellarSwirl(core: ReactionCore) {
  const { owners, sswContributors, transformative, vortexInit } = core

  // Stellar Swirl (and its vortex)
  let sswStacks = 0
  let sswEnd = -1
  let sswOwner: CharacterKey | undefined
  let vortexId = 0
  let vortexAlive = false
  let vortexUpgradeReady = -1
  const detonate = (ctx: SimContext, id: number) => {
    if (id !== vortexId || !vortexAlive || !sswOwner) return
    vortexAlive = false
    const stacks = Math.min(sswStacks, 6)
    const contributors = [...sswContributors]
    sswContributors.clear()
    sswStacks = 0
    transformative(
      ctx,
      0,
      sswOwner,
      stacks >= 3 ? 'stellarswirl_vortex2' : 'stellarswirl_vortex1',
      'cryo',
      `Stellar Swirl Detonation (${stacks} stacks)`,
      { contributors, applies: true, durability: 25, icd: 'none' }
    )
  }
  const stellarSwirl = (ctx: SimContext, a: Attack) => {
    // Vodyanitsa's A1: +4 s for a Stellar Swirl during her Song of Ages Past (dump)
    sswEnd =
      ctx.now +
      480 +
      (ctx.hasBuff('Vodyanitsa', ['Vodyanitsa', 'skillSong']) ? 240 : 0)
    const owner = a.hit.characterKey
    const contributors = [
      ...new Set([
        owner,
        ...owners('cryo'),
        ...owners('frozen').filter((k) => getCharEle(k) === 'cryo'),
      ]),
    ]
    transformative(ctx, 3, owner, 'stellarswirl', 'anemo', 'Stellar Swirl', {
      contributors,
    })
    for (const k of contributors) sswContributors.add(k)
    sswOwner = owner
    sswStacks = Math.min(6, sswStacks + 1)
    if (!vortexAlive) {
      vortexAlive = true
      const id = ++vortexId
      if (vortexInit > sswStacks && ctx.now >= vortexUpgradeReady) {
        sswStacks = vortexInit
        vortexUpgradeReady = ctx.now + 60
      }
      ctx.at(181, (c) => detonate(c, id))
    }
    if (sswStacks >= 6) detonate(ctx, vortexId)
  }

  const stellarSwirlEnd = () => sswEnd
  return { stellarSwirl, stellarSwirlEnd }
}
