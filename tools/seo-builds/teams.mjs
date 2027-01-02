#!/usr/bin/env node
/**
 * Computes the numbers of the guides (apps/frontend/seo-numbers), with the tools AI agents get
 * (apps/mcp), so a page and an agent give the same answer. For each fight (apps/frontend/seo/
 * settings.ts): each known team's rotation, DPS, builds and Energy needs, all weapons and artifact
 * sets for each member, ranked, and what a character's constellations and own weapon add in the best
 * team of each role they have (apps/frontend/seo/roles.mts).
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/teams.mjs [--search] [--teams | --constellations] [character…]
 *
 * With characters, only their teams and constellations are computed again (`Hu Tao/Yelan/…`: only
 * this team, and nobody's constellations). --teams: the teams alone; --constellations: what they add
 * alone, by itself for all whose best team has other numbers now. --search: better rotations are
 * looked for too, in each fight. What it finds for the usual one is what the tools play then
 * (foundTeams.json, otherRotations.json): build them again.
 *
 * With --beta: the beta site's, with the unreleased characters and kits (`GO_BETA=1 nx build mcp`),
 * by itself the teams of whom the beta changes, and those who are best in them. The `-beta` files have
 * what is not the same as in the released ones; for another beta, delete them first.
 *
 * It is hours of work for one computer: --workers has others help (run.mjs).
 */
import { teamId, withBest } from '../../apps/frontend/seo/numbersFile.mts'
import { hasNumbersFor, rolesIn } from '../../apps/frontend/seo/roles.mts'
import { fightOf, SETTINGS, USUAL } from '../../apps/frontend/seo/settings.ts'
import { each, startAgent } from './agent.mjs'
import { beta, isBeta, readNumbers, writeNumbers } from './files.mjs'
import { MAINS } from './foundTeams.mjs'
import { runJobs } from './run.mjs'
import { writeToAgent } from './toAgent.mjs'

/** The game's version the numbers are for */
const GAME_VERSION = isBeta ? beta.label : '7.3'
const FOUND_BY_US = { name: 'Stellar Optimizer search' }
const isOurs = ({ source }) => source.name === FOUND_BY_US.name
const SEARCH_SECONDS = 40
/** Another rotation is taken when it does this many times as much: less is a tie */
const WORTH = 1.02

const args = process.argv.slice(2)
const has = (option) => args.includes(option)
const named = args.filter((arg) => !arg.startsWith('--'))
/** "HuTao" -> "Hu Tao" */
const nameOf = (key) => key.replace(/(?<=[a-z])(?=[A-Z])/g, ' ')
const only = (
  named.length || !isBeta
    ? named
    : [...beta.characters, ...beta.kitUpdates].map(nameOf)
).map((name) => name.toLowerCase())
const isAsked = (members) =>
  !only.length ||
  only.some((part) =>
    part.includes('/')
      ? teamId(part.split('/').map((name) => name.trim())) ===
        teamId(members.map((name) => name.toLowerCase()))
      : members.some((name) => name.toLowerCase().includes(part))
  )

const membersOf = ({ members }) => members.map((m) => m.character)
const idOf = (team) => teamId(membersOf(team))
const rotationOf = ({ rotation, opener }) => ({
  rotation,
  ...(opener && { opener }),
})
/** Each once, by its text */
const unique = (rotations) => [
  ...new Map(
    rotations.filter(Boolean).map((each) => [each.rotation, rotationOf(each)])
  ).values(),
]
/** What `of` makes of every one of `list`, by that */
const by = (list, of) => new Map(list.map((each) => [each, of(each)]))

/** What there is so far */
const before = by(SETTINGS, (setting) => readNumbers(setting))
const teamsBefore = by(
  SETTINGS,
  (setting) =>
    new Map(
      (before.get(setting)?.teams ?? []).map((team) => [idOf(team), team])
    )
)
const { call, close, version } = await startAgent(isBeta)

