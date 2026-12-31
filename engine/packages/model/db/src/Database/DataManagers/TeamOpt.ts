import type {
  AdditiveReactionKey,
  AmpReactionKey,
  ArtifactSetKey,
  CharacterKey,
  ElementWithPhyKey,
  InfusionAuraElementKey,
  KqmCustomStandard,
  KqmOwnRolls,
  KqmStandardKey,
  LocationCharacterKey,
  MainStatKey,
  MultiOptHitModeKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allKqmStandardKeys,
  defaultOptArtifactLevel,
  kqmCustomRollRange,
  kqmCustomValue,
} from '@genshin-optimizer/gi/consts'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import type { TeamEnemy } from './TeamEnemy'
import type { TeamEnergyTimeline } from './TeamEnergyTimeline'

/**
 * Attacks per member, at most. The rotation writer makes one per group of hits with the same
 * buffs, so a long rotation can need well over a hundred (at 40, a written rotation lost the hits
 * past its 40th group).
 */
export const TEAM_OPT_MAX_ATTACKS = 400

/**
 * Whose conditional a buff is: a member's (its talents, weapon and artifact sets, stored on its
 * loadout) or the team's (resonance and reactions, stored on the team).
 */
export type TeamOptBuffOwner = CharacterKey | 'team'

/** A buff (a conditional that is on) that covers only the first `hits` hits of an attack */
export interface TeamOptBuffLimit {
  owner: TeamOptBuffOwner
  /** The conditional's path, e.g. `['Shenhe', 'quill']` */
  path: string[]
  /** 0: the buff is off for the whole attack */
  hits: number
}

/** A conditional, by whose it is and its path, e.g. `['Anastasya', 'accolades']` */
export interface TeamOptBuffRef {
  owner: TeamOptBuffOwner
  path: string[]
}

/** A buff (a conditional that is on) in another of its states for an attack */
export interface TeamOptBuffState extends TeamOptBuffRef {
  /** Its state during the attack, e.g. `'on'` instead of the rotation's `'loveSeal'` */
  value: string
}

/** One line of a member's rotation: an attack and how often it hits per rotation */
export interface TeamOptAttack {
  /** The attack's path in its character's display, e.g. `['burst', 'dmg']` */
  path: string[]
  /** Hits per rotation (may be fractional: an average) */
  hits: number
  hitMode: MultiOptHitModeKey
  /** Damage element recorded by the rotation simulator. */
  element?: ElementWithPhyKey
  reaction?: AmpReactionKey | AdditiveReactionKey
  infusionAura?: InfusionAuraElementKey
  bonusStats?: Partial<Record<InputPremodKey, number>>
  /** Multiplies a talent's own scaling, before flat damage additions. */
  talentMultiplier?: number
  /** Lunar / Stellar reaction contributors, ranked after independent crit rolls. */
  reactionContributors?: CharacterKey[]
  reactionContributorStates?: Partial<Record<CharacterKey, TeamOptBuffState[]>>
  /** Healing accumulated by one Sea-Dyed Foam bubble, before its 30,000 HP cap. */
  healing?: { path: string[]; count: number }[]
  /** A stat contribution evaluated with its cast-time buff context, including during optimization. */
  statSnapshots?: {
    /** Buff source; omitted for the attacker itself. */
    characterKey?: CharacterKey
    /** Restrict a captured buff to one contributor of a shared reaction. */
    recipient?: CharacterKey
    stat: InputPremodKey
    /** Formula path in the character's data, e.g. ['display', 'burst', 'defConv']. */
    path: string[]
    /** Added to the attacker's total stat instead of its premod one (a buff the sheet gives as a total). */
    level?: 'total'
    /** The buff it snapshots: off for the attack, it adds nothing. */
    buff?: TeamOptBuffRef
    onField: CharacterKey
    states: TeamOptBuffState[]
  }[]
  /** Buffs that are off for this attack, or cover only its first hits (e.g. Shenhe's quills) */
  limits?: TeamOptBuffLimit[]
  /** Buffs in another state during this attack (e.g. Accolades not Sealed) */
  states?: TeamOptBuffState[]
  /**
   * Who is on the field while it hits (buffs for the active character go to them); absent: the
   * rotation's default (`TeamOpt.onField`)
   */
  onField?: CharacterKey
  description?: string
}

