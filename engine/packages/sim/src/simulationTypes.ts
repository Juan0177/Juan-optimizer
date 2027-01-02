import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { UnledCharge } from './chargedAttacks'
import type { FrameTrace } from './frameTrace'
import type { RotationAction } from './parse'
import type { Press } from './playerSkill'
import type {
  ActionVariant,
  HitElement,
  SimBuffWindow,
  SimContext,
  SimCountedBuff,
  SimHit,
  SimResourceWindow,
} from './types'
import { FPS } from './types'

export const MELEE: string[] = ['sword', 'claymore', 'polearm']

export interface RotationReactions {
  /** Called for every hit in time order, after the kits' `onHit`: may add reaction hits */
  onHit(ctx: SimContext, hit: SimHit): void
  radianceAt?: (t: number) => 'conduct' | 'swirl' | undefined
  stellarSwirlAt?: (t: number) => boolean
  /** Keeps a Polestar Field up until `until`, starting one when none is */
  holdPolestarField?: (ctx: SimContext, until: number) => void
  absorbAt?: (
    t: number,
    priority?: readonly HitElement[]
  ) => HitElement | undefined
  /** Read-only check for an enemy aura at `t` (pyro, hydro, electro, cryo, dendro, quicken, frozen, burning) */
  hasAuraAt?: (t: number, element: string) => boolean
  moondriftsAt?: (t: number) => number
  burningAt?: (t: number) => boolean
  /** The frames the enemy stays frozen from `t` if nothing else ends it, 0 when it is not */
  frozenFor?: (t: number) => number
  dewAt?: (t: number) => number
  dewWaitAt?: (t: number) => number
  consumeDewAt?: (t: number, amount: number) => number
  addMoonridgeDew?: () => void
  /** Verdant Dew accrues `rate` times faster from `from` until `until` */
  boostDew?: (from: number, until: number, rate: number) => void
  endDewBoost?: (now: number) => void
  /** Bursts every live Dendro Core */
  ruptureCores?: (ctx: SimContext) => void
  suppressCores?: (now: number, duration: number) => number
  /** A Bloom away from the enemy's aura: its reaction and its Dendro Core */
  bloom?: (ctx: SimContext, owner: CharacterKey) => void
  triggerForcedHarmony?: (
    ctx: SimContext,
    owner: CharacterKey,
    emitSync?: (hit: SimHit) => void
  ) => void
}

