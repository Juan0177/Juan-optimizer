import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import type { StygianPhaseKey, StygianRes } from './stygianBosses'

/**
 * How long a team takes to defeat a Stygian Onslaught boss, its fight's mechanics counted where
 * they are known (this season's bosses: stygian.moe's mechanics guide and the Fandom wiki), else
 * its HP ÷ the team's DPS. An estimate: the team's rotation repeated, its damage per element
 * rescaled to each phase's RES (after the team's own shred), its element applications from the
 * written rotation (gcsim's ICD).
 */

/** What the team brings to the fight */
export interface FightTeam {
  /** Damage per second by element, against the enemy as set (`baseRes`) */
  dps: Partial<Record<ElementWithPhyKey, number>>
  /** That enemy's RES (fractions: 0.1 for 10%; immune: Infinity) */
  baseRes: Record<ElementWithPhyKey, number>
  /** Its RES after the team's shred (what the damage was computed with) */
  effRes: Record<ElementWithPhyKey, number>
  /** Gauge units applied per second, by element (ICD counted); absent: no written rotation */
  gauge?: Partial<Record<ElementWithPhyKey, number>>
  /** Its Electro hits per second, by kind (Wavebinder's Courage); absent: not known */
  electroHits?: ElectroHits
  /** The share of its damage that is Stellar Glimmer DMG (Stellar-Conduct or -Swirl) */
  stellarShare?: number
  /**
   * Its DPS by element (against `baseRes`, as `dps`) with the Moongecko's Radiant Cocoon on every
   * member: −100% CRIT Rate, −50% DMG Bonus. Absent: not computed (its own DPS counted)
   */
  cocooned?: Partial<Record<ElementWithPhyKey, number>>
  /** …and with Disentangled on every member: +15% CRIT Rate, +50% DMG Bonus */
  disentangled?: Partial<Record<ElementWithPhyKey, number>>
  /**
   * Seconds its written rotation takes to break the Moongecko's Moonstone Anchor ward (`wardTime`):
   * Infinity, never; absent: not known
   */
  wardSeconds?: number
  /** Whether a member heals the party (its kit heals): it breaks out of the Radiant Cocoon */
  healer?: boolean
  /**
   * Its first rotation from no energy (Stygian Onslaught starts at none): its DPS by element
   * without Bursts (against `baseRes`), for its first `seconds`
   */
  opening?: {
    dps: Partial<Record<ElementWithPhyKey, number>>
    seconds: number
  }
  /**
   * When its damage lands: one rotation's hits (seconds into it, damage against `baseRes`) and
   * the damage of attacks with no timed hit, per second; the opening's too. Absent: no written
   * rotation played
   */
  damageTimes?: {
    rotation: DamageTimes
    opening?: DamageTimes
  }
  /** Its written rotation, looped: when it has Radiance on the enemy, Nightsoul's Blessing, Cryo hits */
  cycle?: FightCycle
  /**
   * Its first rotation as played from the fight's start, before `cycle` repeats: from no energy, and
   * with full energy
   */
  firstCycle?: { empty?: FightCycle; full?: FightCycle }
  /** Its best party shield, from its members' kits (when no `cycle`); absent: none */
  shielder?: FightShield
  /** Its members can have Grand Accord */
  accord?: boolean
  /** Its reactions per second, by reaction (the written rotation's) */
  reactions?: Partial<Record<string, number>>
  /** Its Cryo DMG instances per second, from the attacks entered (when no `cycle`) */
  cryoRate?: number
  /**
   * Its damaging hits per second, from the attacks entered: Cryo Stellar Glimmer DMG, other Cryo
   * DMG, and the rest (the Chimeric Shellspinner's Rage)
   */
  hitRates?: { cryoStellar: number; cryo: number; other: number }
  /**
   * Gauge units per second by element, estimated from the attacks entered (no written rotation:
   * every 3rd hit of an element applying 1U, as the standard ICD lets it)
   */
  estimatedGauge?: Partial<Record<ElementWithPhyKey, number>>
}

/**
 * One written rotation, looped from the fight's start (seconds from the rotation's start): when the
 * enemy has Radiance: Stellar Glimmer, when the active member is in Nightsoul's Blessing, and its
 * Cryo DMG instances
 */