/** Team Optimize settings of a team. Absent until the user sets something. */
export interface TeamOpt {
  /** Each member's attacks in one rotation */
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  /**
   * The kit and team buffs the written rotation times: on only where an attack lists them, whatever
   * the members' own switches say (gear's are in every attack). Absent: attacks entered by hand, or
   * played before these were kept, which count the switches
   */
  rotationBuffs?: TeamOptBuffRef[]
  /** Members whose current build is kept as it is */
  keep: CharacterKey[]
  /** Also take artifacts equipped on characters outside the team */
  useOtherChars: boolean
  /**
   * With `useOtherChars`: the characters outside the team whose equipped artifacts are not taken
   * (absent: none left out; a character added later is taken from, as in the Optimize tab)
   */
  excludedLocations?: LocationCharacterKey[]
  /** Also take artifacts excluded in the members' own optimizer (Optimize tab) */
  useExcludedArts: boolean
  /** Artifacts this team's optimization never uses (ids) */
  excludedArts: string[]
  /** The excluded artifacts (the members' own too) are kept in the lists but used; absent: left out */
  excludedArtsOff?: boolean
  levelLow: number
  levelHigh: number
  /** Count every main stat at +20 */
  assumeMaxMain: boolean
  /** Also choose each member's weapon, among the inventory's (of its type) */
  optimizeWeapons: boolean
  /**
   * Members may use the same weapon, as if there were a copy for each (to see whether another
   * copy is worth getting); absent: one member per weapon
   */
  shareWeapons?: boolean
  /** Weapons left out of that choice (among default-eligible 3–5★ Lv. 70+ weapons) */
  excludedWeapons: string[]
  /**
   * Default-excluded weapons (1–2★ or below level 70) explicitly ticked by the user.
   * Absent when empty.
   */
  includedWeapons?: string[]
  /**
   * Per weapon (id), the members left out of using it (among those who wield its type).
   * Absent: any wielder of its type may use a ticked weapon.
   */
  excludedWeaponMembers?: Record<string, CharacterKey[]>
  /**
   * Energy weapons (a Favonius weapon...): per weapon (id) and per member, how much lower the
   * member's Energy Recharge requirement may be (percent points) while someone in the team wields
   * the weapon. Its particles or energy reach the whole team, each member differently, and no
   * stat counts them: the user sets them (e.g. from an Energy Recharge calculator).
   */
  weaponEnergy: Record<string, Partial<Record<CharacterKey, number>>>
  /**
   * Who is on the field during the rotation's hits, unless an attack says otherwise; absent: the
   * team's first member (the active character everywhere else in the app)
   */
  onField?: CharacterKey
  /**
   * Buffs the game data does not have (food, an Abyss blessing, a custom bonus), as bonus stats
   * (percent points for `_` stats): for the whole team (`team`) or one member. They count in
   * the members' stats like their own bonus stats do.
   */
  bonusStats?: Partial<
    Record<CharacterKey | 'team', Partial<Record<InputPremodKey, number>>>
  >
  /**
   * The extra buffs are off: neither `bonusStats` nor the members' own bonus stats count, while
   * both stay saved (absent: on)
   */
  extraBuffsOff?: boolean
  /** How long one rotation takes (seconds): damage is then shown per second (DPS) */
  rotationTime?: number
  /** How many team builds to find, best first (2 to 5); absent: 1 */
  topN?: number
  /**
   * Where the members' Energy Recharge requirements come from: the ER calculator (`energyCalculator`,
   * worked out for the weapons each build holds), or each member's own Optimize settings
   * (`manual`); absent: the calculator once a written rotation fills it in
   */
  energySource?: 'manual' | 'calculator'
  energyCalculator?: TeamOptEnergyCalculator
  /** The written rotation the calculator was last filled in from (text and settings) */
  energyRotation?: string
  /** KQM mode (KQM Standards artifacts, any weapon): its settings; absent: the defaults */
  kqm?: TeamOptKqm
}

/**
 * The ER calculator's member inputs a written rotation fills in (field time, skill uses, the
 * particle catcher...), unless set by hand
 */