export interface SimulationResult {
  /** Independent complete runs; hits/actions above describe the first sample. */
  samples?: { probability: number; result: SimulationResult }[]
  /** A Sacrificial weapon had a chance to reset a Skill in one of the samples (random kits') */
  resetsCame?: true
  /** The steady-state rotation's hits (the middle of three back-to-back runs), in time order */
  hits: SimHit[]
  /** The extra hits its members' candidate gear would deal (`SimHit.tried`), in no order */
  tried?: SimHit[]
  /** Its length, frames */
  frames: number
  /** Start frame of the kept rotation (hits' `t` are absolute) */
  start: number
  /**
   * The kept rotations' start frames, when several are kept (`keep` 'last2' or 'all'): the last
   * ends at `start + frames`. See `lastRotation`.
   */
  rotationStarts?: number[]
  /** How long the members' particles travel, where a player set it (`FrameData`) */
  particleTravel?: ParticleTravel
  /** Every played rotation's length, frames: the first from a fresh start, nothing waited for */
  rotationFrames?: number[]
  buffWindows: SimBuffWindow[]
  countedBuffs: SimCountedBuff[]
  /** Buffs only the rotation turns on (`KitModel.simOnlyBuffs`): off where it doesn't */
  simOnlyBuffs?: { owner: CharacterKey; path: string[] }[]
  /** Each member's Nightsoul's Blessing, on the field or off (its kit's own state), in frames */
  nightsoulSpans?: { characterKey: CharacterKey; start: number; end: number }[]
  /** The kits' resources over the kept rotation (`SimContext.resource`), for the timeline only */
  resources?: SimResourceWindow[]
  /**
   * The enemy's auras over the kept rotation (with `auraTimeline`): from each frame, the auras
   * there (by aura, their durability) until the next entry
   */
  auras?: { t: number; auras: Record<string, number> }[]
  /** Its hits that applied their element through their ICD (with `auraTimeline`), reacting or not */
  applications?: {
    t: number
    characterKey: CharacterKey
    label: string
    element: HitElement
    durability: number
  }[]
  /** Character-clock pauses across all passes, including before the retained interval. */
  hitlagEvents?: Pick<
    SimHit,
    'characterKey' | 't' | 'animationPause' | 'enemyAnimationPause'
  >[]
  notes: string[]
  warnings: string[]
  /**
   * A whole play's (`keep: 'play'`) warnings of actions that failed: their index in `warnings` and
   * the rotation they failed in (-1: an opener before the loops), so `keptRotations` can cut it
   */
  failedAt?: { warning: number; rotation: number }[]
  /** Its Charged Attacks without the Normal Attack they have to follow, by where they are written */
  unledCharges?: UnledCharge[]
  /** Members without a kit model: their actions were skipped */
  unsupported: CharacterKey[]
  /** The kept rotation's actions: who, which, when it started (frame) and how long it took */
  actions: {
    characterKey: CharacterKey
    text: string
    start: number
    frames: number
    /** Position in the written rotation (its actions in order; absent for automatic entries) */
    index?: number
    /** Position in the opener (its actions in order), for the opener's own actions */
    openerIndex?: number
    /** The kit's own frame count, before a `frameOverrides` edit */
    defaultFrames?: number
    /** Its frame-data key (`actionFrameKey`, with the version its kit played) */
    frameKey?: string
    trace?: FrameTrace
    /** The version its kit played (a mode or stance's), if not the ordinary one */
    variant?: ActionVariant
    /** From an optional action ("E?", "Q?", "Q/N3", "EQ/E") */
    optional?: true
    /** Written for every Nth rotation ("Q[every=2]") */
    every?: number
    /** The frames an optional one could still have been waited for ("Q?1"), its cooldown over */
    patience?: number
    /** A Burst played as another action's fallback ("tE/Q", "E?/Q") */
    fallback?: true
    /** A Skill used again while a Burst waited for Energy (`SimulationRequest.energySkills`) */
    energySkill?: true
    /** A dash nobody wrote: Archaic Petra's wearer picks up a Crystallize shard before it leaves */
    shardDash?: true
    /** A written wait: what the member is still doing in it (its kit's `waitDuring`) */
    during?: string
    /** A written interval outside Mizuki’s Dreamdrifter cloud range. */
    outOfRange?: true
    /** Frames the player pressed it after it could start (`SimulationRequest.playerSkill`) */
    late?: number
    /** Why: how it had to be pressed */
    press?: Press
    /** Of `late`: how much longer than it had to be the button was held */
    held?: number
  }[]
  /** The kept rotation's written waits (W1.5), in the same form as `actions` */
  waits?: SimulationResult['actions']
  /**
   * The kept rotation's Skill uses: each time a member's Skill cooldown starts (frame), held or
   * pressed (what an ER calculator counts as a use: Durin's recast is not one)
   */
  skillUses?: { characterKey: CharacterKey; t: number; hold: boolean }[]
  /** Each optional Skill the writer tried, including skips at the end of a loop. */
  optionalSkills?: {
    characterKey: CharacterKey
    text: string
    t: number
    rotationStart: number
    played: boolean
  }[]
  /**
   * Optional full Bursts in the kept span that were skipped (not ready, or left out by
   * `everyNthBursts`): lets `energyFromRotation` tell a cooldown-skipped `Q?` apart from one
   * that fired every rotation.
   */
  skippedOptionalBursts?: {
    characterKey: CharacterKey
    t: number
    /** Left out by `everyNthBursts` (not skipped for cooldown) */
    cadence?: true
    /** Skipped in the opener (not in the written rotation's repeats) */
    opener?: true
  }[]
  /**
   * The kept rotation's swaps: who to whom, when the swap began (frame), how long it took (the
   * swap time) and how long it first waited for the 1 s swap cooldown
   */
  swaps?: {
    from: CharacterKey
    to: CharacterKey
    start: number
    frames: number
    cooldown: number
    /** A kit's own swap (Chiori's Tapestry) */
    forced?: boolean
    /** Frames the player pressed it after it could start (`SimulationRequest.playerSkill`) */
    late?: number
    press?: Press
  }[]
  /**
   * What the player left out for being late (`SimulationRequest.playerSkill`), by a member's time on
   * the field: what was written for a stance that was over by then (`stance`), or a Skill back on
   * cooldown. `hits`: a string's first ones were played, its last ones left out ("N4→N3")
   */
  leftOut?: {
    characterKey: CharacterKey
    stance?: string
    actions: {
      text: string
      index?: number
      openerIndex?: number
      hits?: number
    }[]
    /** When the first of them was to be pressed, and in which played rotation (-1: the opener) */
    t: number
    rotation: number
  }[]
  /**
   * Time spent waiting for an action (or a swap) to be ready, in the kept rotations, frames: by
   * what waited (`<member> <action>`, or `swap <member>`); a rotation that cannot keep its pace
   * shows here
   */
  stalls?: Record<string, number>
  /**
   * The same waits one by one: what waited, from which frame, for how long (`energy`: a Burst
   * waiting for its Energy, `SimulationRequest.energyWaits`; `stamina`: for enough Stamina)
   */
  stallSpans?: {
    label: string
    t: number
    frames: number
    energy?: true
    stamina?: true
  }[]
  /** Each member's actions' own frame data (before `frameData` edits), by `actionFrameKey` */
  actionData?: Partial<
    Record<
      CharacterKey,
      Record<
        string,
        {
          frames: number
          framesInto: Partial<Record<FrameKind, number>>
          /** The action (for a version's row: its button) */
          action?: Pick<RotationAction, 'kind' | 'count' | 'hold' | 'text'>
          /** The version, for a mode or stance's own version of the action */
          variant?: ActionVariant
        }
      >
    >
  >
}