export interface FightCycle {
  seconds: number
  radiance: [number, number][]
  nightsoul: [number, number][]
  /** Any member's Nightsoul's Blessing, on the field or off; and each member's entries into it */
  anyNightsoul?: [number, number][]
  nightsoulEntries?: number[]
  /** [seconds, instances] */
  cryoHits: [number, number][]
  /** Its Pyro and Electro Swirls: [seconds, element, the durability each spreads around the enemy] */
  swirls?: [number, 'pyro' | 'electro', number][]
  /** The first rotation from no Energy, before the loop: its length and Swirls */
  opening?: Pick<FightCycle, 'seconds' | 'swirls'>
  /** The active member behind any shield, and behind a Geo or Electro one */
  shields?: { any: [number, number][]; geoElectro: [number, number][] }
  /** When an Enlightened member's DMG lands with Grand Accord up */
  accordHits?: number[]
}

/** A party shield as some bosses' attacks tell them apart */
export type FightShield = 'geoElectro' | 'other'

/** A played rotation's damage over its time (`FightTeam.damageTimes`) */
export interface DamageTimes {
  seconds: number
  /** [seconds into the rotation, damage] */
  hits: [number, number][]
  /** Damage per second not tied to a hit (spread over the rotation) */
  spread: number
}

/**
 * How the team plays a boss's mechanics where the fight cannot tell (`Team.fightSettings`): the
 * Moongecko's ward and cocoon
 */
export interface FightSettings {
  /** Seconds to break the Moonstone Anchor's ward (over `MOONGECKO.window`: not in time) */
  wardSeconds?: number
  /** Seconds after each Radiant Cocoon until the team is healed to full; below 0: never */
  healSeconds?: number
  /** The fight starts with full energy (default: none, as Stygian Onslaught does) */
  fullEnergy?: boolean
  /** Whether the monster a boss summons is defeated in time (absent: as the rotation has it) */
  summonDefeated?: boolean
  /** The shield up as a boss's big attack lands (absent: the rotation's) */
  blastShield?: FightShield | 'none'
  /** How many of its attacks land each time a boss heals from them (absent: assumed) */
  hitsTaken?: number
}

/** Electro hits per second, by what each takes off Wavebinder's Courage */
export interface ElectroHits {
  /** Stellar Glimmer (Stellar-Conduct) Electro DMG */
  stellar: number
  /** The element units the other Electro hits apply, in whole units (1U: 25 durability) */
  units: number
  /** The other Electro hits that apply no element (under ICD, or none to apply) */
  plain: number
  /**
   * Estimated from the attacks entered (no written rotation): every 3rd of the other hits applies
   * 1U (the standard ICD)
   */
  estimated?: boolean
}

