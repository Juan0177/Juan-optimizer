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
import {
  parseFrameData,
  parseTiming,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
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

/**
 * The team in a fight, as Team optimize shows it once saved: against the enemy it was run against,
 * from which every boss of its play class can be timed. Without the bonuses on the enemy's HP
 * (`enemyHpStates`: Wolf's Gravestone, Diluc's C1), which Team optimize adds. `cocoon`: its damage
 * in the Moongecko's cocoon too, which only that fight reads. Cancelled, or a rotation that cannot
 * be played: undefined
 */
export async function rowFightTeam({
  setting: { work, gender, i18n },
  team: { teamId, teamOpt },
  row: { result, rotation, timing },
  cocoon = false,
  isCancelled = () => false,
}: RowFight & { cocoon?: boolean }): Promise<FightTeam | undefined> {
  const { played, builds } = result
  const enemy = teamOpt.kqm?.enemy
  if (!played || !enemy) return undefined
  const members = teamOptMembers(work, teamId)
  try {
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

    const { value, steps } = fightEvaluationSteps(
      work,
      teamId,
      gender,
      { ...overrides, arts: overrides.arts ?? {}, attacks: played.attacks },
      {
        cocoon,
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
      members: members.map((m) => m.characterKey),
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

/** A row's seconds against each of these bosses, of its enemy's play class; no fight: none known */
export async function rowSeconds({
  bosses,
  difficulty,
  ...of
}: RowFight & {
  bosses: readonly StygianBoss[]
  difficulty: StygianDifficultyKey
}): Promise<(number | undefined)[]> {
  const cocoon = bosses.some((b) => b.id === MOONGECKO_BOSS)
  const fight = await rowFightTeam({ ...of, cocoon })
  return bosses.map((boss) => fight && bossSeconds(fight, boss, difficulty))
}