/** The known teams, each once, with its known rotations: a guide's first */
async function knownTeams() {
  const teams = new Map()
  for (const list of await each(
    MAINS,
    async (character) => (await call('find_teams', { character })).teams
  ))
    for (const team of list) {
      const id = teamId(team.members)
      const { rotations = [] } = teams.get(id) ?? {}
      teams.set(id, { ...team, rotations: [...rotations, team] })
    }
  return [...teams.values()]
}

/** By fight, each team's rotation: the one it has, unless another does more */
async function rotationsOf(teams) {
  const places = SETTINGS.flatMap((setting) =>
    teams.map((team) => ({
      setting,
      team,
      own: teamsBefore.get(setting).get(teamId(team.members)),
    }))
  )
  const knownOf = ({ team, own }) =>
    unique([
      own,
      ...SETTINGS.map((other) =>
        teamsBefore.get(other).get(teamId(team.members))
      ),
      ...team.rotations,
    ])
  const jobOf = ({ setting, team }, rotations, seconds) => ({
    kind: 'rotation',
    members: team.members,
    mainDps: team.mainDps,
    fight: fightOf(setting),
    rotations,
    ...(seconds && { seconds }),
  })
  const due = places.filter(({ own }) => !own || has('--search'))
  const found = new Map()
  for (const seconds of [SEARCH_SECONDS, undefined]) {
    const tried = due.map((place) => [
      ...knownOf(place),
      // (what was found for another fight)
      ...(seconds
        ? []
        : due
            .filter(({ team }) => team === place.team)
            .map((other) => found.get(other))),
    ])
    const answers = await runJobs(
      due.map((place, i) => jobOf(place, unique(tried[i]), seconds)),
      seconds ? 'searches' : 'rotations to compare'
    )
    for (const [i, place] of due.entries()) {
      const { played, ...best } = answers[i]
      const own = place.own && played[0]
      found.set(place, own && best.worth < WORTH * own.worth ? own : best)
    }
  }
  const byTeam = by(SETTINGS, () => new Map())
  for (const place of places)
    byTeam
      .get(place.setting)
      .set(place.team, rotationOf(found.get(place) ?? place.own))
  return byTeam
}

/** Every team's numbers in a fight, as its file has them */
async function numbersOf(teams, rotations) {
  const jobs = SETTINGS.flatMap((setting) =>
    teams.map((team) => ({ setting, team }))
  ).map(({ setting, team }) => {
    const rotation = rotations.get(setting).get(team)
    const { source = FOUND_BY_US } =
      team.rotations.find((each) => each.rotation === rotation.rotation) ?? {}
    // (none: nobody else has one)
    const guide =
      isOurs({ source }) && team.rotations.find((each) => !isOurs(each))
    return { setting, team, rotation, source, guide }
  })
  const answers = await runJobs(
    jobs.map(({ setting, team, rotation, guide }) => ({
      kind: 'team',
      members: team.members,
      rotation,
      ...(guide && { guide: rotationOf(guide) }),
      fight: fightOf(setting),
    })),
    'teams'
  )
  const bySetting = by(SETTINGS, () => [])
  for (const [i, { setting, team, source, guide }] of jobs.entries()) {
    const { name, kind, mainDps } = team
    const { guideDps, notes, members, link, ...played } = answers[i]
    bySetting.get(setting).push({
      ...(name && { name }),
      kind,
      mainDps,
      ...played,
      source,
      ...(guide && {
        guide: {
          dps: guideDps,
          rotation: guide.rotation,
          source: guide.source,
        },
      }),
      notes,
      members: members.map(({ all, ...member }) => withBest(member, all)),
      link,
    })
  }
  return bySetting
}

