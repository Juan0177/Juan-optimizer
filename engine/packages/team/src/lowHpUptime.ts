import type { FightEstimate } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptAttack } from '@genshin-optimizer/gi/db'

/** A conditional's state for an attack (its owner, path and value), as a run sets it */
export type RunAttackState = NonNullable<TeamOptAttack['states']>[number]

/**
 * Wolf's Gravestone: hits on an enemy under 30% HP give the party its ATK bonus for 12 s, once
 * every 30 s. Against an enemy with HP (a Stygian boss's, or HP set by hand) it is on for that
 * share of the fight, as an expected value: +ATK × uptime (damage grows with ATK in a straight line,
 * so that is the fight's average exactly).
 */
export const WOLFS_GRAVESTONE = {
  path: ['WolfsGravestone', 'WolfishTracker'],
  threshold: 0.3,
  duration: 12,
  cooldown: 30,
} as const

/**
 * When the enemy first falls under `threshold` of its Max HP (seconds into the fight). Its HP is
 * piecewise linear: a state can hold it flat (a ward) and an event take a step off at once.
 */
export function hpCrossing(
  estimate: Pick<FightEstimate, 'timeline'>,
  threshold: number
): number | undefined {
  const segments = [...estimate.timeline.segments].sort(
    (a, b) => a.start - b.start
  )
  for (const seg of segments) {
    if (seg.hpStart < threshold) return seg.start
    if (seg.hpEnd < threshold)
      return (
        seg.start +
        ((seg.hpStart - threshold) / (seg.hpStart - seg.hpEnd)) *
          (seg.end - seg.start)
      )
  }
  return undefined
}

export interface LowHpUptime {
  /** Its share of the fight, 0 to 1 */
  uptime: number
  /** The sheet's state for it: '' (off), '5' … '95' (percent), 'on' (all of it) */
  state: string
  /** Seconds the enemy is under the threshold, and the fight's length */
  below: number
  seconds: number
}

/** The sheet state for an uptime: the nearest 5%, '' at 0, 'on' at all of it */
export function uptimeState(uptime: number): string {
  const percent = Math.round(uptime * 20) * 5
  return percent >= 100 ? 'on' : percent <= 0 ? '' : `${percent}`
}

/**
 * Wolf's Gravestone's uptime over a fight: from when the enemy falls under 30% HP to its defeat,
 * 12 s of every 30 s. Undefined without a fight (no HP, or not defeated within the limit).
 */
export function wolfsGravestoneUptime(
  estimate: FightEstimate | undefined
): LowHpUptime | undefined {
  const seconds = estimate?.seconds
  if (!estimate || !seconds || seconds < 0 || !Number.isFinite(seconds))
    return undefined
  const { threshold, duration, cooldown } = WOLFS_GRAVESTONE
  const at = hpCrossing(estimate, threshold)
  const below = at === undefined ? 0 : Math.max(0, seconds - at)
  let on = 0
  for (let t = 0; t < below; t += cooldown) on += Math.min(duration, below - t)
  const uptime = Math.min(1, on / seconds)
  return { uptime, state: uptimeState(uptime), below, seconds }
}

/**
 * Bonuses while the enemy's HP is above or below a share of its Max HP (the game's text): their
 * conditional, its state when on all fight, and whose it is (a character's own; a set's: every
 * member's)
 */
export const ENEMY_HP_CONDITIONS: readonly {
  path: readonly [string, string]
  on: string
  threshold: number
  below: boolean
  character?: true
}[] = [
  { path: ['BraveHeart', 'hp'], on: '50', threshold: 0.5, below: false },
  {
    path: ['Albedo', 'p1EnemyHp'],
    on: 'belowHp',
    threshold: 0.5,
    below: true,
    character: true,
  },
  {
    path: ['Diluc', 'DilucC1'],
    on: 'on',
    threshold: 0.5,
    below: false,
    character: true,
  },
  {
    path: ['Eula', 'LightfallSwordC4'],
    on: 'on',
    threshold: 0.5,
    below: true,
    character: true,
  },
  {
    path: ['KamisatoAyato', 'c1OppHp'],
    on: 'on',
    threshold: 0.5,
    below: true,
    character: true,
  },
  {
    path: ['Razor', 'C2'],
    on: 'on',
    threshold: 0.3,
    below: true,
    character: true,
  },
  {
    path: ['Yanfei', 'c2EnemyHp'],
    on: 'on',
    threshold: 0.5,
    below: true,
    character: true,
  },
]

/**
 * The share of a fight the enemy's HP is below `threshold` of its Max HP (`below`), or above it.
 * Undefined without a fight (no HP, or not defeated within the limit).
 */
