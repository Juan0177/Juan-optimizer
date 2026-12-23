import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { coreReach } from './coreReach'
import { createDendroCores } from './dendroCores'
import { createMoondriftReactions } from './moondriftReactions'
import { createPolestarField } from './polestarField'
import { createReactionCore } from './reactionCore'
import type { Attack, Mod, ReactionOptions } from './reactionTables'
import { FRZ_DECAY_CAP, FRZ_DELTA, MOD_ELEMENT, ZERO } from './reactionTables'
import type { RotationReactions } from './simulationTypes'
import { createStellarSwirl } from './stellarSwirl'
import type { SimContext, SimHit } from './types'
import { createVerdantDew } from './verdantDew'

/** The auras that decay at their own rate each frame */
const DECAYING_MODS: readonly Mod[] = [
  'electro',
  'pyro',
  'cryo',
  'hydro',
  'burningFuel',
]
/** The auras Burning's fuel speeds up */
const DENDRO_MODS: readonly Mod[] = ['dendro', 'quicken']
/** What Anemo and Geo react with, in this order */
const SWIRLED = ['electro', 'pyro', 'hydro', 'cryo', 'frozen'] as const
const CRYSTALLIZED = ['electro', 'hydro', 'cryo', 'pyro', 'frozen'] as const