const isPro = (setting) => setting.endsWith('-pro')
/** Those of the same mode in the usual skill, then of the usual fight: what was found there is tried */
const likes = (setting) => [
  setting,
  SETTINGS.find(
    (other) => isPro(other) && other.split('-')[0] === setting.split('-')[0]
  ),
  USUAL,
]
const isLimited = ({ from }) => from === 'limited banner'
const toPlay = ({ members, mainDps, ...team }) => ({
  members: members.map(({ character, constellation, weapon }) => ({
    character,
    constellation,
    weapon,
  })),
  mainDps,
  ...rotationOf(team),
})

/** What constellations add in each fight, where its teams have other numbers than these are for */
async function addUpgrades(numbers) {
  const tablesOf = (setting, character) =>
    [numbers, before]
      .flatMap((all) => likes(setting).map((like) => all.get(like)))
      .flatMap((data) => Object.values(data?.upgrades[character] ?? {}))
      .filter(Boolean)
  // (the other skills take what is found for the usual one)
  for (const settings of [
    SETTINGS.filter(isPro),
    SETTINGS.filter((setting) => !isPro(setting)),
  ]) {
    const due = settings.flatMap((setting) => {
      const { teams, upgrades } = numbers.get(setting)
      const characters = [...new Set(teams.flatMap(membersOf))].sort()
      return characters.flatMap((character) => {
        const known = upgrades[character] ?? {}
        const roles = rolesIn(character, teams).map(
          ({ id, teams: [best] }) => ({
            ...{ setting, character, id, best },
            isRight: hasNumbersFor(best, known[id]),
          })
        )
        const isAllRight =
          roles.every(({ isRight }) => isRight) &&
          roles.length === Object.keys(known).length
        if (named.length ? !isAsked([character]) : isAllRight) return []
        upgrades[character] = Object.fromEntries(
          roles.map(({ id, isRight }) => [id, isRight && known[id]])
        )
        return roles.filter(({ isRight }) => named.length || !isRight)
      })
    })
    const answers = await runJobs(
      due.map(({ setting, character, best: { team, member } }) => {
        const known = tablesOf(setting, character).filter(
          ({ members }) => members.join() === membersOf(team).join()
        )
        const limited = member.all.weapons.find(isLimited)
        return {
          kind: 'constellations',
          character,
          team: toPlay(team),
          ...(limited && {
            limited: { name: limited.weapon, refinement: limited.refinement },
          }),
          fight: fightOf(setting),
          known: {
            rotations: known.flatMap(({ rotations = [] }) => rotations),
            searched: [
              ...new Set(known.flatMap(({ searched = [] }) => searched)),
            ],
          },
          isSearched: isPro(setting),
        }
      }),
      'constellations'
    )
    for (const [i, { setting, character, id }] of due.entries())
      numbers.get(setting).upgrades[character][id] = answers[i]
  }
}

const isTeamsOnly = has('--teams')
const keepsTeams = has('--constellations')
const known = keepsTeams ? [] : await knownTeams()
const asked = known.filter(({ members }) => isAsked(members))
await close()
const rotations = await rotationsOf(asked)
const computed = await numbersOf(asked, rotations)
const ids = new Set(asked.map(({ members }) => teamId(members)))
const knownIds = new Set(known.map(({ members }) => teamId(members)))
/** (a team that is no longer known leaves with the next run of all) */
const isKept = (team) =>
  !ids.has(idOf(team)) &&
  (only.length || keepsTeams || knownIds.has(idOf(team)))
const numbers = by(SETTINGS, (setting) => {
  const { teams = [], upgrades = {} } = before.get(setting) ?? {}
  return {
    generated: new Date().toISOString().slice(0, 10),
    version,
    game: GAME_VERSION,
    teams: [...teams.filter(isKept), ...computed.get(setting)].sort(
      (a, b) => b.dps - a.dps
    ),
    upgrades: { ...upgrades },
  }
})
const save = () => {
  for (const [setting, data] of numbers) writeNumbers(setting, data)
}
save()
if (!isTeamsOnly) {
  await addUpgrades(numbers)
  save()
}
writeToAgent(numbers)
console.log(`${numbers.get(USUAL).teams.length} teams`)
