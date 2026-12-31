import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { AIMED_CHARGE, kitFramesInto } from './kits/common'
import type { RotationAction } from './parse'
import type { ActionResult, KitModel } from './types'
import { FPS } from './types'

/** How a rotation is played: every input on its earliest frame (Pro), or later as people press it */
export const PLAYER_SKILLS = ['pro', 'normal', 'casual'] as const
export type PlayerSkill = (typeof PLAYER_SKILLS)[number]
/** To raise when Normal and Casual play otherwise: a rotation saved at one is played again once */
export const PLAYER_SKILL_VERSION = 3

/**
 * How a button has to be pressed, by what the game does with a press that comes too early
 * (library.keqingmains.com/combat-mechanics/frames, "Input and Buffer"):
 * - `kept`: it plays next, or the button is just held: an attack after the member's own action
 * - `tapped`: nothing, so it is tapped until it takes: a Skill, Burst, dash, jump or swap after
 *   anything but an attack, or greyed out until then (on cooldown, in a Charged Attack)
 * - `arriving`: nothing either, and the hand is still at the party buttons: the first after a swap
 * - `timed`: it cuts off the attack before it, whose hit is lost (or its plunge comes out low)
 * - `weaved`: timed, going back and forth between two buttons (N E N E): no time to watch each hit
 */
export type Press = 'kept' | 'tapped' | 'arriving' | 'timed' | 'weaved'

/** What a kit does while a button is held (`KitModel`) */
export interface HeldButtons<S> {
  /**
   * Its held Skill differs from a tap only in a state of its own (Nightsoul's Blessing): played
   * alone, the two look alike (`holdsSkill`)
   */
  heldSkill?: true
  /**
   * Its held Skill goes off as the button is let go, after this many frames at the least (none, or
   * unset: by itself, and holding on for a moment delays nothing)
   */
  skillLetGo?(state: S, action: RotationAction): number | undefined
  /**
   * Its Charged Attack goes off as the button is let go, charged after this many frames at `at`
   * (none: it plays by itself; unset: a bow's aimed shot)
   */
  chargeLetGo?(state: S, action: RotationAction, at: number): number | undefined
}

/** Frames a player's presses come after their earliest ones */
interface PressLateness {
  /** Half the time between two taps */
  tapped: number
  timed: number
  /** How much more it is a second into the attack: a longer wait is timed less exactly */
  timedPerSecond: number
  /** How much more it is weaving */
  weaved: number
  /** The hand's way between the party buttons and the others */
  reach: number
  /**
   * A charge or a held Skill let go of, by how long it takes: too early, it is a weak shot or a
   * pressed Skill; once it is full, its light shows (`most`)
   */
  letGo: { least: number; perFrame: number; most: number }
}

/**
 * Tapping: 10 or 8 times a second. Timed: KQM's frames page adds 10 for human error; practised
 * people are off by 6 % of the wait, 40 ms at least (Lee & Oulasvirta 2016). Weaved: Hu Tao's
 * combos leave 6 a dash where KQM's guide calls them consistent, 14 to 19 for the average player.
 * The hand: a thumb takes 0.35 s to 0.4 s across a phone, a finger half of that to a key next to
 * it. A charge: twice that 6 % late, not to let go too early. Normal's turns come out as those of
 * the 13 fights practised players recorded on lunaris.moe/runs, Ganyu's shots let go 13 late. After
 * a held Skill that goes off by itself (Shenhe's, Zhongli's, Anastasya's) their next press was in
 * time: Anastasya's needs its button for 45 frames, and she can't act for 10 more.
 */
const PLAYER_LATENESS: Record<Exclude<PlayerSkill, 'pro'>, PressLateness> = {
  normal: {
    tapped: 3,
    timed: 4,
    timedPerSecond: 2,
    weaved: 1,
    reach: 16,
    letGo: { least: 5, perFrame: 1 / 8, most: 15 },
  },
  casual: {
    tapped: 4,
    timed: 10,
    timedPerSecond: 0,
    weaved: 5,
    reach: 18,
    letGo: { least: 8, perFrame: 3 / 16, most: 22 },
  },
}

