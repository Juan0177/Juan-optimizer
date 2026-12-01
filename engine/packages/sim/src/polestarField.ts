import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ReactionCore } from './reactionCore'
import type { ReactionOptions } from './reactionTables'
import { polestarBonus } from './reactionTables'
import type { SimContext } from './types'

/** Stellar-Conduct's Polestar Field: its stacks every 4 s and their record */
export function createPolestarField(
  core: ReactionCore,
  { members }: { members: ReactionOptions['members'] }
) {
  const { mark } = core

  // Stellar-Conduct (the Polestar Field)
  let fieldEnd = -1
  let fieldThink = -1
  let polestarRecord = 0
  const polestarThink = (ctx: SimContext, id: number) => {
    if (id !== fieldThink || ctx.now >= fieldEnd) return
    const stacks = Math.min(
      12,
      polestarRecord + members.reduce((n, m) => n + (polestarBonus[m] ?? 0), 0)
    )
    polestarRecord = 0
    ctx.buff('team', ['reaction', 'polestarStacks'], `${stacks}`, 0, 241, {
      hitlag: 'recipient',
    })
    ctx.buff('team', ['reaction', 'oppInsidePole'], 'on', 0, 241, {
      hitlag: 'enemy',
    })
    ctx.at(240, (c) => polestarThink(c, id))
  }
  const stellarConduct = (ctx: SimContext, owner: CharacterKey) => {
    mark(ctx, owner, 'stellarConduct')
    if (ctx.now < fieldEnd) {
      fieldEnd = ctx.now + 360
      return
    }
    fieldEnd = ctx.now + 360
    fieldThink = ctx.now
    polestarThink(ctx, fieldThink)
  }
  const recordPolestar = () => {
    polestarRecord = Math.min(12, polestarRecord + 1)
  }

  const polestarFieldEnd = () => fieldEnd
  return { polestarFieldEnd, recordPolestar, stellarConduct }
}
