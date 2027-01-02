import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { CoreReach } from './coreReach'
import { icdTracker } from './reactionIcd'
import type { Attack, Mod, ReactionOptions } from './reactionTables'
import {
  FRZ_DECAY_CAP,
  FRZ_DELTA,
  INNATE_DURABILITY,
  MOD_ELEMENT,
  MODS,
  reactionEnablers,
  reactionMark,
  vortexInitStacks,
  ZERO,
} from './reactionTables'
import { LUNAR_DOMAIN_HITS } from './seenHits'
import type { SimContext, SimHit } from './types'

// Dendro cores (Bloom, Hyperbloom, Burgeon) and Bountiful Cores
export interface Core {
  owner: CharacterKey
  born: number
  alive: boolean
  /** The largest `coreReach` of the attacks that have missed it, by their side */
  missedBy: Record<CoreReach['side'], number>
}

export function createReactionCore({
  domainActive,
  freezeImmune,
  innateAura,
  members,
}: {
  domainActive: NonNullable<ReactionOptions['domainActive']>
  freezeImmune: NonNullable<ReactionOptions['freezeImmune']>
  innateAura: ReactionOptions['innateAura']
  members: ReactionOptions['members']
}) {
  const has = (list: CharacterKey[]) => members.some((m) => list.includes(m))
  const lunarCharged = has(reactionEnablers.lunarCharged)
  const lunarBloom = has(reactionEnablers.lunarBloom)
  const lunarCrystallize = has(reactionEnablers.lunarCrystallize)
  const stellarConductEnabled = has(reactionEnablers.stellarConduct)
  const stellarSwirlEnabled = has(reactionEnablers.stellarSwirl)
  const passesIcd = icdTracker()
  const weight = (t: number) => (domainActive(t) ? LUNAR_DOMAIN_HITS : 1)

  const dur = Object.fromEntries(
    MODS.map((m) => [m, new Map<CharacterKey, number>()])
  ) as Record<Mod, Map<CharacterKey, number>>
  const decay = Object.fromEntries(MODS.map((m) => [m, 0])) as Record<
    Mod,
    number
  >
  decay.frozen = FRZ_DECAY_CAP
  /** The highest of the members' gauges of each, kept as they change: read every frame */
  const highest = Object.fromEntries(MODS.map((m) => [m, 0])) as Record<
    Mod,
    number
  >
  const highestOf = (m: Mod) => {
    let most = 0
    for (const v of dur[m].values()) {
      if (v > most) most = v
      else if (Number.isNaN(v)) return Number.NaN
    }
    return most
  }
  const memberAura = (m: Mod) => highest[m]
  /**
   * An aura on the enemy: the members' gauges of it, or its own element whatever they are (theirs
   * still attach and decay as gcsim's do, for who contributes to a reaction)
   */
  const aura = (m: Mod) =>
    m === innateAura
      ? Math.max(INNATE_DURABILITY, memberAura(m))
      : memberAura(m)
  const auraSnapshot = () =>
    Object.fromEntries(
      MODS.filter((m) => aura(m) > ZERO).map((m) => [m, aura(m)])
    )
  const set = (m: Mod, d: number, src: CharacterKey) => {
    dur[m].set(src, d)
    highest[m] = highestOf(m)
  }
  const add = (m: Mod, d: number, src: CharacterKey) =>
    set(m, (dur[m].get(src) ?? 0) + d, src)
  const reduceMod = (m: Mod, amt: number) => {
    if (highest[m] === 0) return
    for (const [k, v] of dur[m]) if (v) dur[m].set(k, v - Math.min(amt, v))
    highest[m] = highestOf(m)
  }
  const removeMod = (m: Mod) => {
    dur[m].clear()
    highest[m] = 0
    decay[m] = 0
  }
  /** Reduce the auras of an element by `d·factor` at most; what it used, in the attack's units */
  const reduce = (element: string, d: number, factor: number) => {
    const max = d * factor
    let reduced = 0
    for (const m of MODS) {
      if (MOD_ELEMENT[m] !== element || aura(m) < ZERO) continue
      const red = Math.min(max, aura(m))
      reduceMod(m, red)
      reduced = Math.max(reduced, red)
    }
    return reduced / factor
  }
  const attachOverlap = (
    m: Mod,
    amt: number,
    length: number,
    src: CharacterKey
  ) => {
    if (memberAura(m) > ZERO) {
      const a = Math.max(amt - (dur[m].get(src) ?? 0), 0)
      if (a > 0) add(m, a, src)
    } else {
      set(m, amt, src)
      if (length > ZERO) decay[m] = amt / length
    }
  }
  const attachOverlapRefresh = (
    m: Mod,
    amt: number,
    length: number,
    src: CharacterKey
  ) => {
    if (amt < memberAura(m)) return
    set(m, amt, src)
    if (amt < memberAura(m)) return
    decay[m] = amt / length
  }
  const attachNormal = (m: Mod, d: number, src: CharacterKey) => {
    const amt = 0.8 * d
    if (m === 'pyro') attachOverlapRefresh(m, amt, 6 * d + 420, src)
    else attachOverlap(m, amt, 6 * d + 420, src)
  }
  const attachBurningFuel = (d: number, mult: number, src: CharacterKey) => {
    removeMod('burningFuel')
    set('burningFuel', mult * d, src)
    decay.burningFuel = Math.max((mult * d) / (6 * d + 420), 10 / 60)
  }

  const transformative = (
    ctx: SimContext,
    delay: number,
    owner: CharacterKey,
    node: string,
    element: SimHit['element'],
    label: string,
    extra: Partial<SimHit> = {}
  ) =>
    ctx.hit(delay, {
      characterKey: owner,
      path: ['reaction', node],
      tag: 'other',
      element,
      label,
      ...extra,
    })
  const mark = (
    ctx: SimContext,
    owner: CharacterKey,
    reaction: string,
    /** The aura element it consumed, where it matters (crystallize) */
    element: SimHit['element'] = 'physical',
    source?: SimHit,
    extra?: Pick<SimHit, 'noFrozen' | 'spread'>
  ) =>
    ctx.hit(0, {
      characterKey: owner,
      path: reactionMark(reaction),
      ...(source
        ? { reactionSource: { path: source.path, label: source.label } }
        : {}),
      tag: 'other',
      element,
      label: reaction,
      ...extra,
    })
  const gcd: Record<string, number> = {}
  const offGcd = (key: string, t: number, length: number) => {
    if (gcd[key] !== undefined && t < gcd[key]) return false
    gcd[key] = t + length
    return true
  }
  const owners = (m: Mod) =>
    [...dur[m]].filter(([, v]) => v > ZERO).map(([k]) => k)
  /**
   * Bloom, Hyperbloom and Burgeon damage (gcsim's ICDGroupReactionA, per attacker and reaction on
   * the enemy): of the hits landing within 0.5 s of the window's first, only 2 deal damage. The
   * reactions themselves all happen (one Electro hit on four cores: four Hyperblooms, two hits).
   */
  const reactionAIcd = new Map<string, { start: number; count: number }>()
  const reactionA = (
    ctx: SimContext,
    delay: number,
    owner: CharacterKey,
    node: 'bloom' | 'hyperbloom' | 'burgeon',
    label: string
  ) =>
    ctx.at(delay, (c) => {
      const key = `${owner}.${node}`
      const window = reactionAIcd.get(key)
      if (!window || c.now >= window.start + 30)
        reactionAIcd.set(key, { start: c.now, count: 1 })
      else if (++window.count > 2) return
      transformative(c, 0, owner, node, 'dendro', label)
    })
  const explodeCore = (ctx: SimContext, core: Core, delay: number) => {
    if (!core.alive) return
    core.alive = false
    reactionA(ctx, delay, core.owner, 'bloom', 'Bloom')
  }
  /** Faster Verdant Dew gain (Nefer's C4: 25% faster), as [from, until, rate] windows */
  const dewBoosts: [number, number, number][] = []
  const dewRate = (f: number) =>
    dewBoosts.reduce(
      (r, [from, until, rate]) => (f >= from && f < until ? r * rate : r),
      1
    )
  const lcrContributors = new Set<CharacterKey>()
  const stackIcd = new Map<CharacterKey, number>()
  const vortexInit = Math.max(
    0,
    ...members.map((m) => vortexInitStacks[m] ?? 0)
  )
  const sswContributors = new Set<CharacterKey>()
  const tryFreeze = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO) return
    let consumed: number
    if (a.element === 'hydro') {
      if (!owners('cryo').length && innateAura !== 'cryo') return
      consumed = Math.min(aura('cryo'), a.dur)
      // Freeze records its trigger. Only Cryo triggers can later contribute via Frozen.
      if (!freezeImmune)
        attachOverlap('frozen', 2 * consumed, 0, a.hit.characterKey)
      reduceMod('cryo', consumed)
    } else if (a.element === 'cryo') {
      if (aura('hydro') < ZERO) return
      consumed = Math.min(aura('hydro'), a.dur)
      if (!freezeImmune)
        attachOverlap('frozen', 2 * consumed, 0, a.hit.characterKey)
      reduceMod('hydro', consumed)
    } else return
    a.reacted = true
    a.dur = Math.max(0, a.dur - consumed)
    // (gcsim's OnFrozen is emitted either way: what reacts to Freezing still does)
    mark(
      ctx,
      a.hit.characterKey,
      'frozen',
      undefined,
      undefined,
      freezeImmune ? { noFrozen: true } : undefined
    )
  }
  const tryAggravate = (a: Attack) => {
    if (a.dur < ZERO || aura('quicken') < ZERO) return
    a.hit.reaction = 'aggravate'
  }
  const trySpread = (a: Attack) => {
    if (a.dur < ZERO || aura('quicken') < ZERO) return
    a.hit.reaction = 'spread'
  }
  const blunt = (hit: SimHit) =>
    hit.blunt ||
    hit.element === 'geo' ||
    (hit.tag === 'plunge' && hit.durability !== 0) ||
    ((hit.tag === 'normal' || hit.tag === 'charged') &&
      getCharStat(hit.characterKey).weaponType === 'claymore')
  const attachOrRefill = (a: Attack) => {
    if (a.dur < ZERO || a.reacted) return
    const m = (
      {
        pyro: 'pyro',
        electro: 'electro',
        hydro: 'hydro',
        cryo: 'cryo',
        dendro: 'dendro',
      } as Record<string, Mod>
    )[a.element]
    if (m) attachNormal(m, a.dur, a.hit.characterKey)
  }
  /** The frames a freeze lasts from here by its own decay, 0 without one */
  const freezeLeft = (): number => {
    let left = memberAura('frozen')
    let rate = decay.frozen
    let frames = 0
    while (left > ZERO) {
      rate += FRZ_DELTA
      left -= rate
      frames++
    }
    return frames
  }
  /** Read-only check whether an enemy aura is present `dt` frames ahead, without mutating gauges */
  const peekAura = (
    element: string,
    dt: number,
    hitlag: number,
    burningActive: boolean
  ): boolean => {
    if (element === innateAura) return true
    const steps = Math.max(0, Math.min(7200, dt - hitlag))
    const left = (m: Mod): boolean => {
      if (m === 'frozen') return freezeLeft() > steps
      if (m === 'burning')
        return (
          aura('burning') > ZERO &&
          (!burningActive ||
            memberAura('burningFuel') - decay.burningFuel * steps > ZERO)
        )
      if (m === 'dendro' || m === 'quicken') {
        const a = memberAura(m)
        if (a <= ZERO) return false
        const fuel = memberAura('burningFuel')
        if (fuel > ZERO) {
          if (burningActive && fuel - decay.burningFuel * steps <= ZERO)
            return false
          const rate =
            m === 'dendro'
              ? Math.max(decay.burningFuel, decay[m] * 2)
              : decay.burningFuel
          return a - rate * steps > ZERO
        }
        return a - decay[m] * steps > ZERO
      }
      const a = memberAura(m)
      return a > ZERO && a - decay[m] * steps > ZERO
    }
    switch (element) {
      case 'pyro':
        return left('pyro') || left('burning')
      case 'dendro':
        return left('dendro') || left('burningFuel')
      case 'hydro':
      case 'electro':
      case 'cryo':
      case 'quicken':
      case 'frozen':
      case 'burning':
        return left(element)
      default:
        return false
    }
  }

  return {
    lunarCharged,
    lunarBloom,
    lunarCrystallize,
    stellarConductEnabled,
    stellarSwirlEnabled,
    passesIcd,
    weight,
    dur,
    decay,
    aura,
    memberAura,
    auraSnapshot,
    set,
    reduceMod,
    removeMod,
    reduce,
    attachOverlapRefresh,
    attachNormal,
    attachBurningFuel,
    transformative,
    mark,
    offGcd,
    owners,
    reactionA,
    explodeCore,
    dewBoosts,
    dewRate,
    lcrContributors,
    stackIcd,
    vortexInit,
    sswContributors,
    tryFreeze,
    tryAggravate,
    trySpread,
    blunt,
    attachOrRefill,
    freezeLeft,
    peekAura,
  }
}

export type ReactionCore = ReturnType<typeof createReactionCore>