export const teamOptEnergyRotationFields = [
  'fieldTime',
  'burstEvery',
  'skillMode',
  'skillUses',
  'secondaryMode',
  'secondaryUses',
  'catchBy',
  'funnelShare',
  'flatEnergy',
  'favoniusProcs',
  'favoniusCatchBy',
  'weaponTriggers',
  'turretParticles',
  'scaledEnergy',
  'catchShares',
  'turretCatchShares',
  'favoniusCatchShares',
  'shimenawaProcs',
] as const

export type TeamOptEnergyRotationField =
  (typeof teamOptEnergyRotationFields)[number]

export interface TeamOptEnergyMember {
  fieldTime: number
  burstEvery: number
  skillMode: number
  skillUses: number
  secondaryMode: number
  secondaryUses: number
  catchBy?: CharacterKey
  funnelShare: number
  favoniusProcs: number
  /** Energy weapon triggers a rotation, set by hand (0: the rotation's `weaponTriggers`) */
  weaponEnergyTriggers: number
  /**
   * Energy weapon triggers a rotation as the written rotation plays them, by weapon (what the
   * member would trigger holding it: Frostbreath, its Cryo- or Hydro-related reactions)
   */
  weaponTriggers?: Partial<Record<WeaponKey, number>>
  favoniusCatchBy?: CharacterKey
  flatEnergy: number
  /**
   * The particles the member's turret made a rotation, as the written rotation played it (its kit
   * marks them where they drop): counted in place of its Skill options' rate for its uses, unless
   * the Skill uses are set by hand
   */
  turretParticles?: number
  /**
   * Energy from members whose gift grows with their Energy Recharge (Raiden's Musou Isshin, Sara's
   * A4), per rotation at their base amount, by giver
   */
  scaledEnergy?: Partial<Record<CharacterKey, number>>
  /**
   * Who is on the field when the member's Skill particles arrive, as the written rotation plays
   * them: each member's share (%) of them. Counted in place of `catchBy` and `funnelShare` unless
   * one of those is set by hand
   */
  catchShares?: Partial<Record<CharacterKey, number>>
  /** The same for the particles its turret made (`turretParticles`), in place of field time */
  turretCatchShares?: Partial<Record<CharacterKey, number>>
  /** The same for its Favonius triggers' particles, unless `favoniusCatchBy` is set by hand */
  favoniusCatchShares?: Partial<Record<CharacterKey, number>>
  /**
   * Shimenawa's Reminiscence triggers a rotation the written rotation played for the member, worn
   * or a candidate set: a build wearing its 4 pieces loses 15 Energy with each
   */
  shimenawaProcs?: number
  /** Inputs set by hand: the written rotation no longer fills them in */
  edited?: TeamOptEnergyRotationField[]
}

/** Rotation energy sources between a character's previous Burst and their next required cast. */
export interface TeamOptOpeningEnergy {
  characterKey: CharacterKey
  castTime: number
  seconds: number
  cost: number
  electroInterval: number
  nightsoulBursts?: number
  members: TeamOptEnergyCalculator['members']
  /** Ticks from earlier Bursts that land inside this window (Prototype Amber / The Exile). */
  burstRefundTicks?: Partial<Record<CharacterKey, number>>
}

export interface TeamOptEnergyCalculator {
  /** Absent: Timed rotation (the default since v1.69.0); 'average' only when chosen */
  method?: 'average' | 'timed'
  rotationTime: number
  clearTime: number
  enemyParticles: number
  rng: 'average' | 'safe' | 'worst'
  /** Zero disables Electro resonance particle generation. */
  electroInterval: number
  /** Nightsoul Bursts a rotation, as the written rotation plays them (Scroll of the Hero of Cinder City) */
  nightsoulBursts?: number
  members: Partial<Record<CharacterKey, TeamOptEnergyMember>>
  opening?: TeamOptOpeningEnergy[]
  timeline?: TeamEnergyTimeline
  /** Encounter inputs set by hand: the written rotation no longer fills them in */
  edited?: 'electroInterval'[]
  /**
   * Each Favonius hit's CRIT chance by its context's key (the traces' `critHits`) for the members'
   * builds, filled in with the rotation's inputs; a run's builds have their own. Absent or
   * missing a key: 50%
   */
  favoniusCrit?: Record<string, number>
}

