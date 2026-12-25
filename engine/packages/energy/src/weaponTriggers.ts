import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import {
  healedBy,
  isFrostbreathReaction,
  isLunarHit,
  isReactionEvent,
  particleDelay,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { getCharStat, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { energyWeaponCooldown, isCalcEnergyWeapon } from './energyWeapons'

/** What a rotation trigger rule sees besides the hit */
interface TriggerContext {
  keys: readonly CharacterKey[]
  /** Each member's Burst casts (frames) */
  bursts: Partial<Record<CharacterKey, number[]>>
  hits: readonly SimHit[]
}

const isWeaponMark = ({ path }: SimHit) =>
  path[0] === '_marker' && path[1] === 'weaponEnergy'

/** An energy weapon the simulation marks when it restores Energy (its module applies its rules) */
const marked = (weapon: WeaponKey) => ({
  match: (h: SimHit) => isWeaponMark(h) && h.path[2] === weapon,
  of: 'marks' as const,
})

/** A damage hit (not a marker or a reaction's own damage) */
const isDamageHit = (h: SimHit) =>
  !h.path[0].startsWith('_') && h.path[0] !== 'reaction'

/** The member's own Stellar Glimmer reactions or DMG */
const ownStellarGlimmer = (h: SimHit, key: CharacterKey) =>
  h.characterKey === key &&
  ((h.path[0] === '_reaction' &&
    (h.path[1] === 'stellarConduct' || h.path[1] === 'stellarSwirl')) ||
    (isDamageHit(h) &&
      (h.tag === 'directStellarConduct' || h.tag === 'directStellarSwirl')))

/**
 * What triggers each energy weapon the calculator takes from a played rotation (as kqmsim), for
 * wielder `key`, one hit of the simulation at a time; at most once per the weapon's cooldown
 * (`ENERGY_WEAPONS`), or per `cooldown` frames when given (0: each one counts)
 */
const ROTATION_TRIGGERS: Partial<
  Record<
    WeaponKey,
    {
      match: (h: SimHit, key: CharacterKey, ctx: TriggerContext) => boolean
      /** Whose hits it goes by, or the member's own marks (`marked`); default: the member's own */
      of?: 'everyone' | 'marks'
      cooldown?: number
    }
  >
> = {
  // its own Cryo- or Hydro-related reactions
  Frostbreath: {
    match: (h, key) => h.characterKey === key && isFrostbreathReaction(h),
  },
  // a heal that reaches the wielder, off the field too (rightfulreward.go)
  RightfulReward: {
    match: (h, key, { keys }) =>
      h.path[0] === '_heal' &&
      healedBy(h, keys, h.onField ?? key).includes(key),
    of: 'everyone',
  },
  // a heal the wielder performs, off the field too (dialogues.go)
  DialoguesOfTheDesertSages: {
    match: (h, key) => h.path[0] === '_heal' && h.characterKey === key,
  },
  // any reaction the wielder triggers, off the field too (songofthevigil.go)
  SongOfTheVigil: {
    match: (h, key) => h.characterKey === key && isReactionEvent(h),
  },
  // its own Electro-Charged, Lunar-Charged, Bloom, Lunar-Bloom, Crystallize or Lunar-Crystallize
  // (flameforgedinsight.go)
  FlameForgedInsight: {
    match: (h, key) =>
      h.characterKey === key &&
      h.path[0] === '_reaction' &&
      [
        'electroCharged',
        'lunarCharged',
        'bloom',
        'lunarBloom',
        'crystallize',
        'lunarCrystallize',
      ].includes(h.path[1] ?? ''),
  },
  // any of the Traveler's hits, off the field too (exaiphanesblade.go)
  ExaiphanesBlade: {
    match: (h, key) =>
      key.startsWith('Traveler') &&
      h.characterKey === key &&
      !h.path[0].startsWith('_'),
  },
  // its own Skill hits (kitain.go, nagamasa.go: a 10 s cooldown)
  KitainCrossSpear: {
    match: (h, key) =>
      h.characterKey === key && h.tag === 'skill' && isDamageHit(h),
  },
  KatsuragikiriNagamasa: {
    match: (h, key) =>
      h.characterKey === key && h.tag === 'skill' && isDamageHit(h),
  },
  // each shield the wielder creates (its kit's shield markers, angelosheptades.go)
  AngelosHeptades: {
    match: (h, key) =>
      h.characterKey === key &&
      h.path[0] === '_marker' &&
      h.path[1] === 'shield',
  },
  // any party member's Plunging hit, the wielder's too, once per 0.7 s (cranesechoingcall.go)
  CranesEchoingCall: {
    match: (h) => h.tag === 'plunge' && isDamageHit(h),
    of: 'everyone',
  },
  // its own Lunar reactions or Lunar DMG (nocturnes.go)
  NocturnesCurtainCall: {
    match: (h, key) => h.characterKey === key && isLunarHit(h),
  },
  // its HP changing while it is on the field (eternalflow.go)
  TomeOfTheEternalFlow: {
    match: (h, key) =>
      h.characterKey === key &&
      h.onField === key &&
      h.path[0] === '_marker' &&
      h.path[1] === 'hpChange',
  },
  // its own Stellar Glimmer reactions or DMG (the game's text)
  Silverdawn: { match: ownStellarGlimmer },
  // its Normal Attack hits within 12 s of its Burst, once per 0.1 s (moonglow.go)
  EverlastingMoonglow: {
    match: (h, key, { bursts }) =>
      h.characterKey === key &&
      h.tag === 'normal' &&
      isDamageHit(h) &&
      (bursts[key] ?? []).some((b) => b <= h.t && h.t < b + 720),
    cooldown: 6,
  },
  // marked by their modules (rotation/weapons), which apply their own rules
  JadefallsSplendor: { ...marked('JadefallsSplendor'), cooldown: 0 },
  BeyondTheChrysalis: marked('BeyondTheChrysalis'),
  TheDockhandsAssistant: {
    ...marked('TheDockhandsAssistant'),
    cooldown: 0,
  },
  PortablePowerSaw: { ...marked('PortablePowerSaw'), cooldown: 0 },
  // its own Stellar Glimmer reactions or DMG with 3 Lake-Hued Laments (Skill hits 0.1 s apart in
  // the last 8 s)
  WhitelakeFrostfeather: {
    match: (h, key, { hits }) => {
      if (!ownStellarGlimmer(h, key)) return false
      let laments = 0
      let last = Number.NEGATIVE_INFINITY
      for (const k of hits)
        if (
          k.characterKey === key &&
          k.tag === 'skill' &&
          isDamageHit(k) &&
          k.t > h.t - 480 &&
          k.t <= h.t &&
          k.t >= last + 6
        ) {
          laments++
          last = k.t
        }
      return laments >= 3
    },
  },
  BloodsoakedRuins: { ...marked('BloodsoakedRuins'), cooldown: 0 },
  LumidouceElegy: { ...marked('LumidouceElegy'), cooldown: 0 },
  AmenomaKageuchi: { ...marked('AmenomaKageuchi'), cooldown: 0 },
  AdeptalMelody: { ...marked('AdeptalMelody'), cooldown: 0 },
}

/**
 * Each member's energy weapon triggers a rotation if it held the weapon, as the played rotation
 * has them (the weapons in `ROTATION_TRIGGERS`), at most once per the weapon's cooldown (which
 * runs from before the counted span: the earlier rotations' triggers)
 */
export function weaponTriggersFromRotation(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits'> &
    Partial<Pick<SimulationResult, 'actions'>>,
  keys: readonly CharacterKey[],
  rotations = 1,
  onTrigger?: (
    frame: number,
    character: CharacterKey,
    weapon: WeaponKey
  ) => void,
  /** A trigger in the counted span its cooldown left out: until when (`ready`, a frame) */
  onSkip?: (
    frame: number,
    character: CharacterKey,
    weapon: WeaponKey,
    ready: number
  ) => void
): Partial<Record<CharacterKey, Partial<Record<WeaponKey, number>>>> {
  const start = sim.start
  const end = sim.start + sim.frames
  const bursts: TriggerContext['bursts'] = {}
  for (const a of sim.actions ?? [])
    if (
      a.frameKey?.startsWith('burst') ||
      a.text === 'Q' ||
      /burst/i.test(a.text)
    )
      (bursts[a.characterKey] ??= []).push(a.start)
  const ctx: TriggerContext = { keys, bursts, hits: sim.hits }
  const out: Partial<Record<CharacterKey, Partial<Record<WeaponKey, number>>>> =
    {}
  const everyone = sim.hits.filter((h) => h.t < end).sort((a, b) => a.t - b.t)
  for (const key of keys) {
    const own = everyone.filter((h) => h.characterKey === key)
    const marks = own.filter(isWeaponMark)
    const triggers: Partial<Record<WeaponKey, number>> = {}
    for (const [weapon, rule] of Object.entries(ROTATION_TRIGGERS) as [
      WeaponKey,
      NonNullable<(typeof ROTATION_TRIGGERS)[WeaponKey]>,
    ][]) {
      const cooldown = rule.cooldown ?? (energyWeaponCooldown(weapon) ?? 0) * 60
      const hits = rule.of ? { everyone, marks }[rule.of] : own
      const matched = hits.filter((h) => rule.match(h, key, ctx))
      const wields =
        getWeaponStat(weapon)?.weaponType === getCharStat(key).weaponType
      let ready = Number.NEGATIVE_INFINITY
      let skipped = Number.NEGATIVE_INFINITY
      let n = 0
      for (const hit of matched) {
        const t = hit.t
        if (t < ready) {
          // (only a trigger the play marks as one: not each hit of a Skill its cooldown covers)
          if (
            onSkip &&
            wields &&
            t >= start &&
            t !== skipped &&
            hit.path[0] === '_marker'
          ) {
            skipped = t
            onSkip(t, key, weapon, ready)
          }
          continue
        }
        ready = t + cooldown
        if (t >= start) {
          n++
          if (onTrigger && wields) onTrigger(t, key, weapon)
        }
      }
      if (n)
        triggers[weapon] = Math.round((n / Math.max(1, rotations)) * 10) / 10
    }
    out[key] = triggers
  }
  return out
}

/**
 * The triggers the prefill puts in a member's energy weapon triggers field: the rotation's for the
 * one energy weapon of its type it would trigger (the Traveler's Exaiphanes Blade), which the
 * calculator then counts for the weapon its build holds; 0 when none or several have triggers
 * (each build then counts its own weapon's, `weaponTriggers`)
 */
export function filledWeaponTriggers(
  key: CharacterKey,
  triggers: Partial<Record<WeaponKey, number>> | undefined
): number {
  const type = getCharStat(key).weaponType
  const counted = (
    Object.entries(triggers ?? {}) as [WeaponKey, number][]
  ).filter(
    ([weapon, n]) =>
      n > 0 &&
      isCalcEnergyWeapon(weapon) &&
      getWeaponStat(weapon)?.weaponType === type
  )
  return counted.length === 1 ? counted[0][1] : 0
}

const FAVONIUS_ASSUMED = { cooldown: 360, crit: 0.5 }

/** A Favonius wielder's CRIT Rate as the ER calculator assumes it: none for Kokomi (-100% CRIT Rate) */
export const favoniusCrit = (key: CharacterKey) =>
  key === 'SangonomiyaKokomi' ? 0 : FAVONIUS_ASSUMED.crit

/** Particles caught by member as each one's share of them, % to a tenth (none caught: undefined) */
export function catchSharesOf(
  caught: ReadonlyMap<CharacterKey, number>
): Partial<Record<CharacterKey, number>> | undefined {
  const total = [...caught.values()].reduce((n, c) => n + c, 0)
  if (!(total > 0)) return undefined
  return Object.fromEntries(
    [...caught]
      .filter(([, c]) => c > 0)
      .map(([k, c]) => [k, Math.round((c / total) * 1000) / 10])
  )
}

/**
 * Each member's expected Favonius triggers a rotation if it held a Favonius weapon (its own CRIT
 * hits in the played rotation, as `FAVONIUS_ASSUMED`), who is on the field when the particles
 * of most of them arrive, and each member's share of them (`catchSharesOf`)
 */
export function favoniusFromRotation(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits'>,
  keys: readonly CharacterKey[],
  rotations = 1,
  onFieldAt: (t: number) => CharacterKey = () => keys[0],
  bounded = false
): Partial<
  Record<
    CharacterKey,
    {
      procs: number
      catchBy: CharacterKey | undefined
      shares: Partial<Record<CharacterKey, number>> | undefined
    }
  >
> {
  const start = sim.start
  const end = sim.start + sim.frames
  const out: Partial<
    Record<
      CharacterKey,
      {
        procs: number
        catchBy: CharacterKey | undefined
        shares: Partial<Record<CharacterKey, number>> | undefined
      }
    >
  > = {}
  for (const key of keys) {
    // (its own hits that can CRIT, while it is on the field: kqmsim favonius.go counts only the
    // active character's; not the simulation's markers, not the reactions that cannot CRIT)
    const hits = sim.hits
      .filter((h) => h.characterKey === key && h.t < end && favoniusHit(h))
      .map((h) => h.t)
      .sort((a, b) => a - b)
    const crit = favoniusCrit(key)
    if (!hits.length || !crit) continue
    let procs = 0
    const caught = new Map<CharacterKey, number>()
    // (the chance it is ready at each hit: a CRIT starts its cooldown, the hits during it are
    // skipped, and the first one after it finds it ready again; summed, the exact expectation)
    const ready = new Float64Array(hits.length + 1)
    ready[0] = 1
    let after = 0
    hits.forEach((t, i) => {
      while (after < hits.length && hits[after] < t + FAVONIUS_ASSUMED.cooldown)
        after++
      const proc = ready[i] * crit
      ready[i + 1] += ready[i] - proc
      ready[after] += proc
      const arrival = t + particleDelay(key)
      if (!proc || (bounded ? arrival < start || arrival >= end : t < start))
        return
      procs += proc
      const who = onFieldAt(arrival)
      caught.set(who, (caught.get(who) ?? 0) + proc)
    })
    const per = Math.max(1, rotations)
    const [catchBy] = [...caught].sort((a, b) => b[1] - a[1])[0] ?? []
    out[key] = {
      procs: Math.round((procs / per) * 10) / 10,
      catchBy,
      shares: catchSharesOf(caught),
    }
  }
  return out
}

// (Lunar and Stellar Swirl damage can CRIT: kqmsim gives the hit its trigger's ActorIndex)
const CRIT_REACTION = /^(lunar|stellarswirl)/

export function favoniusHit(hit: SimHit) {
  return (
    hit.characterKey === hit.onField &&
    !hit.path[0].startsWith('_') &&
    (hit.path[0] !== 'reaction' || CRIT_REACTION.test(hit.path[1] ?? ''))
  )
}
