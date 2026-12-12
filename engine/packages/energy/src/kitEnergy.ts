import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'

/**
 * Skill uses a member starts with in the calculator, where one is wrong. Sandrone: 1 particle on
 * a Cryo or Stellar-Conduct hit of her Charged Attack or Skill (2.5 s ICD), 5 in a rotation of 3
 * full Charged Attacks (the ERC sheet's note).
 */
export const START_USES: Partial<Record<CharacterKey, number>> = {
  Sandrone: 5,
}

/**
 * Bonus energy a member starts with: Sandrone's 5 in a rotation of 3 Charged Attacks (the ERC
 * sheet's note: her Charged Attacks' random energy; from a rotation, counted as played instead)
 */
export const START_BONUS: Partial<Record<CharacterKey, number>> = {
  Sandrone: 5,
}

/**
 * Energy a member gets when the party triggers a reaction, once per `icd` frames, from a
 * constellation (one entry per line)
 */
export const REACTION_ENERGY: Partial<
  Record<
    CharacterKey,
    { constellation: number; reaction: string; energy: number; icd: number }
  >
> = {
  Flins: { constellation: 1, reaction: 'lunarCharged', energy: 8, icd: 330 },
  Ineffa: { constellation: 4, reaction: 'lunarCharged', energy: 5, icd: 240 },
}

/** What a rule of `USE_OPTIONS` sees of a Skill use */
interface UseContext {
  hold: boolean
  /** Its first Skill hit (the one that makes its particles, for most kits) */
  hit?: SimHit
  /**
   * The member's hits from the use to the next one, in order (the rotation loops: the last use's
   * run on into the kept span's first hits, a loop later)
   */
  hits: () => SimHit[]
  /** The kept span's hits */
  all: readonly SimHit[]
}

/** How many of the hits make particles, at most once per `icd` frames (a kit's particle ICD) */
function particlesMade(
  hits: readonly SimHit[],
  match: (h: SimHit) => boolean,
  icd: number
) {
  let ready = Number.NEGATIVE_INFINITY
  let n = 0
  for (const h of hits)
    if (match(h) && h.t >= ready) {
      n++
      ready = h.t + icd
    }
  return n
}

/**
 * The ER sheet's option a Skill use is, where its particles depend on how the rotation played it
 * (gcsim's particle callbacks); otherwise Press or Hold as played
 */
export const USE_OPTIONS: Partial<
  Record<CharacterKey, (use: UseContext) => string | undefined>
> = {
  // a particle more a Polaris stack held for: 2 stacks are the sheet's "Perfect"
  Beidou: (u) =>
    u.hit?.path[1] === 'dmgTwoHits'
      ? 'Perfect'
      : u.hit?.path[1] === 'dmgOneHit'
        ? '1 stack'
        : '0 stacks',
  // A4: an enemy Frozen by Frostgnaw drops 1 more particle (one enemy: 1 freeze at most; none
  // from an enemy that can't be frozen: gcsim's AuraContains(Frozen))
  Kaeya: (u) =>
    u.hit &&
    u.all.some(
      (h) =>
        h.characterKey === 'Kaeya' &&
        h.t === u.hit!.t &&
        h.path[0] === '_reaction' &&
        h.path[1] === 'frozen' &&
        !h.noFrozen
    )
      ? '1 freeze'
      : '0 freezes',
  // Declension stacks at the release: 2–3 make 2.5 particles, 4 make 3
  ShikanoinHeizou: (u) => {
    const stacks =
      Number(
        u.hit?.states?.find((s) => s.path[1] === 'declensionStacks')?.value
      ) || 0
    return stacks >= 4
      ? 'Full stacks'
      : stacks >= 2
        ? '2-3 stacks'
        : '0-1 stacks'
  },
  // the Shooting Star volleys while the Curtain lasts (their particles: once per 3.5 s)
  Layla: (u) => {
    const volleys = particlesMade(
      u.hits(),
      (h) => h.path.join('.') === 'skill.starDmg',
      210
    )
    return ['1 volley', '2 volleys', '3 volleys'][
      Math.min(3, Math.max(1, volleys)) - 1
    ]
  },
  // the hold is Charge Level 1
  YunJin: (u) => (u.hit?.path[1] === 'dmg1' ? 'Level 1' : 'Press'),
  // a stance's particles: its Riptide Slashes', once per 3 s (3 for "7-9s melee", 4 for "11s")
  Tartaglia: (u) =>
    particlesMade(
      u.hits(),
      (h) => h.path.join('.') === 'skill.riptideSlash',
      180
    ) >= 4
      ? '11s melee'
      : '7-9s melee',
  // Windfavored's particles: its Kuugo hits', once per 2 s (3 for "6-8s", 4 for "8-10s")
  Wanderer: (u) =>
    particlesMade(
      u.hits(),
      (h) =>
        (h.tag === 'normal' || h.tag === 'charged') &&
        !!h.states?.some(
          (s) => s.path.join('.') === 'Wanderer.afterSkill' && s.value === 'on'
        ),
      120
    ) >= 4
      ? '8-10s uptime'
      : '6-8s uptime',
}