/** A part of the estimate, for its breakdown */
export type FightPart =
  | { key: 'phase'; phase: StygianPhaseKey; seconds: number }
  | {
      key: 'valiant'
      count: number
      seconds: number
      /** Courage the team's Electro hits take per second in it (its own 15/s aside) */
      courage?: number
      /** Its Stellar Glimmer Electro hits per second */
      stellar?: number
    }
  | { key: 'backlash'; count: number; hp: number }
  /** Wavebinder's drinks under Radiance: Stellar Glimmer (540 Courage, not enough on its own) */
  | { key: 'radianceDrinks'; count: number }
  | { key: 'horns'; count: number; seconds: number; removal: number }
  | { key: 'hornsBreak'; count: number; hp: number }
  /** An enemy set by hand: its HP ÷ the team's DPS */
  | { key: 'custom'; dps: number; seconds: number }
  /**
   * The Moongecko's Vagrant Reverberations: their number, how long its ward held each (`seconds`)
   * and how many were broken in time
   */
  | { key: 'anchors'; count: number; seconds: number; broken: number }
  /** Its wards broken: what they took off it (70% of the Geo DMG the Anchor took, 10% of the rest) */
  | { key: 'wardBreak'; count: number; hp: number; capped: number }
  /** Its Radiant Cocoons: how long the team spent in them; `healed`: seconds to heal out */
  | { key: 'cocoon'; count: number; seconds: number; healed?: number }
  /** Disentangled: how long the team had it */
  | { key: 'disentangled'; seconds: number }
  /**
   * The Overseer Device's Sweeper Modes: their number, their time in all, and of it how long it was
   * stopped (Flow Momentum at 10 or less) and in Forced Counterstrike
   */
  | {
      key: 'sweeper'
      count: number
      seconds: number
      stopped: number
      counterstrike: number
      /** The team's Cryo DMG instances per second */
      cryo: number
    }
  /** The Domovoy Sculptor's sculptures: cast, and turned into statues by Radiance (their blasts' HP) */
  | { key: 'sculptures'; count: number; interrupted: number; hp: number }
  /** The Guardian Blade's Ice Coffins: their number, how many broken and how many as shields */
  | {
      key: 'coffins'
      count: number
      broken: number
      shields: number
      /** How long each held, on average */
      seconds: number
    }
  /** …broken: the HP they took off it (10% each, more for a shield's backlash) */
  | { key: 'coffinBreak'; count: number; hp: number }
  /** …not broken: the HP it got back */
  | { key: 'coffinHeal'; count: number; hp: number }
  /** The Winged Lion's Electro Wards: their number, broken, each's time, the team's wear on them */
  | {
      key: 'electroWards'
      count: number
      broken: number
      seconds: number
      /** Durability the team's reactions take off per second (of 1000) */
      rate: number
      /** Shockwaves turned on it by Radiance (400 each) */
      backfires: number
    }
  /**
   * The Glacial Wolf's Ancestral Wolf Spirits: their number, how many wards the team's Swirls broke
   * and each's time on average
   */
  | { key: 'spiritWards'; count: number; broken: number; seconds: number }
  /** A ward or shield broken: its backlash in all, the share of what it took and its cap */
  | {
      key: 'wardBacklash'
      count: number
      hp: number
      ratio: number
      cap: number
    }
  /** Paralyzed: how often, how long in all */
  | { key: 'paralysis'; count: number; seconds: number }
  /** The Winged Lion's vortices: their number, and how many failed */
  | { key: 'vortex'; count: number; failed: number }
  /** Lysis Shears' Adaptive Countermeasures: filled after `seconds`, Nightsoul's Blessing's share */
  | { key: 'countermeasures'; seconds: number | undefined; nightsoul: number }
  /** …its cannon interrupted: the HP it lost (15%) */
  | { key: 'cannon'; hp: number }
  /**
   * The Chimeric Shellspinner's spins: their number, how many Radiance interrupted (the HP their
   * backlash took), and its Rage per second from the team's hits
   */
  | {
      key: 'spins'
      count: number
      interrupted: number
      hp: number
      rage: number
    }
  /** A monster it summons: whether it was defeated, when it was revealed and gone, the HP that took */
  | {
      key: 'summon'
      defeated: boolean
      revealedAt?: number
      goneAt: number
      hp: number
    }
  /** Its big attack: how often, how often into a shield (Geo or Electro), the HP that took */
  | {
      key: 'showers'
      count: number
      shielded: number
      geoElectro: number
      hp: number
    }
  /** Its shield layers' states: their number, layers gained and broken, their time, the HP they cost */
  | {
      key: 'layers'
      count: number
      gained: number
      broken: number
      /** States entered under Radiance (2 layers fewer) */
      radiance: number
      seconds: number
      hp: number
    }
  /** What it healed in them: from its hits, and from its finishers */
  | {
      key: 'layerHeals'
      hits: number
      hitHp: number
      finishers: number
      finisherHp: number
    }

