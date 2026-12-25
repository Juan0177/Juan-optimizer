import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { createReactionCore } from './reactionCore'
import { ZERO } from './reactionTables'
import type { SimContext, SimHit } from './types'

const SHATTERING_ICE = ['resonance', 'ShatteringIce']

/** What the enemy's auras are to a character's hits */
interface AuraStates {
  /** Cryo Resonance's state */
  cryo: string
  /** Blizzard Strayer's state, for who may wear it */
  strayer?: string
  /** All those of a hit that lands now */
  states: NonNullable<SimHit['states']>
}

/**
 * The states of the team's resonance and the members' sets that go by the enemy's auras. Every hit
 * asks for them twice, before and after its reaction: each is made once.
 */
export function createAuraStates({
  aura,
}: Pick<ReturnType<typeof createReactionCore>, 'aura'>) {
  const known = new Map<CharacterKey, AuraStates[]>()
  const make = (
    ctx: SimContext,
    owner: CharacterKey,
    on: Record<'frozen' | 'cryo' | 'pyro' | 'electro', boolean>
  ): AuraStates => {
    const cryo = on.cryo ? 'on' : ''
    const strayer = ctx.opens(owner, 'BlizzardStrayer')
      ? on.frozen
        ? 'frozen'
        : on.cryo
          ? 'cryo'
          : ''
      : undefined
    const states: AuraStates['states'] = [
      { owner: 'team', path: SHATTERING_ICE, value: cryo },
    ]
    const add = (set: string, value: string) =>
      states.push({ owner, path: [set, 'state'], value })
    if (strayer !== undefined) add('BlizzardStrayer', strayer)
    // Lavawalker / Thundersoother (gcsim AuraContains): the enemy affected by Pyro (or Burning) /
    // Electro
    if (ctx.opens(owner, 'Lavawalker')) add('Lavawalker', on.pyro ? 'on' : '')
    if (ctx.opens(owner, 'Thundersoother'))
      add('Thundersoother', on.electro ? 'on' : '')
    return { cryo, strayer, states }
  }
  const at = (ctx: SimContext, owner: CharacterKey) => {
    const frozen = aura('frozen') > ZERO
    const cryo = frozen || aura('cryo') > ZERO
    const pyro = aura('pyro') > ZERO || aura('burning') > ZERO
    const electro = aura('electro') > ZERO
    const key = +frozen | (+cryo << 1) | (+pyro << 2) | (+electro << 3)
    let own = known.get(owner)
    if (!own) known.set(owner, (own = []))
    own[key] ??= make(ctx, owner, { frozen, cryo, pyro, electro })
    return own[key]
  }
  return {
    /** Those of a hit's attack as the auras are now */
    ofHit: (ctx: SimContext, hit: SimHit) => at(ctx, hit.characterKey).states,
    /** The team's from now on */
    update: (ctx: SimContext, owner: CharacterKey) => {
      const { cryo, strayer } = at(ctx, owner)
      ctx.state('team', SHATTERING_ICE, cryo)
      if (strayer !== undefined)
        ctx.state(owner, ['BlizzardStrayer', 'state'], strayer)
    },
  }
}