/**
 * Danica's flat Energy a rotation, per member (dump ConfigTalent_Danica, Avatar_Danica_ElementalArt_E2):
 * - C1: 20 to herself on each Will to Protect (her automatic Entry) or Will to Purge, once per
 *   14 s (UNIQUE_Danica_C1_EnergyRecover_CD);
 * - C4: 3 to each other member when another member on the field, protected by her Royal Aegis
 *   (her kit's shield markers, a later one ending an earlier one), deals Stellar-Conduct DMG, once
 *   per 3.5 s (UNIQUE_Danica_C4_EnergyRecover_CD). Her own hits stopped counting in beta 7.2.54
 *   (CN text); the 7.2.52 dump counted them.
 */
function maidEnergyFromRotation(
  owner: CharacterKey,
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits' | 'actions'>,
  keys: readonly CharacterKey[],
  per: number,
  constellations?: Partial<Record<CharacterKey, number>>,
  onGain?: (frame: number, character: CharacterKey, amount: number) => void
): Partial<Record<CharacterKey, number>> {
  const cons = constellations?.[owner] ?? 0
  if (!keys.includes(owner) || cons < 1) return {}
  const start = sim.start
  const end = sim.start + sim.frames
  const out: Partial<Record<CharacterKey, number>> = {}
  let last = Number.NEGATIVE_INFINITY
  let c1 = 0
  // (a gain before the window still holds its cooldown in it)
  for (const a of [...sim.actions].sort((x, y) => x.start - y.start))
    if (
      a.characterKey === owner &&
      a.start < end &&
      (a.text === 'Entry' ||
        a.variant?.key === 'battleMaid' ||
        a.variant?.key === 'cleansingEdict') &&
      a.start >= last + 840
    ) {
      last = a.start
      if (a.start < start) continue
      c1++
      onGain?.(a.start, owner, 20)
    }
  if (c1) out[owner] = (20 * c1) / per
  if (cons < 4) return out
  const aegis: [number, number][] = []
  for (const h of [...sim.hits].sort((x, y) => x.t - y.t))
    if (
      h.characterKey === owner &&
      h.path[0] === '_marker' &&
      h.path[1] === 'shield'
    ) {
      const open = aegis[aegis.length - 1]
      if (open && open[1] > h.t) open[1] = h.t
      aegis.push([h.t, h.t + +h.path[2]])
    }
  last = Number.NEGATIVE_INFINITY
  let c4 = 0
  for (const h of [...sim.hits].sort((x, y) => x.t - y.t))
    if (
      h.t < end &&
      h.tag === 'directStellarConduct' &&
      h.characterKey === h.onField &&
      h.characterKey !== owner &&
      h.t >= last + 210 &&
      aegis.some(([from, to]) => from <= h.t && h.t < to)
    ) {
      last = h.t
      if (h.t < start) continue
      c4++
      if (onGain) for (const key of keys) if (key !== owner) onGain(h.t, key, 3)
    }
  if (c4)
    for (const k of keys)
      if (k !== owner) out[k] = (out[k] ?? 0) + (3 * c4) / per
  return out
}

/** Who a flat Energy marker (`flatEnergy`) restores Energy to */
export function flatEnergyRecipients(
  h: SimHit,
  keys: readonly CharacterKey[]
): CharacterKey[] {
  const to = h.path[3]
  if (!to) return [h.characterKey]
  if (to === 'active')
    return h.onField && keys.includes(h.onField) ? [h.onField] : []
  if (to === 'others') return keys.filter((k) => k !== h.characterKey)
  if (to === 'team') return [...keys]
  return keys.filter((k) => k === to)
}