export type FightNote =
  | 'noRotation'
  | 'electroEstimated'
  | 'electroStun'
  | 'sip'
  | 'noHornRemoval'
  | 'crabs'
  /** The Moongecko's ward time: the written rotation's hits (poise known or assumed) */
  | 'wardEstimated'
  /** …neither set nor known from a written rotation: assumed */
  | 'wardAssumed'
  /** …set by hand */
  | 'wardSet'
  /** No healer: the team stays in its Radiant Cocoon until the next Anchor */
  | 'noHealer'
  /** The team's DPS in its cocoon and Disentangled not computed (its own counted) */
  | 'cocoonApprox'
  /** Its first rotation counted without Bursts: the fight starts with no energy */
  | 'opening'
  | 'mechanics'
  /** Its transforms' and switches' lengths are estimates (not in the game files) */
  | 'transitionsEstimated'
  /** No written rotation: its Cryo hits from the attacks entered, spread evenly; Nightsoul's Blessing not known */
  | 'cryoEstimated'
  /** No written rotation: Radiance taken to be up throughout (the team deals Stellar Glimmer DMG) */
  | 'radianceAssumed'
  /** No written rotation: its element applications estimated from the attacks entered */
  | 'gaugeEstimated'
  /** The window in which Radiance counts is an estimate */
  | 'windowEstimated'
  /** Its flights are estimates (ranged hits counted in full) */
  | 'flightEstimated'
  /** Lysis Shears' mechanisms: the climb to break them is an estimate */
  | 'mechanismsEstimated'
  /** Nightsoul's Blessing not known (no written rotation): its countermeasures fill on their own */
  | 'noNightsoul'
  /** When it summons and unleashes its big attack: estimates */
  | 'attacksEstimated'
  /** No written rotation: when Grand Accord is up is assumed */
  | 'accordAssumed'
  /** No Grand Accord on what it summons */
  | 'noAccord'
  /** No written rotation: a shield taken to be up as long as a member's kit gives one */
  | 'shieldAssumed'
  /** No shield up as its big attack lands */
  | 'noShield'
  /** How many of its attacks land is assumed */
  | 'hitsAssumed'
  /** How long its finisher takes: an estimate */
  | 'finisherEstimated'
  /** How the team plays it, as set in the enemy box */
  | 'playSet'

/** A stretch of the fight in one state: its HP (fractions of its Max HP) from start to end */
export interface FightSegment {
  start: number
  end: number
  /**
   * Its state: one of its phases, its horns on (the Emperor) or its drink (Wavebinder); the
   * Moongecko's leap (out of reach), its ward up, the team in its Radiant Cocoon (all RES: after a
   * ward not broken) or Disentangled
   */
  state:
    | StygianPhaseKey
    | 'horns'
    | 'drinking'
    | 'leap'
    | 'ward'
    | 'cocooned'
    | 'enhancedCocoon'
    | 'disentangled'
    | 'warded'
    | 'barrier'
    | 'airborne'
    | 'cannon'
    | 'spinning'
    | 'summoned'
    | 'summonRevealed'
    | 'layered'
  hpStart: number
  hpEnd: number
  /** The team's DPS against it here (a shield state: what its shield takes) */
  dps?: number
  /** What its damage is dealt at, when no phase's RES (what it summoned) */
  res?: StygianRes
  /** Its meter from start to end (linear): Wavebinder's Courage, the Emperor's horn gauge */
  meterStart?: number
  meterEnd?: number
  /** A shield state: the share of what its shield takes that comes back as backlash (uncapped) */
  backlashRatio?: number
  /** …its cap (a fraction of its Max HP; absent: Wavebinder's 15%) */
  backlashCap?: number
  /**
   * A shield state: what its shield took before this stretch (the Moongecko's ward: its earlier
   * stretches in the same Anchor), and its backlash so far
   */
  absorbedBefore?: number
  backlashBefore?: number
}

/** A moment that takes HP off at once (fractions of its Max HP); the Anchor's blast: none */
export interface FightEvent {
  t: number
  kind:
    | 'backlash'
    | 'hornsBreak'
    | 'wardBreak'
    | 'blast'
    | 'statue'
    | 'hpLoss'
    | 'heal'
    | 'summonDefeated'
    | 'showerShield'
    | 'layersCost'
    | 'layerBroken'
    | 'hitHeal'
    | 'finisherHeal'
  /** HP taken off (a heal: negative) */
  hp: number
}

export interface FightEstimate {
  /** Seconds to defeat it; undefined: not within `FIGHT_LIMIT` */
  seconds: number | undefined
  parts: FightPart[]
  /** The fight over time (as far as `FIGHT_LIMIT`), and its meter if it has one */
  timeline: {
    segments: FightSegment[]
    events: FightEvent[]
    meter?: {
      key:
        | 'courage'
        | 'hornGauge'
        | 'ward'
        | 'momentum'
        | 'stacks'
        | 'wardGauge'
        | 'progress'
        | 'rage'
        | 'summonHp'
        | 'layers'
      max: number
    }
  }
  /** What it does not count */
  notes: FightNote[]
  /** Whether the boss's mechanics are modelled (else: HP ÷ DPS) */
  modelled: boolean
}
