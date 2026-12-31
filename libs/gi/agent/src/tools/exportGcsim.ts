import {
  DEFAULT_SWAP_FRAMES,
  GCSIM_ROSTER,
} from '@genshin-optimizer/engine/sim'
import {
  tabEnemy,
  tabEnemyFreezeImmune,
  tabStartsWithoutEnergy,
} from '@genshin-optimizer/engine/team'
import {
  gcsimActions,
  gcsimBuildOf,
  gcsimSettingsText,
  gcsimTeamText,
} from '@genshin-optimizer/gi/team-play'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { tabRotation } from '../fight'
import { keysOf, rotationNames } from '../team'
import { scratchTeam } from '../teamDatabase'
import { wholeTeam } from '../wholeTeam'

/** A team as a gcsim config: what the site's "Export to gcsim" writes of it */
export async function exportGcsim(
  input: AgentInput<'export_gcsim'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host } = call
  const { gender } = host.database
  const { team } = await wholeTeam(input, call)
  const { database, teamId } = scratchTeam(team, names)
  const builds = database.teams
    .get(teamId)!
    .loadoutData.flatMap(
      (datum) => (datum && gcsimBuildOf(database, datum)) ?? []
    )
  const keys = keysOf(team)
  const totals = keys.filter(
    (key) => !builds.some(({ characterKey }) => characterKey === key)
  )
  if (totals.length)
    throw new AgentError(
      `gcsim takes artifacts, not totals: give ${totals.map(names.characterName).join(', ')} "artifacts" in place of "stats".`
    )
  const { timing } = tabRotation(team)
  const enemy = tabEnemy(database, teamId)
  const { script, notes } = gcsimActions(
    builds,
    {
      text: team.rotation,
      opener: team.opener,
      names: rotationNames(team, names),
    },
    gender
  )
  const config = [
    gcsimSettingsText({
      enemy: enemy?.enemyOverride,
      freezeImmune: tabEnemyFreezeImmune(database, teamId),
      swapFrames: timing.swapFrames ?? DEFAULT_SWAP_FRAMES,
    }),
    gcsimTeamText(builds, {
      startHp: enemy?.fightSettings?.startHp,
      noEnergy: tabStartsWithoutEnergy(database, teamId),
      gender,
    }),
    script,
  ].join('\n\n')
  const listed = (has: (key: (typeof keys)[number]) => boolean) =>
    keys.filter(has).map(names.characterName).join(', ')
  const onlyKqmsim = listed((key) => GCSIM_ROSTER[key] === 'kqmsim')
  const inNeither = listed((key) => !GCSIM_ROSTER[key])
  const said = [
    ...(onlyKqmsim
      ? [`${onlyKqmsim}: only in KQM's sim (sim.kqm.gg), not in gcsim.app.`]
      : []),
    ...(inNeither
      ? [`${inNeither}: in neither sim yet, so it stops there.`]
      : []),
    ...notes,
  ]
  return {
    data: { config, notes: said },
    text: [config, ...said.map((note) => `Note: ${note}`)].join('\n\n'),
  }
}