/** A swap at no ping: what ping adds runs down the game's swap cooldown, but not ours */
const SWAP_TAKES = 4
/** A longer wait is timed no less exactly: the animation shows when it ends */
const LONGEST_TIMED = 2 * FPS

const timedLate = (level: PressLateness, frames: number) =>
  level.timed +
  Math.round((Math.min(frames, LONGEST_TIMED) / FPS) * level.timedPerSecond)

/** How late each kind of press comes at a level, the least and the most, for people to read */
export function latenessRanges(
  skill: Exclude<PlayerSkill, 'pro'>,
  swapFrames: number
): Record<Press | 'letGo' | 'held', readonly [number, number]> {
  const level = PLAYER_LATENESS[skill]
  const most = timedLate(level, LONGEST_TIMED)
  const always = (frames: number) => [frames, frames] as const
  return {
    kept: always(0),
    tapped: always(level.tapped),
    arriving: always(Math.max(level.tapped, level.reach - swapFrames)),
    timed: [level.timed, most],
    weaved: [level.timed + level.weaved, most + level.weaved],
    letGo: [level.letGo.least, level.letGo.most],
    held: [0, level.letGo.most],
  }
}

export interface LatePress {
  late: number
  press: Press
  /** Of `late`: how much longer than it had to be the button was held */
  held?: number
}

type Kind = RotationAction['kind']

interface LastPress {
  actor: CharacterKey
  kind: Kind
  /** The other button they pressed before it */
  before?: Kind
  /** When the button went down: a string's last hit; a Charged Attack's, held since the attack */
  at: number
  /** The buttons that cut it off before its hit lands */
  cutBy: readonly Kind[]
  /** What follows it comes by the clock: after a written wait */
  counted?: true
  /** What follows it comes when the player said (a step's own frames) */
  told?: boolean
}

const CUT_NORMAL: readonly Kind[] = ['skill', 'burst', 'dash', 'jump', 'swap']
const CUT_CHARGED: readonly Kind[] = ['dash', 'jump']
const CUT_CHARGED_SWAP: readonly Kind[] = ['dash', 'jump', 'swap']

const buttonOf = (kind: Kind | undefined) =>
  kind === 'charged' || kind === 'plunge' ? 'normal' : kind

const letGoLate = ({ letGo }: PressLateness, charge: number) =>
  Math.round(
    Math.min(letGo.most, Math.max(letGo.least, charge * letGo.perFrame))
  )

/** How long what goes off as its button is let go charges, and whether it is an aimed shot */
function charging(
  kit: KitModel,
  state: unknown,
  action: RotationAction,
  at: number
): { charge?: number; aimed: boolean } {
  if (action.kind === 'skill' && action.hold)
    return { charge: kit.skillLetGo?.(state, action), aimed: false }
  if (action.kind !== 'charged') return { aimed: false }
  const bow = getCharStat(kit.characterKey).weaponType === 'bow'
  const charge = kit.chargeLetGo
    ? kit.chargeLetGo(state, action, at)
    : bow
      ? AIMED_CHARGE
      : undefined
  return { charge, aimed: bow && charge !== undefined }
}

function cutBy(kind: Kind, result: ActionResult, aimed: boolean) {
  if (kind === 'normal') return CUT_NORMAL
  if (kind !== 'charged' || aimed) return []
  // (the party is greyed out like Skill and Burst, unless a swap comes as early as a dash)
  return kitFramesInto(result, 'swap') <= kitFramesInto(result, 'dash')
    ? CUT_CHARGED_SWAP
    : CUT_CHARGED
}