/** A weapon a member is locked to (`TeamOptKqm.lockedWeapons`), at a refinement (absent: the weapon's, `TeamOptKqm.refinements`) */
export interface TeamOptLockedWeapon {
  key: WeaponKey
  refinement?: number
}

/** Main stats a member's builds keep to (`TeamOptKqm.lockedMains`) */
export type TeamOptLockedMains = Partial<
  Record<'sands' | 'goblet' | 'circlet', MainStatKey>
>

/** KQM mode's settings */
export interface TeamOptKqm {
  /**
   * The KQM tab's own rotation: each member's attacks in one rotation (the Team optimize tab's
   * are `TeamOpt.attacks`). Absent: not set up yet (the tab starts with a copy of those)
   */
  attacks?: Partial<Record<CharacterKey, TeamOptAttack[]>>
  /** The KQM tab's own rotation length (seconds; absent: the default) */
  rotationTime?: number
  /** The KQM tab's own extra buffs (food, a blessing...); Team optimize's are `TeamOpt.bonusStats` */
  bonusStats?: TeamOpt['bonusStats']
  /** The KQM tab's own extra buffs are off (`TeamOpt.extraBuffsOff`) */
  extraBuffsOff?: boolean
  /** The KQM tab's own default on-field member; Team optimize's is `TeamOpt.onField` */
  onField?: CharacterKey
  /**
   * The KQM tab's own team switches (resonance, reaction states); the team's are `Team.conditional`.
   * Absent: not set up yet (the tab starts with a copy of the team's)
   */
  teamConditional?: {
    resonance: Record<string, string>
    reaction: Record<string, string>
  }
  /**
   * The KQM tab's own enemy (its stats, boss, HP and fight settings); the team's are on `Team`.
   * Absent: not set up yet (the tab starts with a copy of the team's)
   */
  enemy?: TeamEnemy
  /** User-entered total ER% per member, before weapon energy adjustments. Required to run. */
  energyRecharge?: Partial<Record<CharacterKey, number>>
  /** A constellation per member over the KQM standard (4★ C6, 5★ C0) */
  constellations?: Partial<Record<CharacterKey, number>>
  /** The members built above level 90 (KQM's), each at its own level */
  levels?: Partial<Record<CharacterKey, 95 | 100>>
  /** The members' talent levels (all three; absent: 9, as KQM's guides) */
  talents?: 9 | 10
  /**
   * The artifact standard (absent: KQM Standards); Custom: each substat's rolls (`KqmOwnRolls`),
   * or saved before those, how many of the set's 45 rolls land on wanted stats (a number, or
   * `KqmCustomStandard` with more set)
   */
  standard?: KqmStandardKey | number | KqmCustomStandard | KqmOwnRolls
  /**
   * The artifact standard set per member instead (a member without one: `standard`). Absent: the
   * team's one standard
   */
  memberStandards?: Partial<
    Record<
      CharacterKey,
      KqmStandardKey | number | KqmCustomStandard | KqmOwnRolls
    >
  >
  energySource?: 'manual' | 'calculator'
  energyCalculator?: TeamOptEnergyCalculator
  /**
   * The written rotation the ER targets were last worked out for: a different one (saved or
   * changed since) has the calculator's targets applied again, over ones typed by hand
   */
  energyRotation?: string
  /** 5★ event wish weapons' refinement (default 1) */
  refinement5: number
  /** 4★ event wish and shop weapons' refinement (default 5); free weapons go by their source */
  refinement4: number
  /** 5★ standard wish weapons' refinement (absent: 1) */
  refinementStandard5?: number
  /** Battle Pass weapons' refinement (absent: 1) */
  refinementBp?: number
  /** 4★ standard wish weapons' refinement (absent: 5) */
  refinementStandard4?: number
  /**
   * Per weapon group, every refinement ticked when more than one is (R1 and R5): the builds use
   * the group's default one if ticked (Battle Pass R1), else the highest; the rankings and charts
   * show each weapon of the group at the others too, for comparison
   */
  compareRefinements?: Partial<
    Record<'bp' | 'wish4' | 'standard4' | 'standard5' | 'wish5', number[]>
  >
  /**
   * Weapons left out of the choice; absent: the default (event-wish and shop weapons, 4★ and
   * 5★; the standard wish pool's 4★ are in)
   */
  excludedWeapons?: WeaponKey[]
  /**
   * Per weapon, the members left out of using it (among those who wield its type).
   * Absent: any wielder of its type may use a ticked weapon.
   */
  excludedWeaponMembers?: Partial<Record<WeaponKey, CharacterKey[]>>
  /**
   * What `excludedWeapons` was saved for: 2 since the standard wish pool's 4★ are apart from the
   * event-wish ones. Absent (an older list): those had to go with the wish ones, and are on again.
   */
  weaponList?: 2
  /** A refinement per weapon, over the default for its source and rarity */
  refinements?: Partial<Record<WeaponKey, number>>
  /**
   * Per member, the weapons its builds use (the search picks among them), whatever the weapon
   * list; absent: the search chooses among the list's
   */
  lockedWeapons?: Partial<Record<CharacterKey, TeamOptLockedWeapon[]>>
  /**
   * Per member, the artifact sets its builds use (4 pieces of one, or 2 + 2 of two), whatever the
   * set list; absent: the list's
   */
  lockedSets?: Partial<Record<CharacterKey, ArtifactSetKey[]>>
  /** Per member, the main stats its builds keep to, by slot; absent: the search chooses */
  lockedMains?: Partial<Record<CharacterKey, TeamOptLockedMains>>
  /**
   * Per member, its signature weapon (gi/consts `signatureWeapons`): its builds use it at this
   * refinement (1–5, over `lockedWeapons`), or never (0). A team's own: a KQM version's choice,
   * not shared with its family.
   */
  signature?: Partial<Record<CharacterKey, number>>
  /**
   * juanlab: a KQM version's own choice, not shared with its family: the members it shares with
   * its original (same character, constellation and signature choice) keep the builds of the
   * original's saved run, and only the others are searched
   */
  keepTeammates?: boolean
  /** Artifact sets left out of the choice */
  excludedSets?: ArtifactSetKey[]
  /**
   * Energy weapons: per weapon and per member, how much lower the member's Energy Recharge
   * requirement may be while someone in the team wields it (percent points; 0 counts too, over the
   * values set on the inventory's copies)
   */
  weaponEnergy?: Partial<
    Record<WeaponKey, Partial<Record<CharacterKey, number>>>
  >
  /**
   * Weapon and set effects per member, over its own conditionals and the rule-based ones: the
   * state at each path (`''`: off)
   */
  passives?: Partial<
    Record<CharacterKey, Record<string, Record<string, string>>>
  >
}

