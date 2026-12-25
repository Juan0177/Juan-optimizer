// juanlab: KQM Theorycrafting's own fight (`useTeamFight`, `KqmResults`) and the time the search gives
import { enemyFight, teamDps } from '@genshin-optimizer/engine/fight'
import { kqmTeamOverrides } from '@genshin-optimizer/engine/optimizers/kqm'
import { parseTiming, teamOptMembers } from '@genshin-optimizer/engine/team'
import { afterAll, expect, it } from 'vitest'
import {
  fightEvaluations,
  fightTeamOf,
  playedApplications,
} from '../../fightTeam'
import { memberNamesOf } from '../../memberNames'
import { simTeamFor } from '../../rotationReplay'
import {
  AYAKA,
  AYAKA_MEMBERS,
  AYAKA_TEXT,
  against,
  gap,
  HU_TAO_TEAM,
  PLAIN,
  releaseRuns,
  teamCase,
  times,
} from './testFights'

afterAll(releaseRuns)

it.each([
  { name: 'Hu Tao', of: HU_TAO_TEAM },
  {
    name: 'Ayaka',
    of: teamCase(AYAKA_MEMBERS, AYAKA_TEXT, { KamisatoAyaka: AYAKA }),
  },
])('$name: the tab’s time from the run’s own figures is the search’s', async ({
  of,
}) => {
  const ran = await of.estimate(against(PLAIN))
  const { setting, team, row } = ran
  const { work, gender, i18n } = setting
  const { teamId, teamOpt } = team
  const { played, builds, after } = row.result
  const members = teamOptMembers(work, teamId)
  const overrides = kqmTeamOverrides(work, teamId, teamOpt, row.result)
  const applications = await playedApplications(
    {
      kqm: true,
      text: row.rotation.text,
      opener: row.rotation.opener,
      timing: parseTiming(row.timing || null),
      frameData: {},
      team: simTeamFor(members, work, teamOpt.kqm, builds),
      names: memberNamesOf(members, i18n, gender),
      members,
      database: work,
      teamId,
      gender,
      calculation: overrides,
      buildConditionals: overrides,
    },
    () => false
  )
  const settings = {
    ...overrides,
    arts: overrides.arts ?? {},
    attacks: played!.attacks,
  }
  const fight = fightTeamOf({
    members: members.map((m) => m.characterKey),
    evaluation: after,
    attacks: played!.attacks,
    teamData: {},
    rotationTime: played!.rotationTime,
    enemyOverride: against(PLAIN).enemyOverride,
    applications,
    cocoon: fightEvaluations(work, teamId, gender, settings, {
      cocoon: false,
      opening: applications!.opening!.attacks,
    }),
  })
  for (const [ck, list] of Object.entries(played!.attacks))
    expect(after.attacks[ck as keyof typeof after.attacks]).toHaveLength(
      list!.length
    )
  expect(teamDps(fight!) / row.dps).toBeCloseTo(1, 6)
  const [seconds] = await times(ran, [PLAIN])
  const shown = enemyFight(against(PLAIN), fight!)?.seconds
  expect(gap(shown, seconds)).toBeLessThan(1e-6)
})