/** The hands a rotation is played with: how late each of its presses comes (none at Pro) */
export function createPlayer(
  skill: PlayerSkill | undefined,
  swapFrames: number
) {
  if (!skill || skill === 'pro') return undefined
  const level = PLAYER_LATENESS[skill]
  let last: LastPress | undefined
  let swappedAt: number | undefined
  /** Whether the action pressed last is an aimed shot: as it was pressed, before it played */
  let aiming = false

  const timed = (frames: number) => timedLate(level, frames)

  function pressOf(
    action: RotationAction,
    own: LastPress | undefined,
    aimed: boolean,
    waited: boolean
  ): Press {
    const { kind } = action
    if (!own || waited) return 'tapped'
    if (own.counted) return 'timed'
    if (own.cutBy.includes(kind) || (kind === 'plunge' && own.kind === 'jump'))
      return own.before === buttonOf(kind) ? 'weaved' : 'timed'
    const kept =
      (kind === 'normal' || (kind === 'charged' && !aimed)) &&
      own.kind !== 'burst' &&
      own.kind !== 'jump'
    return kept ? 'kept' : 'tapped'
  }

  return {
    /**
     * The party button, which takes from `at` on (`waited`: not before; `cooling`: on its cooldown
     * until then)
     */
    swap(
      from: CharacterKey,
      at: number,
      { waited, cooling }: { waited: boolean; cooling: boolean }
    ): LatePress | undefined {
      const own = last?.actor === from ? last : undefined
      const press =
        !waited && !cooling && (own?.counted || own?.cutBy.includes('swap'))
          ? 'timed'
          : 'tapped'
      const since = own ? at - own.at : level.reach
      const tapped = cooling
        ? Math.max(0, level.tapped - Math.max(0, swapFrames - SWAP_TAKES))
        : level.tapped
      const late = own?.told
        ? 0
        : Math.max(
            press === 'timed' ? timed(since) : tapped,
            level.reach - since
          )
      swappedAt = at + late
      return late ? { late, press } : undefined
    },
    /**
     * An action's button, which takes from `at` on (`waited`: not before; `told`: its frames are
     * the player's own, what it is held for among them)
     */
    press(
      actor: CharacterKey,
      kit: KitModel,
      state: unknown,
      action: RotationAction,
      at: number,
      { waited, told }: { waited: boolean; told: boolean }
    ): LatePress | undefined {
      const own =
        swappedAt === undefined && last?.actor === actor ? last : undefined
      const { aimed, charge } = charging(kit, state, action, at)
      aiming = aimed
      const reach = swappedAt === undefined ? 0 : level.reach - (at - swappedAt)
      // (the fight begins with its first press)
      const isFirst = !last && swappedAt === undefined
      const press =
        own?.told || isFirst
          ? 'kept'
          : reach > level.tapped
            ? 'arriving'
            : pressOf(action, own, aimed, waited)
      swappedAt = undefined
      const since = own ? at - own.at : 0
      const held = told || charge === undefined ? 0 : letGoLate(level, charge)
      const late =
        held +
        {
          kept: 0,
          tapped: level.tapped,
          arriving: reach,
          timed: timed(since),
          weaved: timed(since) + level.weaved,
        }[press]
      return late ? { late, press, ...(held && { held }) } : undefined
    },
    /** What the action pressed at `at` did (`told`: its frames are the player's own) */
    pressed(
      actor: CharacterKey,
      action: RotationAction,
      result: ActionResult,
      at: number,
      told: boolean
    ) {
      const { count = 1, kind } = action
      const own = last?.actor === actor ? last : undefined
      const aimed = aiming
      const lastHit =
        result.normalStarts?.at(-1)?.offset ??
        (result.frames * (count - 1)) / count
      swappedAt = undefined
      last = {
        actor,
        kind,
        before:
          buttonOf(own?.kind) === buttonOf(kind) ? own?.before : own?.kind,
        at:
          kind === 'normal'
            ? at + lastHit
            : kind === 'charged' && own?.kind === 'normal' && !aimed
              ? own.at
              : at,
        cutBy: cutBy(kind, result, aimed),
        told,
      }
    },
    /** A written wait: what follows it comes by the clock */
    waits() {
      if (last) last = { ...last, counted: true }
    },
    /** The attack before it is over by now: after a walk, or a press that came to nothing */
    goesOn() {
      if (last) last = { ...last, cutBy: [] }
    },
  }
}
