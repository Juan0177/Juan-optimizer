import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ReactionCore } from './reactionCore'
import type { Attack, ReactionOptions } from './reactionTables'
import { MOONDRIFT_MARK, ZERO } from './reactionTables'
import type { SimContext, SimHit } from './types'

/** Lunar-Crystallize reactions and their Moondrifts (Harmony, forced Harmony) */
export function createMoondriftReactions(
  core: ReactionCore,
  {
    elements,
    members,
  }: {
    elements: ReactionOptions['elements']
    members: ReactionOptions['members']
  }
) {
  const {
    aura,
    lcrContributors,
    lunarCrystallize,
    mark,
    owners,
    reduce,
    transformative,
    weight,
  } = core

  // Lunar-Crystallize (Moondrifts, Moondrift Harmony)
  let lcrCount = 0
  let harmonyReady = -1
  let moondrifts: number[] = []
  const alive = (t: number) => moondrifts.filter((end) => end > t).length
  const harmony = (ctx: SimContext, owner: CharacterKey) => {
    mark(ctx, owner, 'moondriftHarmony')
    const contributors = [...lcrContributors]
    lcrContributors.clear()
    for (const d of [13, 25, 37])
      transformative(
        ctx,
        d,
        owner,
        'lunarcrystallize',
        'geo',
        'Lunar-Crystallize (Moondrift Harmony)',
        { contributors, weight: weight(ctx.now) }
      )
    moondrifts = moondrifts.map((end) => (end > ctx.now ? ctx.now + 540 : end))
  }
  const forcedHarmony = (
    ctx: SimContext,
    owner: CharacterKey,
    emitSync?: (hit: SimHit) => void
  ) => {
    if (!lunarCrystallize) return
    const marker: SimHit = {
      t: ctx.now,
      characterKey: owner,
      path: ['_reaction', 'moondriftHarmony'],
      tag: 'other',
      element: 'geo',
      label: 'moondriftHarmony',
    }
    if (emitSync) emitSync(marker)
    else mark(ctx, owner, 'moondriftHarmony')
    const contributors = elements
      ? members.filter((m) => elements[m] === 'hydro' || elements[m] === 'geo')
      : [...lcrContributors]
    const count = Math.min(3, alive(ctx.now))
    for (const d of [13, 25, 37].slice(0, count))
      transformative(
        ctx,
        d,
        owner,
        'lunarcrystallize',
        'geo',
        'Lunar-Crystallize (Moondrift Harmony)',
        { contributors, weight: weight(ctx.now) }
      )
    moondrifts = moondrifts.map((end) => (end > ctx.now ? ctx.now + 540 : end))
  }
  const tryLunarCrystallize = (ctx: SimContext, a: Attack) => {
    if (aura('hydro') <= ZERO || a.dur < ZERO) return false
    lcrCount = Math.min(6, lcrCount + 1)
    lcrContributors.add(a.hit.characterKey)
    for (const m of owners('hydro')) lcrContributors.add(m)
    mark(ctx, a.hit.characterKey, 'lunarCrystallize')
    const near = alive(a.hit.t)
    if (near < 3) {
      for (let i = near; i < 3; i++) moondrifts.push(a.hit.t + 540)
      ctx.hit(0, {
        characterKey: a.hit.characterKey,
        path: MOONDRIFT_MARK,
        tag: 'other',
        element: 'geo',
        weight: 3 - near,
        label: 'Moondrifts',
      })
    } else if (lcrCount >= 3 && a.hit.t >= harmonyReady) {
      lcrCount -= 3
      harmonyReady = a.hit.t + 37
      harmony(ctx, a.hit.characterKey)
    }
    a.dur = Math.max(0, a.dur - reduce('hydro', a.dur, 0.5))
    a.reacted = true
    return true
  }

  return { alive, forcedHarmony, tryLunarCrystallize }
}