/** The action kinds an action can cancel into (and `swap`: the next action is another member's) */
export type FrameKind = RotationAction['kind'] | 'swap'

/**
 * A player's edit to a character's frame data for one action (see `actionFrameKey`): its length,
 * its cancels into the next action, and a delay added to each of its hits.
 */
export interface ActionFrameEdit {
  /** Its length; its own cancels shift by the same amount */
  frames?: number
  framesInto?: Partial<Record<FrameKind, number>>
  hitDelay?: number
  /**
   * Flight time from release for direct projectiles with a known travel time; in a member's
   * `PARTICLE_ROW`, its particles' from the hit that makes them.
   */
  travel?: number
  /** Normal string pauses by swing and damage instance (zero-based). */
  hitlag?: Record<string, number>
}

export type FrameData = Partial<
  Record<CharacterKey, Record<string, ActionFrameEdit>>
>

/** The row of a member's frame data that is no action's: how long the particles it makes travel */
export const PARTICLE_ROW = 'particles'

/** Frames from the hit that makes a member's particles to their arrival, where a player set them */
export type ParticleTravel = Partial<Record<CharacterKey, number>>

/** The members' set particle times in their frame data (undefined: none is set) */
export function particleTravel(data: FrameData): ParticleTravel | undefined {
  const set = Object.entries(data).flatMap(([member, rows]) => {
    const frames = rows?.[PARTICLE_ROW]?.travel
    return frames === undefined ? [] : [[member, frames]]
  })
  return set.length ? Object.fromEntries(set) : undefined
}

/** How long an optional action is waited for ("Q?1"), frames */
export const patienceFrames = ({ patience }: RotationAction) =>
  Math.round((patience ?? 0) * FPS)

/**
 * The frame-data key of an action: skill / skillHold / burst / normal1…normal6 / charged / …, and
 * `<key>@<version>` for a mode or stance's version of it (`skill@stride`)
 */
export const actionFrameKey = (
  a: RotationAction,
  variant?: Pick<ActionVariant, 'key'>
) =>
  (a.kind === 'skill'
    ? a.hold
      ? 'skillHold'
      : 'skill'
    : a.kind === 'normal'
      ? `normal${a.count ?? 1}`
      : a.kind) + (variant ? `@${variant.key}` : '')
