// juanlab: the three teams of Stygian Onslaught, the seconds a found team takes to beat a boss
import type {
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
 * The team in a fight, as Team optimize shows it once saved: against the enemy it was run against,
 * from which every boss of its play class can be timed. Without the bonuses on the enemy's HP, which
 * are each boss's own (`rowSeconds`). `cocoon`: its damage in the Moongecko's cocoon too, which only
 * that fight reads. Cancelled, or a rotation that cannot be played: undefined
 */
export async function rowFightTeam({
  cocoon,
  ...of
}: RowFight & { cocoon?: boolean }): Promise<FightTeam | undefined> {
  try {
    return await (await playRow(of))?.evaluate({ cocoon })
  } catch (e) {
    console.error(e)
    return undefined
  }
}

/** The seconds the team takes to beat the boss; undefined: over 600 s, or it cannot */
export const bossSeconds = (
  fight: FightTeam,
  boss: StygianBoss,
  difficulty: StygianDifficultyKey
): number | undefined => enemyFight(bossEnemy(boss, difficulty), fight)?.seconds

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
 * The boss's seconds with the bonuses on its HP for their part of this very fight, evaluated again
 * until they stay, by Team optimize's rule (`useSettledStates`: of two taking turns, the one in
 * force when the other comes back)
 */
async function settledSeconds(
  { members, evaluate }: PlayedRow,
  plain: FightTeam,
  boss: StygianBoss,
  difficulty: StygianDifficultyKey
): Promise<number | undefined> {
  const enemy = bossEnemy(boss, difficulty)
  const cocoon = boss.id === MOONGECKO_BOSS
  const seen = [JSON.stringify(null)]
  let estimate = enemyFight(enemy, plain)
  for (let i = 0; i < MAX_EVALUATIONS; i++) {
    const states = enemyHpStates(members, estimate)
    const key = JSON.stringify(states ?? null)
    if (seen.slice(-2).includes(key)) break
    seen.push(key)
    const fight = await evaluate({ cocoon, states })
    if (!fight) return undefined
    estimate = enemyFight(enemy, fight)
  }
  return estimate?.seconds
}

/**
 * A row's seconds against each of these bosses, of its enemy's play class; no fight: none known.
 * `hpBonuses`: with the bonuses on the enemy's HP (Wolf's Gravestone, Diluc's C1), as Team optimize
 * shows the saved team; each boss is evaluated again, mostly once, for a team that has any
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
    const played = await playRow(of)
    const cocoon = bosses.some((b) => b.id === MOONGECKO_BOSS)
    const fight = await played?.evaluate({ cocoon })
    if (!played || !fight) return none
    if (!hpBonuses || !readsEnemyHp(of.row.result))
      return bosses.map((boss) => bossSeconds(fight, boss, difficulty))
    const seconds: (number | undefined)[] = []
    for (const boss of bosses)
      seconds.push(await settledSeconds(played, fight, boss, difficulty))
    return of.isCancelled?.() ? none : seconds
  } catch (e) {
    console.error(e)
    return none
  }
}
