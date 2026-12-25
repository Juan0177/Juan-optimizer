// juanlab: the three teams of Stygian Onslaught, the seconds a found team takes to beat a boss
import type {
  FightEstimate,
  FightTeam,
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import {
  enemyFight,
  MOONGECKO_BOSS,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import { kqmTeamOverrides } from '@genshin-optimizer/engine/optimizers/kqm'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import {
  ENEMY_HP_CONDITIONS,
  enemyHpStates,
  parseFrameData,
  parseTiming,
  teamOptMembers,
  WOLFS_GRAVESTONE,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  fightEvaluationSteps,
  fightTeamOf,
  playedApplications,
} from '../../fightTeam'
import { memberNamesOf } from '../../memberNames'
import { simTeamFor } from '../../rotationReplay'
import { frameDataKey, readStored } from '../../rotationStore'
import { yieldToPage } from '../../yieldToPage'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import type { BestTeamRow } from '../searchRows'
import { bossEnemy } from './season'

interface RowFight {
  setting: SearchSetting
  /** The team as it ran, and the row that run gave */
  team: CandidateTeam
  row: BestTeamRow
  isCancelled?: () => boolean
}

interface PlayedRow {
  members: CharacterKey[]
  /** The team in a fight, with these bonuses on the enemy's HP; cancelled: undefined */
  evaluate: (of?: {
    cocoon?: boolean
    states?: readonly RunAttackState[]
  }) => Promise<FightTeam | undefined>
}

/**
 * The row's rotation played again once, with what evaluates its fight from there. Cancelled, or a
 * rotation that cannot be played: undefined
 */
async function playRow({
  setting: { work, gender, i18n },
  team: { teamId, teamOpt },
  row: { result, rotation, timing },
  isCancelled = () => false,
}: RowFight): Promise<PlayedRow | undefined> {
  const { played, builds } = result
  const enemy = teamOpt.kqm?.enemy
  if (!played || !enemy) return undefined
  const members = teamOptMembers(work, teamId)
  const overrides = kqmTeamOverrides(work, teamId, teamOpt, result)
  const applications = await playedApplications(
    {
      kqm: true,
      text: rotation.text,
      opener: rotation.opener,
      timing: parseTiming(timing || null),
      frameData: parseFrameData(readStored(work, frameDataKey)),
      team: simTeamFor(members, work, teamOpt.kqm, builds),
      names: memberNamesOf(members, i18n, gender),
      members,
      database: work,
      teamId,
      gender,
      // (as the run played it: KQM Theorycrafting leaves them out here, and its first rotation
      // counts effects as on that Team optimize times: up to 1.2% too fast)
      calculation: overrides,
      buildConditionals: overrides,
    },
    isCancelled,
    yieldToPage
  )
  if (!applications || isCancelled()) return undefined

  const keys = members.map((m) => m.characterKey)
  const evaluate: PlayedRow['evaluate'] = async ({
    cocoon = false,
    states,
  } = {}) => {
    const { value, steps } = fightEvaluationSteps(
      work,
      teamId,
      gender,
      {
        ...overrides,
        arts: overrides.arts ?? {},
        attacks: withAttackStates(played.attacks, states),
      },
      {
        cocoon,
        // (without the bonuses on the enemy's HP, as Team optimize takes it)
        opening: startsWithoutEnergy(enemy)
          ? applications.opening?.attacks
          : undefined,
      }
    )
    // (each evaluates the whole team: the page paints and takes a cancel between two)
    for (const step of steps) {
      await yieldToPage()
      if (isCancelled()) return undefined
      step()
    }
    return fightTeamOf({
      members: keys,
      // (not the run's own figures, `result.after`: those are listed with the hits of gear it only
      // tried, which `played` leaves out, so one list's places are not the other's)
      evaluation: value.base,
      attacks: played.attacks,
      // (a played attack carries its element, and the RES probe says what the shred leaves)
      teamData: {},
      rotationTime: played.rotationTime,
      enemyOverride: enemy.enemyOverride,
      applications,
      cocoon: value,
    })
  }
  return { members: keys, evaluate }
}

/**
 * What a fight has to have, and lost: its first rotation from no Energy (every Stygian fight starts
 * so), and with `cocoon` its damage in the Moongecko's cocoon and after it. The model counts the
 * full rotation in place of what is not there: a time too good to be true
 */
const lostParts = (fight: FightTeam, cocoon: boolean): string[] => [
  ...(fight.opening ? [] : ['opening']),
  ...(cocoon && !fight.cocooned ? ['cocooned'] : []),
  ...(cocoon && !fight.disentangled ? ['disentangled'] : []),
]

/** The row played, and its fight without the bonuses on the enemy's HP; what it lost is said once */
async function plainFight(of: RowFight, cocoon: boolean) {
  const played = await playRow(of)
  const fight = await played?.evaluate({ cocoon })
  if (!played || !fight) return undefined
  const lost = lostParts(fight, cocoon)
  if (lost.length)
    console.error(
      `[stygian] ${played.members.join(', ')}: no time, the fight has no ${lost.join(', ')}`
    )
  return { played, fight }
}

/**
 * The team in a fight, as Team optimize shows it once saved: against the enemy it was run against,
 * from which every boss of its play class (`playClasses`) at its difficulty can be timed: any other
 * boss gets a time too, a wrong one. Without the bonuses on the enemy's HP, which are each boss's
 * own (`rowSeconds`). `cocoon`: its damage in the Moongecko's cocoon and after it too, without which
 * that boss has no time.
 *
 * Undefined: cancelled (ask `isCancelled`), or a rotation that cannot be played
 */
export async function rowFightTeam({
  cocoon = false,
  ...of
}: RowFight & { cocoon?: boolean }): Promise<FightTeam | undefined> {
  try {
    return (await plainFight(of, cocoon))?.fight
  } catch (e) {
    console.error(e)
    return undefined
  }
}

/** The fight against the boss; one that lost a part (`lostParts`): none */
const bossEstimate = (
  fight: FightTeam,
  boss: StygianBoss,
  difficulty: StygianDifficultyKey
): FightEstimate | undefined =>
  lostParts(fight, boss.id === MOONGECKO_BOSS).length
    ? undefined
    : enemyFight(bossEnemy(boss, difficulty), fight)

/**
 * The seconds the team takes to beat the boss; undefined: over 600 s, it cannot, or the fight has no
 * first rotation from no Energy (the Moongecko: or no damage in its cocoon and after it)
 */
export const bossSeconds = (
  fight: FightTeam,
  boss: StygianBoss,
  difficulty: StygianDifficultyKey
): number | undefined => bossEstimate(fight, boss, difficulty)?.seconds

/** Whether a member's bonus hangs on the enemy's HP (`readsEnemyHp`, from a row's builds) */
const readsEnemyHp = ({ builds }: BestTeamRow['result']) =>
  Object.entries(builds).some(
    ([ck, build]) =>
      ENEMY_HP_CONDITIONS.some((c) => c.character && c.path[0] === ck) ||
      build?.weapon.key === WOLFS_GRAVESTONE.path[0] ||
      (build?.sets.BraveHeart ?? 0) >= 4
  )

/** Evaluations of one boss at most (one or two are enough: Team optimize sets no limit) */
const MAX_EVALUATIONS = 8

/**
 * The seconds of a fight whose states hang on the fight itself (the bonuses on the enemy's HP),
 * from its estimate without them: evaluated again until they stay, by Team optimize's rule
 * (`useSettledStates`: of two taking turns, the one in force when the other comes back). Still
 * changing after `MAX_EVALUATIONS`: the slowest time seen (one with none, over 600 s: none).
 * `evaluate` gives undefined once cancelled: no time
 */
export async function settledSeconds<
  Estimate extends { seconds: number | undefined },
  States,
>({
  first,
  statesOf,
  evaluate,
}: {
  first: Estimate | undefined
  statesOf: (estimate: Estimate | undefined) => States | undefined
  evaluate: (
    states: States | undefined
  ) => Promise<{ estimate: Estimate | undefined } | undefined>
}): Promise<number | undefined> {
  const applied = [JSON.stringify(null)]
  const times = [first?.seconds]
  let estimate = first
  for (;;) {
    const states = statesOf(estimate)
    const key = JSON.stringify(states ?? null)
    if (applied.slice(-2).includes(key)) return estimate?.seconds
    if (times.length > MAX_EVALUATIONS) break
    const next = await evaluate(states)
    if (!next) return undefined
    applied.push(key)
    estimate = next.estimate
    times.push(estimate?.seconds)
  }
  const slowest = Math.max(...times.map((s) => s ?? Number.POSITIVE_INFINITY))
  return Number.isFinite(slowest) ? slowest : undefined
}

/**
 * A row's seconds against each of these bosses. They have to be of the play class of the enemy it
 * was run against (`playClasses`), at its difficulty: this is not checked, and any other boss gets
 * a wrong time.
 *
 * Of a run against the neutral enemy (every RES 10%) the times are estimates: for a boss of another
 * RES, a shred that is up for part of the rotation only is counted as one lower RES all along. With
 * Viridescent Venerer against boss 1005062: Hu Tao (70% RES) 1.3% too slow, Ayaka (110%) 21%. A run
 * against the boss itself has no such gap.
 *
 * `hpBonuses`: with the bonuses on the enemy's HP (Wolf's Gravestone, Diluc's C1), as Team optimize
 * shows the saved team; each boss is evaluated again, mostly once, for a team that has any.
 *
 * Undefined: over 600 s, the boss cannot be beaten, a rotation that cannot be played, or cancelled
 * (then every boss's: ask `isCancelled` before taking it for a weak team)
 */
export async function rowSeconds({
  bosses,
  difficulty,
  hpBonuses = false,
  ...of
}: RowFight & {
  bosses: readonly StygianBoss[]
  difficulty: StygianDifficultyKey
  hpBonuses?: boolean
}): Promise<(number | undefined)[]> {
  const none = bosses.map(() => undefined)
  try {
    const plain = await plainFight(
      of,
      bosses.some((b) => b.id === MOONGECKO_BOSS)
    )
    if (!plain) return none
    const { played, fight } = plain
    if (!hpBonuses || !readsEnemyHp(of.row.result))
      return bosses.map((boss) => bossSeconds(fight, boss, difficulty))
    const seconds: (number | undefined)[] = []
    for (const boss of bosses)
      seconds.push(
        await settledSeconds({
          first: bossEstimate(fight, boss, difficulty),
          statesOf: (estimate) => enemyHpStates(played.members, estimate),
          evaluate: async (states) => {
            const cocoon = boss.id === MOONGECKO_BOSS
            const next = await played.evaluate({ cocoon, states })
            return next && { estimate: bossEstimate(next, boss, difficulty) }
          },
        })
      )
    return of.isCancelled?.() ? none : seconds
  } catch (e) {
    console.error(e)
    return none
  }
}