export const defaultTeamOptKqm: TeamOptKqm = { refinement5: 1, refinement4: 5 }

/** A saved standard: a named one, or Custom's (its rolls, or the full one) */
export const kqmStandardValue = (value: unknown) =>
  allKqmStandardKeys.includes(value as KqmStandardKey)
    ? (value as KqmStandardKey)
    : kqmCustomValue(value)

/**
 * A standard saved before the tiers, as its number of placed rolls: the presets (20 KQM
 * Standards, 25 Good, 30 Great, 40 Top) as they were named, any other number as Custom's (within
 * its range)
 */
export function kqmStandardFromRolls(
  rolls: unknown
): KqmStandardKey | number | undefined {
  if (typeof rolls !== 'number' || !Number.isFinite(rolls)) return undefined
  const preset = (
    { 20: 'kqms', 25: 'good', 30: 'great', 40: 'top' } as Record<
      number,
      KqmStandardKey
    >
  )[rolls]
  return (
    preset ??
    Math.min(
      kqmCustomRollRange.max,
      Math.max(kqmCustomRollRange.min, Math.round(rolls))
    )
  )
}

export function initTeamOpt(): TeamOpt {
  return {
    attacks: {},
    keep: [],
    useOtherChars: false,
    useExcludedArts: false,
    excludedArts: [],
    levelLow: defaultOptArtifactLevel,
    levelHigh: defaultOptArtifactLevel,
    assumeMaxMain: false,
    optimizeWeapons: false,
    excludedWeapons: [],
    weaponEnergy: {},
  }
}

export function initTeamOptAttack(path: string[], hits = 1): TeamOptAttack {
  return { path, hits, hitMode: 'avgHit' }
}