export function elementalReactions({
  members,
  elements,
  domainActive = () => false,
  bountiful = () => false,
  trace,
  watch,
  freezeImmune = false,
  innateAura,
}: ReactionOptions): RotationReactions & {
  moondriftsAt: (t: number) => number
  verdantDewAt: (t: number) => number
} {
  const core = createReactionCore({
    domainActive,
    freezeImmune,
    innateAura,
    members,
  })
  const {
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
    dewBoosts,
    stackIcd,
    tryFreeze,
    tryAggravate,
    trySpread,
    blunt,
    attachOrRefill,
    peekAura,
  } = core
  const {
    conductRadianceEnd,
    holdField,
    polestarFieldEnd,
    recordPolestar,
    stellarConduct,
  } = createPolestarField(core, { members })
  const { addMoonridgeDew, consumeDewAt, dewAt, moonridgeDewCount, openDew } =
    createVerdantDew(core)
  const { addCore, hitCores, ruptureCores, suppressCores } = createDendroCores(
    core,
    { bountiful }
  )
  const { stellarSwirl, stellarSwirlEnd } = createStellarSwirl(core)
  const { alive, forcedHarmony, tryLunarCrystallize } =
    createMoondriftReactions(core, { elements, members })

  let frame = 0

  let burningTickSrc = -1
  let ecTickSrc = -1
  const checkEc = () => {
    if (aura('electro') < ZERO || aura('hydro') < ZERO) ecTickSrc = -1
  }
  // (the members' gauges decay: the enemy's own element never does)
  const tick = () => {
    for (const m of DECAYING_MODS)
      if (decay[m] !== 0 && memberAura(m) > ZERO) {
        reduceMod(m, decay[m])
        if (memberAura(m) <= ZERO) decay[m] = 0
      }
    if (burningTickSrc > -1 && aura('burningFuel') < ZERO) {
      burningTickSrc = -1
      removeMod('burning')
      removeMod('dendro')
      removeMod('quicken')
    }
    for (const m of DENDRO_MODS) {
      if (memberAura(m) < ZERO) continue
      let rate = decay[m]
      if (aura('burningFuel') > ZERO) {
        rate = decay.burningFuel
        if (m === 'dendro') rate = Math.max(rate, decay[m] * 2)
      }
      reduceMod(m, rate)
      if (memberAura(m) <= ZERO) decay[m] = 0
    }
    if (aura('frozen') > ZERO) {
      decay.frozen += FRZ_DELTA
      reduceMod('frozen', decay.frozen)
    } else if (decay.frozen > FRZ_DECAY_CAP) {
      decay.frozen = Math.max(FRZ_DECAY_CAP, decay.frozen - FRZ_DELTA * 2)
    }
    checkEc()
  }
  /**
   * Enemy hitlag (gcsim's Enemy.ApplyHitlag): the enemy skips its ticks (aura decay) for these
   * frames, and its hitlag-affected statuses (the Lunar-Charged ICD) last that much longer
   */
  let frozenFrames = 0
  let watched = ''
  const advance = (t: number) => {
    // (catch up at most 2 minutes of frames: the auras are long gone by then)
    if (t - frame > 7200) frame = t - 7200
    for (; frame < t; frame++) {
      if (watch) {
        // (the auras as the frame begins: what the hits before it left)
        const now = auraSnapshot()
        const key = Object.keys(now).join()
        if (key !== watched) {
          watched = key
          watch(frame, now)
        }
      }
      if (frozenFrames > 0) frozenFrames--
      else tick()
    }
  }
  const enemyHitlag = (t: number, frames: number) => {
    advance(t)
    const before = frozenFrames
    frozenFrames = Math.max(frozenFrames, Math.ceil(frames))
    const ext = frozenFrames - before
    if (ext > 0 && lcIcdUntil > t) lcIcdUntil += ext
  }

  // Burning
  let burningOwner: CharacterKey | undefined
  const burningCheck = () => {
    if (aura('burning') < ZERO && aura('burningFuel') > ZERO) {
      burningTickSrc = -1
      removeMod('burningFuel')
    }
  }
  const burningTick = (ctx: SimContext, src: number, counter: number) => {
    // (the auras decayed to now first, as Electro-Charged's tick does: a stale gauge kept burning)
    advance(ctx.now)
    if (burningTickSrc !== src) return
    if (aura('burningFuel') < ZERO || aura('burning') < ZERO) return
    if (counter !== 9 && burningOwner)
      transformative(ctx, 0, burningOwner, 'burning', 'pyro', 'Burning', {
        applies: true,
        durability: 25,
        icd: 'BurningDamage',
        icdGroup: 'Burning',
      })
    ctx.atEnemy(15, (c) => burningTick(c, src, counter + 1))
  }

  // Electro-Charged
  let ecAttack:
    | { owner: CharacterKey; t: number; onField: CharacterKey }
    | undefined
  const ecTick = (ctx: SimContext, src: number) => {
    advance(ctx.now)
    if (ecTickSrc !== src) return
    if (aura('electro') < ZERO || aura('hydro') < ZERO) return
    ecHit(ctx)
    ctx.at(60, (c) => ecTick(c, src))
  }
  const ecHit = (ctx: SimContext, attack = ecAttack) => {
    if (!attack) return
    advance(ctx.now)
    // ReactionB damage is once per 30f per owner (the native counter resets after 29f).
    if (!offGcd(`ec.damage.${attack.owner}`, ctx.now, 29)) return
    transformative(
      ctx,
      0,
      attack.owner,
      'electrocharged',
      'electro',
      'Electro-Charged',
      {
        statSnapshots: (['eleMas', 'electrocharged_dmg_'] as const).map(
          (stat) => ({
            stat,
            path: ['total', stat],
            t: attack.t,
            onField: attack.onField,
          })
        ),
      }
    )
    if (aura('electro') < ZERO || aura('hydro') < ZERO) return
    ctx.at(6, (c) => {
      advance(c.now)
      reduceMod('electro', 10)
      reduceMod('hydro', 10)
      checkEc()
    })
  }

  // Lunar-Charged
  let lcOwner: CharacterKey | undefined
  let lcUntil = -1
  let lcSrc = -1
  let lcIcdUntil = -1
  const lcTick = (ctx: SimContext, src: number) => {
    if (lcSrc !== src || ctx.now >= lcUntil) return
    advance(ctx.now)
    if (
      // (gcsim: a status is still active on its expiry frame)
      ctx.now > lcIcdUntil &&
      aura('electro') > ZERO &&
      aura('hydro') > ZERO &&
      lcOwner
    ) {
      lcIcdUntil = ctx.now + 120
      const contributors = members.filter(
        (m) =>
          (dur.hydro.get(m) ?? 0) > ZERO || (dur.electro.get(m) ?? 0) > ZERO
      )
      transformative(
        ctx,
        0,
        lcOwner,
        'lunarcharged',
        'electro',
        'Lunar-Charged',
        {
          contributors,
          weight: weight(ctx.now),
        }
      )
      ctx.at(0, () => {
        reduceMod('electro', 10)
        reduceMod('hydro', 10)
      })
    }
    ctx.at(6, (c) => lcTick(c, src))
  }

  const tryVaporize = (a: Attack) => {
    if (a.dur < ZERO) return
    let consumed: number
    if (a.element === 'pyro') {
      if (aura('hydro') < ZERO || aura('frozen') > ZERO) return
      consumed = reduce('hydro', a.dur, 0.5)
    } else if (a.element === 'hydro') {
      if (aura('pyro') < ZERO && aura('burning') < ZERO) return
      consumed = reduce('pyro', a.dur, 2)
      burningCheck()
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    a.hit.reaction = 'vaporize'
  }
  const tryMelt = (a: Attack) => {
    if (a.dur < ZERO) return
    let consumed = 0
    if (a.element === 'pyro') {
      if (aura('cryo') < ZERO && aura('frozen') < ZERO) return
      consumed = Math.max(reduce('cryo', a.dur, 2), reduce('frozen', a.dur, 2))
    } else if (a.element === 'cryo') {
      if (aura('pyro') < ZERO && aura('burning') < ZERO) return
      reduce('pyro', a.dur, 0.5)
      burningCheck()
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    a.hit.reaction = 'melt'
  }
  const tryOverload = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO) return
    let consumed: number
    if (a.element === 'electro') {
      if (aura('pyro') < ZERO && aura('burning') < ZERO) return
      consumed = reduce('pyro', a.dur, 1)
      burningCheck()
    } else if (a.element === 'pyro') {
      if (aura('electro') < ZERO) return
      consumed = reduce('electro', a.dur, 1)
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    mark(ctx, a.hit.characterKey, 'overloaded')
    if (offGcd('overload', a.hit.t, 6))
      transformative(
        ctx,
        1,
        a.hit.characterKey,
        'overloaded',
        'pyro',
        'Overloaded'
      )
  }
  const superconductHit = (ctx: SimContext, owner: CharacterKey) => {
    if (stellarConductEnabled) return stellarConduct(ctx, owner)
    mark(ctx, owner, 'superconduct')
    ctx.buff('team', ['reaction', 'superconduct'], 'on', 0, 720)
    if (offGcd('superconduct', ctx.now, 6))
      transformative(ctx, 1, owner, 'superconduct', 'cryo', 'Superconduct')
  }
  const trySuperconduct = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO || aura('frozen') >= ZERO) return
    let consumed: number
    if (a.element === 'electro') {
      if (aura('cryo') < ZERO) return
      consumed = reduce('cryo', a.dur, 1)
    } else if (a.element === 'cryo') {
      if (aura('electro') < ZERO) return
      consumed = reduce('electro', a.dur, 1)
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    superconductHit(ctx, a.hit.characterKey)
  }
  const tryFrozenSuperconduct = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO || aura('frozen') < ZERO || a.element !== 'electro') return
    a.dur -= reduce('cryo', a.dur, 1)
    reduce('frozen', a.dur, 1)
    a.dur = 0
    a.reacted = true
    superconductHit(ctx, a.hit.characterKey)
  }
  const tryElectroCharged = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO || aura('frozen') > ZERO) return
    if (a.element === 'hydro') {
      if (aura('electro') < ZERO) return
      if (!a.reacted) attachNormal('hydro', a.dur, a.hit.characterKey)
    } else if (a.element === 'electro') {
      if (aura('hydro') < ZERO) return
      if (!a.reacted) attachNormal('electro', a.dur, a.hit.characterKey)
    } else return
    a.reacted = true
    if (lunarCharged) {
      mark(ctx, a.hit.characterKey, 'lunarCharged')
      lcOwner = a.hit.characterKey
      if (ctx.now >= lcUntil) {
        lcSrc = ctx.now
        const src = lcSrc
        ctx.at(9, (c) => lcTick(c, src))
      }
      lcUntil = ctx.now + 330
      return
    }
    mark(ctx, a.hit.characterKey, 'electroCharged')
    ecAttack = { owner: a.hit.characterKey, t: ctx.now, onField: ctx.onField }
    if (ecTickSrc === -1) {
      ecTickSrc = ctx.now
      const src = ecTickSrc
      const first = ecAttack
      ctx.at(10, (c) => ecHit(c, first))
      ctx.at(70, (c) => ecTick(c, src))
    }
  }
  const tryQuicken = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO) return
    let consumed = 0
    if (a.element === 'dendro') {
      if (aura('electro') < ZERO) return
      consumed = reduce('electro', a.dur, 1)
    } else if (a.element === 'electro') {
      if (aura('dendro') < ZERO) return
      consumed = reduce('dendro', a.dur, 1)
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    mark(ctx, a.hit.characterKey, 'quicken')
    attachOverlapRefresh(
      'quicken',
      consumed,
      12 * consumed + 360,
      a.hit.characterKey
    )
    // gcsim: Quicken with Hydro on the enemy blooms from the Quicken aura, in a task after this
    // hit (so the hit's own Bloom with the Hydro comes first; tryQuickenBloom)
    if (aura('hydro') >= ZERO) pendingQuickenBloom = a.hit.characterKey
  }
  /** gcsim's tryQuickenBloom, run after the hit that made the Quicken */
  let pendingQuickenBloom: CharacterKey | undefined
  const tryQuickenBloom = (ctx: SimContext) => {
    const owner = pendingQuickenBloom
    pendingQuickenBloom = undefined
    if (!owner || aura('quicken') < ZERO || aura('hydro') < ZERO) return
    const consumed = reduce('hydro', aura('quicken'), 2)
    reduceMod('quicken', consumed)
    bloom(ctx, owner)
  }
  const tryBurning = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO) return
    let dendroDur = aura('dendro')
    if (a.element === 'pyro') {
      if (aura('dendro') < ZERO && aura('quicken') < ZERO) return
    } else if (a.element === 'dendro') {
      if (aura('pyro') < ZERO && aura('burning') < ZERO) return
      dendroDur = Math.max(dendroDur, a.dur * 0.8)
    } else return
    burningOwner = a.hit.characterKey
    if (aura('burningFuel') < ZERO) {
      attachBurningFuel(
        Math.max(dendroDur, aura('quicken')),
        1,
        a.hit.characterKey
      )
      removeMod('burning')
      set('burning', 50, a.hit.characterKey)
      // (the hit isn't used up: its element stays on the enemy as well)
      mark(ctx, a.hit.characterKey, 'burning')
      if (burningTickSrc === -1) {
        burningTickSrc = ctx.now
        const src = burningTickSrc
        ctx.atEnemy(15, (c) => burningTick(c, src, 1))
      }
      return
    }
    if (a.element === 'dendro')
      attachBurningFuel(a.dur, 0.8, a.hit.characterKey)
  }
  const bloom = (ctx: SimContext, owner: CharacterKey) => {
    if (lunarBloom) {
      mark(ctx, owner, 'lunarBloom')
      dewAt(ctx.now)
      const end = ctx.now + 149
      ctx.at(1, () => {
        dewAt(ctx.now + 1)
        openDew(end)
      })
    } else mark(ctx, owner, 'bloom')
    addCore(ctx, owner)
  }
  const tryBloom = (ctx: SimContext, a: Attack) => {
    if (a.dur < ZERO) return
    let consumed: number
    if (a.element === 'hydro') {
      if (
        aura('dendro') <= ZERO &&
        aura('quicken') <= ZERO &&
        aura('burningFuel') <= ZERO
      )
        return
      consumed = Math.max(
        reduce('dendro', a.dur, 0.5),
        reduce('quicken', a.dur, 0.5)
      )
    } else if (a.element === 'dendro') {
      if (aura('hydro') < ZERO) return
      consumed = reduce('hydro', a.dur, 2)
    } else return
    a.dur = Math.max(0, a.dur - consumed)
    a.reacted = true
    bloom(ctx, a.hit.characterKey)
  }
  const trySwirl = (ctx: SimContext, a: Attack, m: Mod) => {
    if (a.dur < ZERO || aura(m) < ZERO) return
    if (stellarSwirlEnabled && (m === 'cryo' || m === 'frozen')) {
      a.reacted = true
      mark(ctx, a.hit.characterKey, 'stellarSwirl', 'cryo', a.hit)
      stellarSwirl(ctx, a)
      a.dur -= reduce(MOD_ELEMENT[m], a.dur, 0.5)
      return
    }
    const element = m === 'frozen' ? 'cryo' : MOD_ELEMENT[m]
    const rd = reduce(MOD_ELEMENT[m], a.dur, 0.5)
    a.dur -= rd
    a.reacted = true
    if (m === 'pyro') burningCheck()
    mark(
      ctx,
      a.hit.characterKey,
      `${element}Swirl`,
      element as SimHit['element'],
      a.hit
    )
    if (offGcd(`swirl${element}`, a.hit.t, 6)) {
      const owner = a.hit.characterKey
      transformative(
        ctx,
        1,
        owner,
        `${element}Swirl`,
        element as SimHit['element'],
        `Swirl (${element[0].toUpperCase()}${element.slice(1)})`
      )
      // the spread element hits the area 4 frames later: Dendro Cores too
      ctx.at(5, (c) => hitCores(c, element, owner))
    }
    if (m === 'electro' && a.dur > ZERO && aura('hydro') > ZERO) {
      trySwirl(ctx, a, 'hydro')
      // Native cleans up immediately after double Swirl. The target can still be in hitlag;
      // waiting for its next decay tick lets a later Electro refill revive the old EC chain.
      checkEc()
    }
  }
  const tryCrystallize = (ctx: SimContext, a: Attack, m: Mod) => {
    if (m === 'hydro' && lunarCrystallize) return tryLunarCrystallize(ctx, a)
    if (aura(m) <= ZERO || a.dur < ZERO) return false
    if (!offGcd('crystallize', a.hit.t, 60)) return false
    a.dur = Math.max(0, a.dur - reduce(MOD_ELEMENT[m], a.dur, 0.5))
    a.reacted = true
    if (m === 'pyro') burningCheck()
    mark(
      ctx,
      a.hit.characterKey,
      'crystallize',
      (m === 'frozen' ? 'cryo' : MOD_ELEMENT[m]) as SimHit['element']
    )
    if (m === 'electro' && aura('hydro') > ZERO) checkEc()
    return true
  }

  /** gcsim's Shatter: a Frozen enemy hit by a blunt attack or Geo */
  let shatterGcd = -1
  const shatterCheck = (ctx: SimContext, hit: SimHit) => {
    if (aura('frozen') < ZERO || !blunt(hit)) return
    // Native PoiseDMGCheck runs before ShatterCheck and may already remove Frozen.
    reduceMod(
      'frozen',
      0.15 * (hit.poiseDamage ?? (hit.tag === 'plunge' ? 150 : 0))
    )
    if (aura('frozen') < ZERO) return
    reduceMod('frozen', 200)
    mark(ctx, hit.characterKey, 'shattered')
    if (hit.t >= shatterGcd) {
      shatterGcd = hit.t + 12
      transformative(
        ctx,
        0,
        hit.characterKey,
        'shattered',
        'physical',
        'Shattered'
      )
    }
  }

  const react = (ctx: SimContext, a: Attack) => {
    switch (a.element) {
      case 'electro':
        tryAggravate(a)
        tryOverload(ctx, a)
        tryElectroCharged(ctx, a)
        tryFrozenSuperconduct(ctx, a)
        trySuperconduct(ctx, a)
        tryQuicken(ctx, a)
        break
      case 'pyro':
        tryOverload(ctx, a)
        tryVaporize(a)
        tryMelt(a)
        tryBurning(ctx, a)
        break
      case 'cryo':
        trySuperconduct(ctx, a)
        tryMelt(a)
        tryFreeze(ctx, a)
        break
      case 'hydro':
        tryVaporize(a)
        tryFreeze(ctx, a)
        tryBloom(ctx, a)
        tryElectroCharged(ctx, a)
        break
      case 'anemo':
        for (const m of SWIRLED) trySwirl(ctx, a, m)
        break
      case 'geo':
        for (const m of CRYSTALLIZED) tryCrystallize(ctx, a, m)
        break
      case 'dendro':
        trySpread(a)
        tryQuicken(ctx, a)
        tryBurning(ctx, a)
        tryBloom(ctx, a)
        break
    }
  }

  return {
    absorbAt(t, priority = ['pyro', 'hydro', 'electro', 'cryo']) {
      advance(t)
      return priority.find(
        (element) =>
          (['pyro', 'hydro', 'electro', 'cryo'].includes(element) &&
            aura(element as Mod) > ZERO) ||
          (element === 'cryo' && aura('frozen') > ZERO)
      )
    },
    hasAuraAt: (t, el) =>
      peekAura(el, t - frame, frozenFrames, burningTickSrc > -1),
    radianceAt: (t) =>
      t < conductRadianceEnd()
        ? 'conduct'
        : t < stellarSwirlEnd()
          ? 'swirl'
          : undefined,
    stellarSwirlAt: (t) => t < stellarSwirlEnd(),
    holdPolestarField: holdField,
    moondriftsAt: alive,
    burningAt(t) {
      advance(t)
      return aura('burning') > ZERO
    },
    frozenAt(t) {
      advance(t)
      return aura('frozen') > ZERO
    },
    verdantDewAt: dewAt,
    dewAt: (t: number) => dewAt(t) + moonridgeDewCount(),
    addMoonridgeDew,
    boostDew: (from: number, until: number, rate: number) => {
      dewBoosts.push([from, until, rate])
    },
    endDewBoost: (now: number) => {
      for (const b of dewBoosts) if (b[1] > now) b[1] = Math.max(b[0], now)
    },
    // gcsim's ruptureDendroCores: a core's duration drops to 1, so it blooms on the next frame
    ruptureCores,
    suppressCores,
    bloom,
    triggerForcedHarmony: forcedHarmony,
    consumeDewAt,
    onHit(ctx, hit) {
      // (reaction markers are not attacks; kit markers that apply an element are, e.g. Xingqiu's
      // orbital)
      if (hit.path[0] === '_reaction') return
      // a hit's hitlag also freezes the enemy (the kits mark it with ['_marker', 'hitlag'])
      if (hit.path[0] === '_marker' && hit.path[1] === 'hitlag') {
        enemyHitlag(hit.t, hit.enemyAnimationPause ?? hit.animationPause ?? 0)
        return
      }
      advance(hit.t)
      // These are enemy-aura conditions at damage time, not assumptions from team elements. gcsim
      // evaluates attack modifiers (Cryo resonance's CRIT Rate, Blizzard Strayer) before the hit
      // reacts (enemy.attack runs after ApplyAttackMods), so the hit itself sees the aura it lands
      // on: a hit that Swirls or melts the Cryo away still counts it, one that freezes the enemy
      // does not count it Frozen yet. Later hits see the aura after the reaction.
      const auraValues = () => {
        const frozen = aura('frozen') > ZERO
        const cryo = aura('cryo') > ZERO || frozen
        const sets = ctx.sets(hit.characterKey)
        const strayer = (sets['BlizzardStrayer'] ?? 0) >= 4
        return {
          cryo: cryo ? 'on' : '',
          strayer: frozen ? 'frozen' : cryo ? 'cryo' : '',
          hasStrayer: strayer,
          // Lavawalker / Thundersoother (gcsim AuraContains): the enemy affected by Pyro (or
          // Burning) / Electro
          lavawalker:
            (sets['Lavawalker'] ?? 0) >= 4
              ? aura('pyro') > ZERO || aura('burning') > ZERO
                ? 'on'
                : ''
              : undefined,
          thundersoother:
            (sets['Thundersoother'] ?? 0) >= 4
              ? aura('electro') > ZERO
                ? 'on'
                : ''
              : undefined,
        }
      }
      // the team's state from now on (after this hit's reaction)
      const auraStates = () => {
        const v = auraValues()
        ctx.state('team', ['resonance', 'ShatteringIce'], v.cryo)
        if (v.hasStrayer)
          ctx.state(hit.characterKey, ['BlizzardStrayer', 'state'], v.strayer)
      }
      // this hit's own attack modifiers: the aura before its reaction
      {
        const v = auraValues()
        const states: NonNullable<SimHit['states']> = [
          {
            owner: 'team',
            path: ['resonance', 'ShatteringIce'],
            value: v.cryo,
          },
        ]
        if (v.hasStrayer)
          states.push({
            owner: hit.characterKey,
            path: ['BlizzardStrayer', 'state'],
            value: v.strayer,
          })
        if (v.lavawalker !== undefined)
          states.push({
            owner: hit.characterKey,
            path: ['Lavawalker', 'state'],
            value: v.lavawalker,
          })
        if (v.thundersoother !== undefined)
          states.push({
            owner: hit.characterKey,
            path: ['Thundersoother', 'state'],
            value: v.thundersoother,
          })
        // These attack modifiers belong to this damage event, not the last aura state later
        // in the frame (ordinary attachments are deferred until damage callbacks).
        hit.states = [
          ...(hit.states ?? []).filter(
            (s) =>
              !states.some(
                (a) =>
                  a.owner === s.owner && a.path.join('.') === s.path.join('.')
              )
          ),
          ...states,
        ]
      }
      if (lunarCrystallize && hit.triggersHarmony)
        forcedHarmony(ctx, hit.characterKey)
      shatterCheck(ctx, hit)
      if (!hit.applies) return auraStates()
      // Physical hits with durability count in their ICD tag too (gcsim), but don't react
      if (hit.element === 'physical') {
        if ((hit.durability ?? 25) > 0) passesIcd(hit)
        return auraStates()
      }
      const a: Attack = {
        hit,
        element: hit.element,
        dur: hit.durability ?? 25,
        reacted: false,
      }
      if (a.dur <= 0) return auraStates()
      hitCores(ctx, a.element, hit.characterKey, coreReach(hit))
      if (!passesIcd(hit)) return auraStates()
      // the Polestar Field's stacks: Cryo/Electro applications (0.1 s ICD per member)
      if (
        hit.t < polestarFieldEnd() &&
        (a.element === 'cryo' || a.element === 'electro') &&
        ctx.characterFrame(hit.characterKey) >=
          (stackIcd.get(hit.characterKey) ?? -1)
      ) {
        stackIcd.set(hit.characterKey, ctx.characterFrame(hit.characterKey) + 6)
        recordPolestar()
      }
      const existing = trace ? auraSnapshot() : {}
      react(ctx, a)
      // (amplifying and additive reactions flag the hit itself; kits still see them as marks)
      if (hit.reaction) mark(ctx, hit.characterKey, hit.reaction)
      auraStates()
      const application = (before: Record<string, number>) => {
        attachOrRefill(a)
        // (gcsim logs the application before its delay-0 quicken-bloom task runs)
        const after = trace ? auraSnapshot() : {}
        tryQuickenBloom(ctx)
        trace?.({
          t: hit.t,
          characterKey: hit.characterKey,
          label: hit.label,
          element: hit.element,
          durability: hit.durability ?? 25,
          reacted: a.reacted,
          existing: before,
          after,
        })
      }
      if (a.reacted) application(existing)
      else {
        // Enemy.applyDamage attaches unreacted elements in a delay-0 damage callback.
        // Other hits already queued at this frame must react before this attachment.
        ctx.at(0, () => application(trace ? auraSnapshot() : {}))
      }
    },
  }
}
