import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import {
  healedBy,
  isFrostbreathReaction,
  isLunarHit,
  isReactionEvent,
  particleDelay,
} from '@genshin-optimizer/engine/sim'
import type {
  CharacterKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { getCharStat, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { energyWeaponCooldown, isCalcEnergyWeapon } from './energyWeapons'

/** What a rotation trigger rule sees besides the hit */
interface TriggerContext {
  keys: readonly CharacterKey[]
  /** Each member's Burst casts (frames) */
  bursts: Partial<Record<CharacterKey, number[]>>
  /** When the member's own Skill hits land, in order */
  skillHits: readonly number[]
}

interface TriggerRule {
  match: (h: SimHit, key: CharacterKey, ctx: TriggerContext) => boolean
  /**
   * Whose hits it goes by, or which of the member's own: a mark's (`path[0]`), its weapon's
   * (`marked`), or its damage hits; default: all of the member's own
   */
  of?: 'everyone' | 'marks' | 'damage' | '_reaction' | '_heal' | '_marker'
  cooldown?: number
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

/** A shield that a wielder from Liyue creates (its kit's shield markers) */
const liyueShield: TriggerRule = {
  match: (h, key) =>
    h.path[1] === 'shield' && getCharStat(key).region === 'liyue',
  of: '_marker',
}

/** Stellar Glimmer reactions or DMG */
const isStellarGlimmer = (h: SimHit) =>
  (h.path[0] === '_reaction' &&
    (h.path[1] === 'stellarConduct' || h.path[1] === 'stellarSwirl')) ||
  (isDamageHit(h) &&
    (h.tag === 'directStellarConduct' || h.tag === 'directStellarSwirl'))

/**
 * What triggers each energy weapon the calculator takes from a played rotation (as kqmsim), for
 * wielder `key`, one hit of the simulation at a time; at most once per the weapon's cooldown
 * (`ENERGY_WEAPONS`), or per `cooldown` frames when given (0: each one counts)
 */
const ROTATION_TRIGGERS: Partial<Record<WeaponKey, TriggerRule>> = {
  // its own Cryo- or Hydro-related reactions
  Frostbreath: { match: isFrostbreathReaction, of: '_reaction' },
  // a heal that reaches the wielder, off the field too (rightfulreward.go)
  RightfulReward: {
    match: (h, key, { keys }) =>
      h.path[0] === '_heal' &&
      healedBy(h, keys, h.onField ?? key).includes(key),
    of: 'everyone',
  },
  // a heal the wielder performs, off the field too (dialogues.go)
  DialoguesOfTheDesertSages: { match: () => true, of: '_heal' },
  // any reaction the wielder triggers, off the field too (songofthevigil.go)
  SongOfTheVigil: { match: isReactionEvent, of: '_reaction' },
  // its own Electro-Charged, Lunar-Charged, Bloom, Lunar-Bloom, Crystallize or Lunar-Crystallize
  // (flameforgedinsight.go)
  FlameForgedInsight: {
    match: (h) =>
      [
        'electroCharged',
        'lunarCharged',
        'bloom',
        'lunarBloom',
        'crystallize',
        'lunarCrystallize',
      ].includes(h.path[1] ?? ''),
    of: '_reaction',
  },
  // any of the Traveler's hits, off the field too (exaiphanesblade.go)
  ExaiphanesBlade: {
    match: (h, key) => key.startsWith('Traveler') && !h.path[0].startsWith('_'),
  },
  // its own Skill hits (kitain.go, nagamasa.go: a 10 s cooldown)
  KitainCrossSpear: { match: (h) => h.tag === 'skill', of: 'damage' },
  KatsuragikiriNagamasa: { match: (h) => h.tag === 'skill', of: 'damage' },
  // each shield the wielder creates (its kit's shield markers, angelosheptades.go)
  AngelosHeptades: { match: (h) => h.path[1] === 'shield', of: '_marker' },
  // any party member's Plunging hit, the wielder's too, once per 0.7 s (cranesechoingcall.go)
  CranesEchoingCall: {
    match: (h) => h.tag === 'plunge' && isDamageHit(h),
    of: 'everyone',
  },
  // its own Lunar reactions or Lunar DMG (nocturnes.go)
  NocturnesCurtainCall: { match: isLunarHit },
  // its HP changing while it is on the field (eternalflow.go)
  TomeOfTheEternalFlow: {
    match: (h, key) => h.onField === key && h.path[1] === 'hpChange',
    of: '_marker',
  },
  // its own Stellar Glimmer reactions or DMG (the game's text)
  Silverdawn: { match: isStellarGlimmer },
  // its Normal Attack hits within 12 s of its Burst, once per 0.1 s (moonglow.go)
  EverlastingMoonglow: {
    match: (h, key, { bursts }) =>
      h.tag === 'normal' &&
      (bursts[key] ?? []).some((b) => b <= h.t && h.t < b + 720),
    of: 'damage',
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
    match: (h, _key, { skillHits }) => {
      if (!isStellarGlimmer(h)) return false
      let laments = 0
      let last = Number.NEGATIVE_INFINITY
      for (const t of skillHits) {
        if (t > h.t) break
        if (t <= h.t - 480 || t < last + 6) continue
        laments++
        last = t
      }
      return laments >= 3
    },
  },
  BloodsoakedRuins: { ...marked('BloodsoakedRuins'), cooldown: 0 },
  LumidouceElegy: { ...marked('LumidouceElegy'), cooldown: 0 },
  AmenomaKageuchi: { ...marked('AmenomaKageuchi'), cooldown: 0 },
  AdeptalMelody: { ...marked('AdeptalMelody'), cooldown: 0 },
  GeoContract: liyueShield,
}

const triggersOfType = new Map<WeaponTypeKey, [WeaponKey, TriggerRule][]>()

/** The rules of the weapons a member can hold */
function triggerRules(key: CharacterKey) {
  const type = getCharStat(key).weaponType
  let rules = triggersOfType.get(type)
  if (!rules) {
    rules = (
      Object.entries(ROTATION_TRIGGERS) as [WeaponKey, TriggerRule][]
    ).filter(([weapon]) => getWeaponStat(weapon)?.weaponType === type)
    triggersOfType.set(type, rules)
  }
  return rules
}

/**
 * Each member's energy weapon triggers a rotation if it held the weapon, as the played rotation
 * has them (the weapons in `ROTATION_TRIGGERS` of its weapon type), at most once per the weapon's
 * cooldown (which runs from before the counted span: the earlier rotations' triggers)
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
  const out: Partial<Record<CharacterKey, Partial<Record<WeaponKey, number>>>> =
    {}
  const everyone = sim.hits.filter((h) => h.t < end).sort((a, b) => a.t - b.t)
  for (const key of keys) {
    const own = everyone.filter((h) => h.characterKey === key)
    const of = (first: string) => own.filter((h) => h.path[0] === first)
    const damage = own.filter(isDamageHit)
    const _marker = of('_marker')
    const hitsOf = {
      everyone,
      damage,
      _marker,
      marks: _marker.filter(isWeaponMark),
      _reaction: of('_reaction'),
      _heal: of('_heal'),
    }
    const ctx: TriggerContext = {
      keys,
      bursts,
      skillHits: damage.filter((h) => h.tag === 'skill').map((h) => h.t),
    }
    const triggers: Partial<Record<WeaponKey, number>> = {}
    for (const [weapon, rule] of triggerRules(key)) {
      const cooldown = rule.cooldown ?? (energyWeaponCooldown(weapon) ?? 0) * 60
      const hits = rule.of ? hitsOf[rule.of] : own
      const matched = hits.filter((h) => rule.match(h, key, ctx))
      let ready = Number.NEGATIVE_INFINITY
      let skipped = Number.NEGATIVE_INFINITY
      let n = 0
      for (const hit of matched) {
        const t = hit.t
        if (t < ready) {
          // (only a trigger the play marks as one: not each hit of a Skill its cooldown covers)
          if (
            onSkip &&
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
          onTrigger?.(t, key, weapon)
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
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits' | 'particleTravel'>,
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
      const arrival = t + particleDelay(key, sim.particleTravel)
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
