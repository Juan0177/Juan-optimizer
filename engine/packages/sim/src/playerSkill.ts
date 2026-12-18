import type { RotationAction } from './parse'

/** How a rotation is played: every input on its earliest frame (Pro), or later as people play */
export const PLAYER_SKILLS = ['pro', 'normal', 'casual'] as const
export type PlayerSkill = (typeof PLAYER_SKILLS)[number]

/**
 * What a player's input follows: the same button again, another button, a weave back to the
 * button before it (N E N E, the hard part of a rotation), the swap button, a new member's first
 * action, the field coming back after a Burst, or a cooldown or gauge they watch
 */
export const INPUT_MOMENTS = [
  'repeat',
  'switch',
  'weave',
  'swap',
  'afterSwap',
  'afterBurst',
  'cue',
] as const
export type InputMoment = (typeof INPUT_MOMENTS)[number]

/**
 * Frames past the earliest one, by moment. Pressing one button again costs every player about
 * the same; weaving two buttons is what separates them. A Danica on-field team, weaving her
 * Normal Attacks and Will to Purge: 19.2 s frame-perfect, 20.3 s Normal, 21.3 s Casual (played in
 * about 21 s); a Neuvillette team pressing one button again and again: 24.8, 25.4, 25.6 s.
 */
export const PLAYER_LATENESS: Record<
  Exclude<PlayerSkill, 'pro'>,
  Record<InputMoment, number> & { hold: number }
> = {
  normal: {
    repeat: 0,
    switch: 2,
    weave: 6,
    swap: 4,
    afterSwap: 2,
    afterBurst: 5,
    cue: 5,
    hold: 2,
  },
  casual: {
    repeat: 0,
    switch: 3,
    weave: 16,
    swap: 5,
    afterSwap: 2,
    afterBurst: 6,
    cue: 6,
    hold: 3,
  },
}

/** The member's own inputs before this one: the last, and the one before it */
export interface PreviousInput {
  kind: RotationAction['kind']
  before?: RotationAction['kind']
}

const button = (kind: RotationAction['kind'] | undefined) =>
  kind === 'charged' || kind === 'plunge' ? 'normal' : kind

/** The moment of an action's input, after the member's own inputs before it */
export function inputMoment(
  action: RotationAction,
  previous: PreviousInput | undefined,
  {
    swappedIn,
    waited,
    cue,
  }: { swappedIn: boolean; waited: boolean; cue: boolean }
): InputMoment {
  if (waited) return 'cue'
  if (previous?.kind === 'burst') return 'afterBurst'
  if (swappedIn || !previous) return 'afterSwap'
  const now = button(action.kind)
  if (now === button(previous.kind)) return 'repeat'
  if (now === button(previous.before)) return 'weave'
  return cue ? 'cue' : 'switch'
}

/** Frames a player at `skill` presses late at `moment` (a held input held longer too) */
export function inputLateness(
  skill: PlayerSkill | undefined,
  moment: InputMoment,
  hold = false
) {
  if (!skill || skill === 'pro') return 0
  const late = PLAYER_LATENESS[skill]
  return late[moment] + (hold ? late.hold : 0)
}

/** Frames a swap is pressed late: after the member's Burst, once its cutscene is over */
export const swapLateness = (
  skill: PlayerSkill | undefined,
  previous: RotationAction['kind'] | undefined
) => inputLateness(skill, previous === 'burst' ? 'afterBurst' : 'swap')

/**
 * Frames an action is pressed late. `cue`: whether it is a mode's or a gauge's own version, which
 * a player waits to see before pressing (Danica's Will to Purge after a Normal Attack)
 */
export function actionLateness(
  skill: PlayerSkill | undefined,
  action: RotationAction,
  previous: PreviousInput | undefined,
  flags: { swappedIn: boolean; waited: boolean; cue: () => boolean }
) {
  if (!skill || skill === 'pro') return 0
  const cue =
    action.kind !== 'normal' &&
    button(action.kind) !== button(previous?.kind) &&
    flags.cue()
  return inputLateness(
    skill,
    inputMoment(action, previous, { ...flags, cue }),
    !!action.hold
  )
}
