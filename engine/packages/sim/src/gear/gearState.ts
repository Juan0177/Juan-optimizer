import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  getCharEle,
  getCharWeaponType,
  getWeaponStat,
} from '@genshin-optimizer/gi/stats'
import type { SkillResets } from '../skillResets'
import type { SimBuffOwner, SimContext, SimHit } from '../types'
import { weaponEffects } from '../weaponEffects'
import { WEAPON_MODULES } from '../weapons'
import type { WornGear } from '../wornGear'
import {
  GLEAM_STATE,
  GOLDEN_MAJESTY,
  HEALED_WEAPONS,
  LEAF_WEAPONS,
  REACTION_ELEMENTS,
  SHIELD_CREATED,
  SHIELDED,
  SKILL_BURST_HIT_SETS,
  STARSPARK_SETS,
  SWIRLED,
} from './constants'
import { NIGHTTIME_WHISPERS, type NighttimeWearer } from './nighttimeWhispers'

/** A Sea-Dyed Foam bubble (Ocean-Hued Clam): the heals it takes in until it bursts */
export interface ClamBubble {
  owner: CharacterKey
  end: number
  healing: { path: string[]; count: number }[]
}

export function gearState({
  members,
  gear,
  inNightsoul,
  onField,
  window,
  cutSkill,
  resets,
  onShield,
  manualShards = false,
}: {
  /** Crystallize shards are picked up only where the rotation says ("PU"), as gcsim does */
  manualShards?: boolean
  /** A shield is created (Geo resonance is checked again) */
  onShield?: (t: number) => void
  members: CharacterKey[]
  gear: WornGear
  /** Whether a member is in a Nightsoul state at `t` (a Nightsoul conditional of its kit is on) */
  inNightsoul: (characterKey: CharacterKey, t: number) => boolean
  /** Who starts on the field */
  onField: CharacterKey
  /** Add a buff window [start, end) directly (for windows that start in the past) */
  window: (
    owner: SimBuffOwner,
    path: string[],
    value: string,
    start: number,
    end: number,
    offOnly?: boolean
  ) => void
  /** Thundering Fury's: the member's Skill is ready `frames` earlier, if it wears the set */
  cutSkill: (characterKey: CharacterKey, frames: number, t: number) => void
  /** The Sacrificial weapons' (none where the rotation is played without them) */
  resets?: SkillResets
}) {
  const live: {
    bubble: ClamBubble | undefined
    initialized: boolean
    active: CharacterKey
  } = {
    bubble: undefined,
    initialized: false,
    active: onField,
  }

  const wears = (k: CharacterKey, set: string) => gear.wearsSet(k, set)
  // For the effects that only open the set's or weapon's own buff windows: worn, or one of the
  // member's candidates (`SimGear.candidates`; its sheet counts a window only when it is on).
  // Effects that change the play (cooldowns, attack speed, heals, extra hits) use the gear worn.
  const opens = (k: CharacterKey, set: string) => gear.opens(k, set)
  const holds = (k: CharacterKey, weapon: string) => gear.holds(k, weapon)
  // Being protected by a shield, and the member taking the field when Thrilling Tales' wielder
  // leaves it: those effects are timed for any set and any weapon of its type too, so one a build
  // tries (Team optimize) never counts a saved switch beyond them; not held, they count only where
  // a switch is saved (`SimBuffWindow.offOnly`)
  const triedGear = (k: CharacterKey, item: string, set?: boolean) =>
    (set ? opens(k, item) : holds(k, item))
      ? 'held'
      : set ||
          getWeaponStat(item as WeaponKey)?.weaponType === getCharWeaponType(k)
        ? 'unheld'
        : undefined
  const icd = new Map<string, number>()
  /** Once per `frames` per key */
  const ready = (key: string, t: number, frames: number) => {
    if (t < (icd.get(key) ?? Number.NEGATIVE_INFINITY)) return false
    icd.set(key, t + frames)
    return true
  }
  /** Ends a cooldown that has `left` frames or fewer to go */
  const rearm = (key: string, t: number, left: number) => {
    if ((icd.get(key) ?? 0) - t <= left) icd.delete(key)
  }
  // Golden Troupe: off the field (until 2 s after taking it), from the start for the others
  const offSince = new Map<CharacterKey, number>()
  for (const m of members)
    if (opens(m, 'GoldenTroupe') && m !== onField) offSince.set(m, 0)
  // Aubade's Lunar bonus applies off field and persists for 3 s after taking the field.
  const aubadeOff = new Map<CharacterKey, number>()
  for (const m of members)
    if (opens(m, 'AubadeOfMorningstarAndMoon') && m !== onField)
      aubadeOff.set(m, 0)
  // These effects refresh the duration of the whole stack count, rather than expiring each
  // stack separately. Close each old interval when it is refreshed to avoid overlapping values.
  const stacks = new Map<
    string,
    {
      owner: CharacterKey
      path: string[]
      count: number
      start: number
      end: number
    }
  >()
  const stack = (
    owner: CharacterKey,
    path: string[],
    t: number,
    duration: number,
    max: number
  ) => {
    const key = `${owner}.${path.join('.')}`
    const old = stacks.get(key)
    if (old)
      window(owner, path, `${old.count}`, old.start, Math.min(t, old.end))
    stacks.set(key, {
      owner,
      path,
      start: t,
      end: t + duration,
      count: Math.min(max, (old && old.end > t ? old.count : 0) + 1),
    })
  }
  // Sacrificial Jade: after 5 s off the field, until 10 s on it
  const jade = (k: CharacterKey) => holds(k, 'SacrificialJade')
  const jadeStates = new Map<
    CharacterKey,
    { offSince?: number; onSince?: number; activeSince?: number }
  >()
  for (const m of members)
    if (jade(m)) {
      jadeStates.set(m, m === onField ? { onSince: 0 } : { offSince: 0 })
      window(m, ['SacrificialJade', 'offField'], 'on', 0, 0)
    }
  const closeJade = (
    k: CharacterKey,
    s: { activeSince?: number },
    end: number
  ) => {
    if (s.activeSince !== undefined)
      window(k, ['SacrificialJade', 'offField'], 'on', s.activeSince, end)
    s.activeSince = undefined
  }
  const clamReady = new Map<CharacterKey, number>()
  /** The bubbles of those who only try the set: each its own (the party has one real one at a time) */
  const triedBubbles = new Map<CharacterKey, ClamBubble>()
  /** A Clam wearer's heals without a sheet node this frame: the heal markers still to count */
  const clamPending = new Map<CharacterKey, { t: number; left: number }>()
  const held = new Map<string, number>()
  /** `stack` on the owner's own clock, which hitlag holds (gcsim's NewBaseWithHitlag) */
  const heldStack = (
    ctx: SimContext,
    owner: CharacterKey,
    path: string[],
    duration: number,
    max: number
  ) => {
    const key = `${owner}.${path.join('.')}`
    const count = Math.min(
      max,
      (ctx.hasBuff(owner, path) ? (held.get(key) ?? 0) : 0) + 1
    )
    held.set(key, count)
    ctx.buff(owner, path, String(count), 0, duration, { hitlag: 'recipient' })
  }
  const paleFlame = new Map<
    CharacterKey,
    { count: number; end: number; ready: number }
  >()
  const vermillion = new Map<
    CharacterKey,
    { start: number; end: number; count: number }
  >()
  const hakushin = (ctx: SimContext, hit: SimHit, reaction: string) => {
    const k = hit.characterKey
    if (!holds(k, 'HakushinRing') || hit.onField !== k) return
    const other =
      reaction === 'crystallize' && hit.element === 'electro'
        ? 'geo'
        : reaction !== 'spread' &&
            REACTION_ELEMENTS[reaction]?.includes('electro')
          ? REACTION_ELEMENTS[reaction].find((e) => e !== 'electro')
          : undefined
    // (kqmsim hakushin.go: the 1 s cooldown and the 6 s buff on the wielder's clock)
    if (other && ready(`hakushin.${k}.${other}`, ctx.characterFrame(k), 60))
      ctx.buff(k, ['HakushinRing', 'SakuraSaiguu'], other, 0, 360, {
        hitlag: 'recipient',
      })
  }
  // Declare the conditional even if no eligible reaction happens, so a saved manual state
  // cannot make the effect active throughout an ineligible rotation.
  for (const k of members)
    if (holds(k, 'HakushinRing'))
      window(k, ['HakushinRing', 'SakuraSaiguu'], 'dendro', 0, 0)
  // Sapwood Blade / Forest Regalia / Moonpiercer: declared off, on only from the wielder's own
  // reactions
  for (const k of members)
    for (const weapon of LEAF_WEAPONS)
      if (holds(k, weapon)) window(k, [weapon, 'passive'], 'on', 0, 0)
  // Frostbreath: declared off, on only from the wielder's own Cryo- or Hydro-related reactions
  // A Thousand Blazing Suns: its Nightsoul boost declared off, on for the wielder's hits in
  // Nightsoul's Blessing
  for (const k of members)
    if (holds(k, 'AThousandBlazingSuns'))
      window(k, ['AThousandBlazingSuns', 'nightsoul'], 'on', 0, 0)
  for (const k of members)
    if (holds(k, 'Frostbreath')) window(k, ['Frostbreath', 'react'], 'on', 0, 0)
  // Heretic's Molten Blade: declared off, on only after the wielder's Skill while on the field
  for (const k of members)
    if (holds(k, 'HereticsMoltenBlade'))
      window(k, ['HereticsMoltenBlade', 'passive'], GLEAM_STATE, 0, 0)
  /** Its Gleam of First Light now on, per wielder (the activation's frame) */
  const gleam = new Map<CharacterKey, number>()
  // Tidal Shadow, Song of Stillness: declared off, on only after the wielder is healed
  for (const k of members)
    for (const weapon of HEALED_WEAPONS)
      if (holds(k, weapon)) window(k, [weapon, 'afterHeal'], 'on', 0, 0)
  // Rainbow Serpent's Rainbow: declared off, on only after the wielder's hits off the field
  for (const k of members)
    if (holds(k, 'RainbowSerpentsRainBow'))
      window(k, ['RainbowSerpentsRainBow', 'passive'], 'on', 0, 0)
  // The Widsith: declared off, on only after the wielder takes the field
  for (const k of members)
    if (holds(k, 'TheWidsith')) window(k, ['TheWidsith', 'Debut'], 'avg', 0, 0)
  // Thrilling Tales of Dragon Slayers: declared off, on only for the member taking the field when
  // the wielder leaves it (below), so a saved switch never adds uptime the swaps don't give
  for (const k of members) {
    const how = triedGear(k, 'ThrillingTalesOfDragonSlayers')
    if (how)
      window(
        k,
        ['ThrillingTalesOfDragonSlayers', 'Heritage'],
        'on',
        0,
        0,
        how === 'unheld'
      )
  }
  for (const k of members)
    if (opens(k, 'DesertPavilionChronicle'))
      window(k, ['DesertPavilionChronicle', 'set4'], 'on', 0, 0)
  for (const k of members)
    if (opens(k, 'PaleFlame')) window(k, ['PaleFlame', 'stacks'], '1', 0, 0)
  // Beacon of the Reed Sea: its after-Skill ATK declared off, on after the wielder's Skill hits
  for (const k of members)
    if (holds(k, 'BeaconOfTheReedSea'))
      window(k, ['BeaconOfTheReedSea', 'afterSkill'], 'on', 0, 0)
  // Golden Majesty (The Unforged, Summit Shaper, Memory of Dust, Vortex Vanquisher): declared
  // off, its stacks from the wielder's hits on the field (below)
  for (const k of members)
    for (const weapon of GOLDEN_MAJESTY)
      if (holds(k, weapon)) window(k, [weapon, 'GoldenMajesty'], '1', 0, 0)
  /** Golden Majesty per wielder: its stack count and its generation (for the expiry) */
  const majesty = new Map<CharacterKey, { count: number; end: number }>()
  // Clash of Kings: declared off, on only after the wielder's Skill (below)
  for (const k of members)
    if (holds(k, 'ClashOfKings'))
      window(k, ['ClashOfKings', 'skill'], 'on', 0, 0)
  /**
   * Clash of Kings' Laws of the Board, per wielder (gcsim): `end` its buff's end, `extendUntil`
   * the 12 s within which one Charged Attack hit may extend it; both on the wielder's own clock
   */
  const clash = new Map<
    CharacterKey,
    { end: number; extendUntil: number; extended: boolean }
  >()
  // Instructor, Heart of the Furnace: declared off, on only from the wearer's own triggers (a
  // saved manual state must not make them active throughout)
  for (const k of members) {
    if (opens(k, 'Instructor')) window(k, ['Instructor', 'set4'], 'on', 0, 0)
    if (opens(k, 'HeartOfTheFurnace'))
      window(k, ['HeartOfTheFurnace', '4Stellar'], 'on', 0, 0)
  }
  // Shields (kqmsim's Shields.Add): the kits mark each one they create (shieldMarker). The
  // effects of creating one and of being protected by one are declared off, on only from those
  const shields: {
    owner: CharacterKey
    target?: CharacterKey
    kind: string
    start: number
    end: number
  }[] = []
  const nighttime = new Map<CharacterKey, NighttimeWearer>()
  /** Who is on the field from when, in turn */
  const fieldLog: [number, CharacterKey][] = [[0, onField]]
  for (const k of members) {
    for (const [item, path, value] of SHIELD_CREATED)
      if (holds(k, item)) window(k, [item, path], value, 0, 0)
    for (const [item, path, value, set] of SHIELDED) {
      const how = triedGear(k, item, set)
      if (how) window(k, [item, path], value, 0, 0, how === 'unheld')
    }
  }
  /** A shield marker lands: it replaces its creator's earlier one of the same kind and target */
  const shieldCreated = (ctx: SimContext, hit: SimHit) => {
    const [, , frames, target, kind = ''] = hit.path
    const owner = hit.characterKey
    const t = hit.t
    const to = (target || undefined) as CharacterKey | undefined
    for (const s of shields)
      if (s.owner === owner && s.target === to && s.kind === kind && s.end > t)
        s.end = t
    shields.push({ owner, target: to, kind, start: t, end: t + +frames })
    onShield?.(t)
    // Angelos Heptades: Pathfinder's Light for 20 s after the wielder creates a shield (off the
    // field too), DMG for the member on the field
    if (holds(owner, 'AngelosHeptades'))
      ctx.buff(owner, ['AngelosHeptades', 'shield'], 'on', 0, 1200)
    // Starcaller's Watch: once per 14 s, when the wielder creates a shield on the field, DMG for
    // the member on the field for 15 s
    if (
      holds(owner, 'StarcallersWatch') &&
      hit.onField === owner &&
      ready(`starcaller.${owner}`, t, 840)
    )
      ctx.buff(owner, ['StarcallersWatch', 'shield'], 'on', 0, 900)
  }
  /**
   * When `k` is protected by a shield up to `end` (kqmsim's CharacterIsShielded): a party shield
   * protects the member on the field, a targeted one its target
   */
  const protectedSpans = (
    k: CharacterKey,
    end: number,
    list: { target?: CharacterKey; start: number; end: number }[] = shields
  ) => {
    const fields = fieldLog.map(([from, member], i) => ({
      member,
      from,
      to: Math.min(end, fieldLog[i + 1]?.[0] ?? end),
    }))
    const spans: [number, number][] = []
    for (const s of list) {
      const until = Math.min(s.end, end)
      if (s.target) {
        if (s.target === k && s.start < until) spans.push([s.start, until])
        continue
      }
      for (const f of fields) {
        if (f.member !== k) continue
        const from = Math.max(s.start, f.from)
        const to = Math.min(until, f.to)
        if (from < to) spans.push([from, to])
      }
    }
    spans.sort((a, b) => a[0] - b[0])
    const merged: [number, number][] = []
    for (const [from, to] of spans) {
      const last = merged[merged.length - 1]
      if (last && from <= last[1]) last[1] = Math.max(last[1], to)
      else merged.push([from, to])
    }
    return merged
  }
  // The sets whose every trigger the simulation plays (set audit 2026-11-15, as gcsim): declared
  // off, so neither the rule nor a saved switch keeps them on where no trigger happened
  for (const k of members) {
    if (opens(k, 'ShimenawasReminiscence'))
      window(k, ['ShimenawasReminiscence', 'usedEnergy'], 'used', 0, 0)
    if (opens(k, 'GildedDreams'))
      window(k, ['GildedDreams', 'passive'], 'on', 0, 0)
    if (opens(k, 'DisenchantmentInDeepShadow'))
      window(k, ['DisenchantmentInDeepShadow', 'state'], 'on', 0, 0)
    if (opens(k, 'FinaleOfTheDeepGalleries')) {
      window(k, ['FinaleOfTheDeepGalleries', '0EnergyNoBurst'], 'on', 0, 0)
      window(k, ['FinaleOfTheDeepGalleries', '0EnergyNoNormal'], 'on', 0, 0)
    }
    if (opens(k, 'ADayCarvedFromRisingWinds'))
      window(k, ['ADayCarvedFromRisingWinds', 'set4'], 'on', 0, 0)
    if (opens(k, 'CrimsonWitchOfFlames'))
      window(k, ['CrimsonWitchOfFlames', 'stack'], '1', 0, 0)
    if (opens(k, 'DeepwoodMemories'))
      window(k, ['DeepwoodMemories', 'set4'], 'on', 0, 0)
    if (opens(k, 'TenacityOfTheMillelith'))
      window(k, ['TenacityOfTheMillelith', 'skill'], 'cast', 0, 0)
    if (opens(k, 'NoblesseOblige'))
      window(k, ['NoblesseOblige', 'set4'], 'on', 0, 0)
    if (opens(k, 'NymphsDream')) window(k, ['NymphsDream', 'set4'], '1', 0, 0)
    if (opens(k, 'LongNightsOath'))
      window(k, ['LongNightsOath', 'stacks'], '1', 0, 0)
    if (opens(k, 'NightOfTheSkysUnveiling'))
      window(k, ['NightOfTheSkysUnveiling', '4GleamingMoon'], 'on', 0, 0)
    if (opens(k, 'SilkenMoonsSerenade'))
      window(k, ['SilkenMoonsSerenade', '4GleamingMoon'], 'on', 0, 0)
    if (opens(k, 'GoldenTroupe'))
      window(k, ['GoldenTroupe', 'set4'], 'on', 0, 0)
    if (opens(k, 'CelestialGift'))
      window(k, ['CelestialGift', 'set4'], 'on', 0, 0)
    if (opens(k, 'ScarletProof')) window(k, ['ScarletProof', '4Ss'], 'on', 0, 0)
    if (opens(k, 'ArchaicPetra'))
      window(k, ['ArchaicPetra', 'element'], 'pyro', 0, 0)
    if (opens(k, 'ViridescentVenerer'))
      for (const e of SWIRLED)
        window(k, ['ViridescentVenerer', `swirl${e}`], e, 0, 0)
    // (not modelled: enemies defeated, DMG taken: never on)
    if (opens(k, 'BloodstainedChivalry'))
      window(k, ['BloodstainedChivalry', 'defeat'], 'on', 0, 0)
    if (opens(k, 'VourukashasGlow'))
      window(k, ['VourukashasGlow', 'set4'], '1', 0, 0)
    if (opens(k, 'MartialArtist'))
      window(k, ['MartialArtist', 'state'], 'on', 0, 0)
    if (opens(k, 'MaidenBeloved'))
      window(k, ['MaidenBeloved', 'state'], 'on', 0, 0)
    if (opens(k, NIGHTTIME_WHISPERS)) {
      nighttime.set(k, { cover: [], until: -1, run: 0 })
      window(k, [NIGHTTIME_WHISPERS, 'afterSkill'], 'on', 0, 0)
      window(k, [NIGHTTIME_WHISPERS, 'crystallize'], 'on', 0, 0)
    }
    for (const [set, [conditional]] of Object.entries(SKILL_BURST_HIT_SETS))
      if (opens(k, set)) window(k, [set, conditional], 'on', 0, 0)
  }
  /**
   * Stacks kept as intervals, one per status or slot (Nymph's Dream: one per attack kind; Long
   * Night's Oath: five slots): at the end, windows of how many are up (at most `cap`)
   */
  const intervals = new Map<
    string,
    {
      owner: CharacterKey
      path: string[]
      cap: number
      list: [number, number][]
    }
  >()
  const intervalsOf = (owner: CharacterKey, path: string[], cap: number) => {
    const key = `${owner}.${path.join('.')}`
    let entry = intervals.get(key)
    if (!entry) intervals.set(key, (entry = { owner, path, cap, list: [] }))
    return entry
  }
  /** Nymph's Dream (gcsim): each attack kind's status, refreshed by its own hits only */
  const nymphLast = new Map<string, [number, number]>()
  const nymphHit = (k: CharacterKey, kind: string, t: number) => {
    const key = `${k}.${kind}`
    const last = nymphLast.get(key)
    if (last && last[1] > t + 1) {
      last[1] = t + 1 + 480
      return
    }
    const status: [number, number] = [t + 1, t + 1 + 480]
    intervalsOf(k, ['NymphsDream', 'set4'], 3).list.push(status)
    nymphLast.set(key, status)
  }
  /** Long Night's Oath (gcsim): five slots of 6 s; a new stack past five replaces the oldest */
  const oathSlots = new Map<CharacterKey, [number, number][]>()
  const oathAdd = (k: CharacterKey, n: number, t: number) => {
    const slots = (oathSlots.get(k) ?? []).filter((slot) => slot[1] > t + 1)
    for (let i = 0; i < n; i++) {
      if (slots.length >= 5) {
        slots.sort((a, b) => a[1] - b[1])
        slots.shift()![1] = t + 1
      }
      const slot: [number, number] = [t + 1, t + 1 + 360]
      intervalsOf(k, ['LongNightsOath', 'stacks'], 5).list.push(slot)
      slots.push(slot)
    }
    oathSlots.set(k, slots)
  }
  /**
   * Scroll of the Hero of Cinder City (gcsim): after the wearer triggers a reaction involving its
   * element (off the field too), the party's DMG of the reaction's elements +12% for 15 s, and
   * +28% for 20 s more when the wearer is in Nightsoul's Blessing
   */
  const cinderCity = (
    ctx: SimContext,
    k: CharacterKey,
    t: number,
    elements: string[]
  ) => {
    if (!elements.includes(getCharEle(k))) return
    const nightsoul = inNightsoul(k, t)
    for (const e of new Set(elements)) {
      if (e === 'physical') continue
      ctx.buff(k, ['ScrollOfTheHeroOfCinderCity', `react_${e}`], e, 0, 900, {
        hitlag: 'recipient',
      })
      if (nightsoul)
        ctx.buff(
          k,
          ['ScrollOfTheHeroOfCinderCity', `nightsoul_${e}`],
          e,
          0,
          1200,
          { hitlag: 'recipient' }
        )
    }
  }
  /** Finale of the Deep Galleries: each wearer's last Normal Attack and Burst DMG (its frame) */
  const finaleLast = new Map<CharacterKey, { normal: number; burst: number }>()
  const desert = new Map<CharacterKey, { end: number }>()

  // Dendro resonance (gcsim): EM +30 for 6 s after Burning, Bloom, Lunar-Bloom or Quicken, and
  // +20 for 6 s after Aggravate or Spread (a 4-member team with 2+ Dendro members)
  const dendroResonance =
    members.length === 4 &&
    members.filter((m) => getCharEle(m) === 'dendro').length >= 2
  const petra = members.filter((m) => opens(m, 'ArchaicPetra'))
  const shards: {
    element: string
    owner: CharacterKey
    pickable: number
    expiry: number
  }[] = []
  /** The frame each wearer's latest Archaic Petra window ends at */
  const petraUntil = new Map<CharacterKey, number>()
  const petraProc = (
    ctx: SimContext,
    holder: CharacterKey,
    element: string,
    delay = 0
  ) => {
    petraUntil.set(holder, ctx.now + delay + 600)
    ctx.buff(holder, ['ArchaicPetra', 'element'], element, delay, 600)
  }
  const collect = (
    ctx: SimContext,
    who: CharacterKey,
    shard: (typeof shards)[number]
  ) => {
    ctx.hit(0, {
      characterKey: shard.owner,
      path: ['_marker', 'shield', '906', '', 'crystallize', shard.element],
      tag: 'other',
      element: 'physical',
      label: 'Crystallize shield',
    })
    if (petra.includes(who)) petraProc(ctx, who, shard.element)
  }
  const takeOne = (ctx: SimContext, who: CharacterKey, element?: string) => {
    const t = ctx.now
    const i = shards.findIndex(
      (x) =>
        x.pickable <= t && t < x.expiry && (!element || x.element === element)
    )
    if (i < 0) return false
    const [shard] = shards.splice(i, 1)
    collect(ctx, who, shard)
    return true
  }
  const pickUp = (ctx: SimContext, who: CharacterKey) => {
    if (live.active !== who) return
    const t = ctx.now
    const shard = shards.find((x) => x.pickable <= t && t < x.expiry)
    if (!shard) return
    if (wears(who, 'ArchaicPetra')) takeOne(ctx, who)
    // (a KQM candidate's own window only: the shard, its shield and Navia's take of it stay as
    // they are without the set)
    else petraProc(ctx, who, shard.element)
  }

  // Epochal Advent: a Starspark (2 at most) when the wearer uses a Skill or Burst or performs a
  // Normal Attack, one lost every 3 s the wearer is on the field (its clock waits off it), and
  // Undying Radiance (the set's conditional) while one is held
  const SPARK_LOSS = 180
  const sparks = new Map<
    CharacterKey,
    /**
     * the set's conditional; held; Radiance from; on-field frames to the next loss, counted from
     * `at`
     */
    { path: string[]; n: number; since: number; left: number; at: number }
  >()
  for (const m of members)
    for (const [set, conditional] of Object.entries(STARSPARK_SETS))
      if (opens(m, set) && !sparks.has(m)) {
        const path = [set, conditional]
        sparks.set(m, { path, n: 0, since: 0, left: SPARK_LOSS, at: 0 })
        // (declared: without a Starspark no Radiance, whatever the conditional's own state)
        window(m, path, 'on', 0, 0)
      }
  /** The wearer's Starsparks up to `t`: lost while it is on the field */
  const settleSparks = (k: CharacterKey, t: number) => {
    const s = sparks.get(k)
    if (!s) return
    if (live.active === k) {
      while (s.n > 0 && s.at + s.left <= t) {
        s.at += s.left
        s.left = SPARK_LOSS
        s.n--
        if (!s.n) window(k, s.path, 'on', s.since, s.at)
      }
      if (s.n > 0) s.left -= t - s.at
    }
    s.at = t
  }
  const gainSpark = (k: CharacterKey, t: number) => {
    const s = sparks.get(k)
    if (!s) return
    settleSparks(k, t)
    if (!s.n) {
      s.since = t
      s.left = SPARK_LOSS
    }
    s.n = Math.min(2, s.n + 1)
  }

  // The weapon effects played from descriptions (rotation/weapons): declared off, on from their
  // own triggers
  const weapons = weaponEffects(WEAPON_MODULES, {
    members,
    gear,
    onField,
    window,
    stack,
    ready,
  })
  weapons.declare()

  return {
    members,
    gear,
    inNightsoul,
    onField,
    window,
    cutSkill,
    resets,
    onShield,
    wears,
    opens,
    holds,
    triedGear,
    icd,
    ready,
    rearm,
    offSince,
    aubadeOff,
    stacks,
    stack,
    jade,
    jadeStates,
    closeJade,
    clamReady,
    triedBubbles,
    clamPending,
    heldStack,
    paleFlame,
    vermillion,
    hakushin,
    gleam,
    majesty,
    clash,
    shields,
    fieldLog,
    shieldCreated,
    protectedSpans,
    nighttime,
    intervals,
    intervalsOf,
    nymphLast,
    nymphHit,
    oathSlots,
    oathAdd,
    cinderCity,
    finaleLast,
    desert,
    dendroResonance,
    petra,
    shards,
    petraProc,
    petraUntil,
    collect,
    takeOne,
    pickUp,
    /** Shards picked up as a player would (none: only where the rotation says, "PU") */
    autoShards: !manualShards,
    SPARK_LOSS,
    sparks,
    settleSparks,
    gainSpark,
    weapons,
    live,
  }
}

export type GearState = ReturnType<typeof gearState>