export function enemyHpShare(
  estimate: FightEstimate | undefined,
  threshold: number,
  below: boolean
): number | undefined {
  const seconds = estimate?.seconds
  if (!estimate || !seconds || seconds < 0 || !Number.isFinite(seconds))
    return undefined
  const at = Math.min(
    seconds,
    Math.max(0, hpCrossing(estimate, threshold) ?? seconds)
  )
  return (below ? seconds - at : at) / seconds
}

/**
 * Every attack's states for the enemy's HP over a fight: Wolf's Gravestone's uptime and the
 * bonuses above or below a share of its HP (as their share of the fight: '5%' … '95%', or their
 * own 'on' state). Undefined without a fight.
 */
export function enemyHpStates(
  members: readonly CharacterKey[],
  estimate: FightEstimate | undefined
): RunAttackState[] | undefined {
  const wolf = wolfsGravestoneUptime(estimate)
  if (!wolf) return undefined
  const states = wolfsGravestoneStates(members, wolf.state)
  for (const { path, on, threshold, below, character } of ENEMY_HP_CONDITIONS) {
    const share = enemyHpShare(estimate, threshold, below) ?? 0
    const percent = Math.round(share * 20) * 5
    const value = percent >= 100 ? on : percent <= 0 ? '' : `${percent}%`
    for (const owner of members)
      if (!character || owner === path[0])
        states.push({ owner, path: [...path], value })
  }
  return states
}

/** Each member's Wolf's Gravestone passive at this state, for every attack of a run */
export const wolfsGravestoneStates = (
  members: readonly CharacterKey[],
  state: string
): RunAttackState[] =>
  members.map((owner) => ({
    owner,
    path: [...WOLFS_GRAVESTONE.path],
    value: state,
  }))

/** The attacks with every list of states they have as `change` makes it: a new list each */
export function changeAttackStates(
  attacks: TeamOpt['attacks'],
  change: (
    own: readonly RunAttackState[],
    attacker: CharacterKey
  ) => RunAttackState[]
): TeamOpt['attacks'] {
  return Object.fromEntries(
    (Object.keys(attacks) as CharacterKey[]).map((ck) => [
      ck,
      attacks[ck]?.map((attack) => ({
        ...attack,
        states: change(attack.states ?? [], ck),
        // (a snapshot's and a reaction contributor's stats are taken in them too: the fight's
        // uptime holds at the cast as at the hit, and a snapshot without them takes them away)
        ...(attack.statSnapshots && {
          statSnapshots: attack.statSnapshots.map((snapshot) => ({
            ...snapshot,
            states: change(snapshot.states ?? [], ck),
          })),
        }),
        ...(attack.reactionContributorStates && {
          reactionContributorStates: Object.fromEntries(
            Object.entries(attack.reactionContributorStates).map(
              ([contributor, captured]) => [
                contributor,
                captured && change(captured, ck),
              ]
            )
          ),
        }),
      })),
    ])
  ) as TeamOpt['attacks']
}

/** The attacks with these states added to each (replacing its own at the same paths) */
export function withAttackStates(
  attacks: TeamOpt['attacks'],
  states: readonly RunAttackState[] | undefined
): TeamOpt['attacks'] {
  if (!states?.length) return attacks
  const same = (a: RunAttackState, b: RunAttackState) =>
    a.owner === b.owner && a.path.join('.') === b.path.join('.')
  return changeAttackStates(attacks, (own) => [
    ...own.filter((s) => !states.some((x) => same(s, x))),
    ...states,
  ])
}

/** The conditionals a fight's enemy HP sets on every attack of a run */
const FIGHT_PATHS = new Set([
  WOLFS_GRAVESTONE.path.join('.'),
  ...ENEMY_HP_CONDITIONS.map((c) => c.path.join('.')),
])

/** Whether a buff is on by the enemy's HP: for its part of the fight once the enemy has HP */
export const isEnemyHpCondition = (path: readonly string[]) =>
  FIGHT_PATHS.has(path.join('.'))

/**
 * The run states a result's played attacks carry (the enemy's HP over the fight: `enemyHpStates`):
 * what a run built on that result (a gear pick, other constellations) plays with too
 */
export function playedAttackStates(
  played: { attacks: TeamOpt['attacks'] } | undefined
): RunAttackState[] | undefined {
  const found = new Map<string, RunAttackState>()
  for (const list of Object.values(played?.attacks ?? {}))
    for (const attack of list ?? [])
      for (const state of attack.states ?? []) {
        const path = state.path.join('.')
        if (FIGHT_PATHS.has(path)) found.set(`${state.owner}.${path}`, state)
      }
  return found.size ? [...found.values()] : undefined
}
