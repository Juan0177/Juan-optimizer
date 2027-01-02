#!/usr/bin/env node
/**
 * Finds the rotations new teams start with (libs/gi/agent/src/foundTeams.json): a new one is an entry
 * without `text`, and `around` has whom to play around, where that is not (only) the main DPS.
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/rotations.mjs [--beta]
 *
 * Each is searched from what the tools write by themselves, in the usual fight. Build them again then,
 * so that they know the teams: teams.mjs computes their pages (and with --search looks further).
 */
import { fightOf, USUAL } from '../../apps/frontend/seo/settings.ts'
import { found, saveFound } from './foundTeams.mjs'
import { runJobs } from './run.mjs'

const SEARCH_SECONDS = 40

const due = Object.entries(found).flatMap(([main, teams]) =>
  Object.values(teams)
    .filter(({ text }) => !text)
    .flatMap((team) =>
      (team.around ?? [main]).map((mainDps) => ({ team, mainDps }))
    )
)
const answers = await runJobs(
  due.map(({ team, mainDps }) => ({
    kind: 'rotation',
    members: team.members,
    mainDps,
    fight: fightOf(USUAL),
    rotations: [{}],
    seconds: SEARCH_SECONDS,
  })),
  'searches'
)
const best = new Map()
for (const [i, { team }] of due.entries())
  if (!(best.get(team)?.worth >= answers[i].worth)) best.set(team, answers[i])
for (const [team, { rotation, opener, seconds }] of best)
  Object.assign(team, { text: rotation, ...(opener && { opener }), seconds })
saveFound()
console.log(`${best.size} teams`)