/** Barbara's C1: 1 Energy every 10 s, the whole rotation */
function barbaraEnergyFromRotation(
  owner: CharacterKey,
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits' | 'actions'>,
  _keys: readonly CharacterKey[],
  per: number,
  constellations?: Partial<Record<CharacterKey, number>>,
  onGain?: (frame: number, character: CharacterKey, amount: number) => void
): Partial<Record<CharacterKey, number>> {
  const cons =
    constellations?.[owner] ?? (getCharStat(owner).rarity === 4 ? 6 : 0)
  if (cons < 1) return {}
  if (onGain)
    for (
      let frame = (Math.floor(sim.start / 600) + 1) * 600;
      frame < sim.start + sim.frames;
      frame += 600
    )
      onGain(frame, owner, 1)
  return { [owner]: sim.frames / 600 / per }
}

export type KitEnergy = typeof maidEnergyFromRotation

/**
 * Flat Energy from a member's constellations, counted from the rotation (one entry per line: the
 * released-only build drops unreleased characters' lines)
 */
export const KIT_ENERGY: Partial<Record<CharacterKey, KitEnergy>> = {
  Barbara: barbaraEnergyFromRotation,
  Danica: maidEnergyFromRotation,
}

export const FLAT_ENERGY_KIT_MARKED = new Set<CharacterKey>(['Durin'])

/**
 * The turrets whose kits mark the particles they make (`turretParticles`, kqmsim's particle
 * callbacks): counted as made in the rotation (one entry per line)
 */
export const TURRET_MARKED = new Set<CharacterKey>([
  'Albedo',
  'Chiori',
  'Columbina',
  'Dehya',
  'Emilie',
  'Fischl',
  'Furina',
  'Ineffa',
  'KukiShinobu',
  'Lauma',
  'Layla',
  'Linnea',
  'Nahida',
  'Qiqi',
  'RaidenShogun',
  'SangonomiyaKokomi',
  'Vodyanitsa',
  'Xiangling',
  'YaeMiko',
  'Yaoyao',
  'Zhongli',
])

/**
 * Kits whose particles drop from their own hits while a Skill's state lasts, once per cooldown
 * (game files' drops), marked as a turret's are (`hitParticles`): counted as the rotation made
 * them; a typed Skill use counts its sheet option, caught as a Skill's (one entry per line)
 */
export const HIT_MARKED = new Set<CharacterKey>([
  'Clorinde',
  'Ganyu',
  'HuTao',
  'KamisatoAyato',
  'Keqing',
  'Lohen',
  'Tartaglia',
  'Wanderer',
  'Yoimiya',
  'Zibai',
])

/** Kits that mark the particles they make, a turret's or their hits' (`turretParticles`) */
export const particlesMarked = (key: CharacterKey) =>
  TURRET_MARKED.has(key) || HIT_MARKED.has(key)

/**
 * Kits that mark every particle drop they make (`particleMarker`): 0 markers in the rotation
 * means 0 particle-generating uses (do not fall back to Skill cooldown starts when e.g. Faruzan
 * casts E without firing a Hurricane Arrow and has no C6 triggers, or a 0-Energy opening ends
 * before Amber's Baron Bunny or Mona's phantom explodes)
 */
export const PARTICLE_MARKED = new Set<CharacterKey>([
  'Alhaitham',
  'Amber',
  'Chevreuse',
  'Cyno',
  'Danica',
  'Durin',
  'Faruzan',
  'Flins',
  'Freminet',
  'Jahoda',
  'Keqing',
  'Kirara',
  'Mavuika',
  'Mona',
  'Sandrone',
  'Skirk',
  'TravelerPyro',
  'Varesa',
  'Wanderer',
  'Wriothesley',
  'Xianyun',
  'Xilonen',
])

/** The sheet option a kit's particle markers count as, when not its Skill's (one entry per line) */
export const MARKER_OPTIONS: Partial<Record<CharacterKey, string>> = {
  Flins: 'Manifest Flame hit',
}

/**
 * Special Bursts that spend only part of the Energy: the sheet option ("-30 a use") and the kit's
 * variant key of that Burst (one entry per line)
 */
export const SHORT_BURSTS: Partial<
  Record<CharacterKey, { label: string; variant: string }>
> = {
  Varesa: { label: 'Kablam', variant: 'apex' },
  Flins: { label: 'Thunderous Symphony', variant: 'symphony' },
}

/**
 * A member's special Burst that spends part of the Energy (Flins' Thunderous Symphony, Varesa's
 * Kablam): its name and its sheet option (the calculator's second skill), when it has one
 */
export function shortBurstOf(key: CharacterKey) {
  const short = SHORT_BURSTS[key]
  const index = short
    ? (energyCalcData[key]?.skills.findIndex((s) => s.label === short.label) ??
      -1)
    : -1
  return short && index >= 0 ? { label: short.label, index } : undefined
}
