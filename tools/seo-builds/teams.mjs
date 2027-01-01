#!/usr/bin/env node
/**
 * Computes what the team pages say (apps/frontend/seo-teams.json), with the tools AI agents get
 * (apps/mcp), so a page and an agent give the same answer: each known team's DPS, builds and Energy
 * needs, the best weapons and artifact sets for each member, and what a character's constellations
 * and own weapon add in the best team of each role they have (apps/frontend/seo/roles.mts). All
 * weapons and sets, ranked, are in seo-rankings.json. The rotations it finds for the constellations
 * are also what the tools play then (otherRotations.mjs).
 *
 *   GO_RELEASED=1 nx build mcp && node tools/seo-builds/teams.mjs [--teams | --constellations | --missing | --rotations] [character…]
 *
 * With characters, only their teams and constellations are computed again (`Hu Tao/Yelan/…`: only
 * this team, and nobody's constellations); with --teams the constellations stay as they are, with
 * --constellations the teams; with --rotations too, and rotations are searched again where they were
 * before: each time finds a few. --missing: only the constellations of roles whose best team is
 * another now, or does another DPS. All of it takes hours, the teams alone ten minutes.
 *
 * With --beta: the beta site's, with the unreleased characters and kits: by itself the teams of whom
 * the beta changes, and those who are best in them. seo-teams-beta.json has what is not the same as in
 * seo-teams.json; for another beta, delete it and seo-rankings-beta.json first.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { onlyBeta } from '../../apps/frontend/seo/betaTeams.mts'
import {
  packRankings,
  teamId,
  unpackRankings,
} from '../../apps/frontend/seo/rankingsFile.mts'
import { hasNumbersFor, rolesIn } from '../../apps/frontend/seo/roles.mts'
import {
  each,
  FOUND_TEAMS,
  FOUND_TEAMS_BETA,
  isBeta,
  keyOf,
  lackingEnergy,
  RANKINGS,
  RANKINGS_BETA,
  ROOT,
  readJson,
  readTeams,
  startAgent,
  TEAMS,
  TEAMS_BETA,
  TEMPLATES,
} from './agent.mjs'
import { writeExample } from './example.mjs'
import { writeOtherRotations } from './otherRotations.mjs'

const beta = readJson(resolve(ROOT, 'apps/frontend/beta-content.json'))
/** The game's version the numbers are for */
const GAME_VERSION = isBeta ? beta.label : '7.3'
const WEAPONS = 8
/** ...and as many that are not from a limited banner, from further down where these are not among them */
const FREE_WEAPONS = 4
/** (what the ranking gives at most: all there are) */
const RANKED = 200
const SETS = 5
const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6]
const FOUND_BY_US = 'Stellar Optimizer search'
/**
 * At these a rotation is searched for the main DPS, and on their weapon at the one they have in the
 * team. At C0 where that is a higher one, which its rotation can need (Hu Tao's Stamina).
 */
const SEARCHED = [0, 2, 6]
/** ...and for anyone who does less than this share of what a lower one, or a free weapon, does */
const FITS = 0.98
const SEARCH_SECONDS = 30
/** Another rotation is taken when it does this many times as much: less is a tie */
const WORTH = 1.02
/** These only add talent levels: the rotation of the constellation before stays the best */
const ONLY_LEVELS = [3, 5]

const args = process.argv.slice(2)
const searchesAgain = args.includes('--rotations')
const isTeamsOnly = args.includes('--teams')
const isMissingOnly = args.includes('--missing')
const keepsTeams =
  searchesAgain || isMissingOnly || args.includes('--constellations')
const named = args.filter((arg) => !arg.startsWith('--'))
/** "HuTao" -> "Hu Tao" */
const nameOf = (key) => key.replace(/(?<=[a-z])(?=[A-Z])/g, ' ')
const only = (
  named.length || !isBeta || isMissingOnly
    ? named
    : [...beta.characters, ...beta.kitUpdates].map(nameOf)
).map((name) => name.toLowerCase())
const isAsked = (names) =>
  !only.length ||
  only.some((part) =>
    part.includes('/')
      ? teamId(part.split('/')) ===
        teamId(names.map((name) => name.toLowerCase()))
      : names.some((name) => name.toLowerCase().includes(part))
  )

const { call, close, version } = await startAgent()

const isLimited = ({ from }) => from === 'limited banner'

function shownWeapons(weapons) {
  const free = weapons
    .filter((weapon) => !isLimited(weapon))
    .slice(0, FREE_WEAPONS)
  return weapons.filter(
    (weapon) => weapon.rank <= WEAPONS || free.includes(weapon)
  )
}

const rankingsFile = isBeta ? RANKINGS_BETA : RANKINGS
/** Everyone's weapons and sets in the teams of its file (rankingsFile.mts) */
const rankings = existsSync(rankingsFile)
  ? unpackRankings(readJson(rankingsFile))
  : {}

/** The known teams, each once, with its known rotations: a guide's first */
async function knownTeams() {
  const teams = new Map()
  const mains = new Set(
    [TEMPLATES, FOUND_TEAMS, ...(isBeta ? [FOUND_TEAMS_BETA] : [])].flatMap(
      (file) => Object.keys(readJson(file))
    )
  )
  for (const list of await each(
    [...mains],
    async (character) => (await call('find_teams', { character })).teams
  ))
    for (const team of list) {
      const id = teamId(team.members)
      const { rotations = [] } = teams.get(id) ?? {}
      teams.set(id, { ...team, rotations: [...rotations, team] })
    }
  return [...teams.values()]
}

async function answerOf({ name, kind, mainDps, members, rotations }) {
  const named = members.map((character) => ({ character }))
  const {
    name: id,
    team,
    ...played
  } = await call('simulate_team', { members: named })
  const { link } = await call('open_team', { team: id, onlyLink: true })
  // (none: one found for its constellations, which does more in the team as it is too)
  const { source } = rotations.find(
    (each) => each.rotation === team.rotation
  ) ?? { source: { name: FOUND_BY_US } }
  const guide =
    source.name === FOUND_BY_US &&
    rotations.find((each) => each.source.name !== FOUND_BY_US)
  const asInGuide =
    guide &&
    (await call('simulate_team', { members: named, ...rotationOf(guide) }))
  const ranks = await each(team.members, async ({ character }) => {
    const ranked = await call('rank_builds', {
      ...team,
      rankFor: character,
      top: RANKED,
    })
    const weapons = ranked.weapons.map(
      ({ mainStats, teamDps, ...weapon }, i) => ({ rank: i + 1, ...weapon })
    )
    const sets = ranked.artifactSets.map(
      ({ sets, mainStats, percentOfBest, missesEnergyNeeds }) => ({
        sets,
        mainStats,
        percentOfBest,
        ...(missesEnergyNeeds && { missesEnergyNeeds }),
      })
    )
    return {
      character,
      bestWeapons: shownWeapons(weapons),
      setsWith: ranked.artifactSets[0]?.weapon,
      bestSets: sets.slice(0, SETS),
      all: { weapons, sets },
    }
  })
  rankings[teamId(members)] = Object.fromEntries(
    ranks.map(({ character, all }) => [character, all])
  )
  console.log(`${played.dps} DPS  ${members.join(' / ')}`)
  return {
    ...(name && { name }),
    kind,
    mainDps,
    dps: played.dps,
    rotationSeconds: played.rotationSeconds,
    damagePerRotation: played.damagePerRotation,
    rotation: team.rotation,
    ...(team.opener && { opener: team.opener }),
    source,
    ...(guide && {
      guide: {
        dps: asInGuide.dps,
        rotation: guide.rotation,
        source: guide.source,
      },
    }),
    notes: played.warnings ?? [],
    members: team.members.map(
      ({ character, constellation, weapon, artifacts }, i) => {
        const { dps, sharePercent, energyRecharge, statsOnCharacterScreen } =
          played.members[i]
        const { substats, ...build } = artifacts
        const { all, ...best } = ranks[i]
        return {
          character,
          constellation,
          dps,
          sharePercent,
          energyRecharge,
          weapon,
          ...build,
          stats: statsOnCharacterScreen,
          ...best,
        }
      }
    ),
    link,
  }
}

const rotationOf = ({ rotation, opener }) => ({
  rotation,
  ...(opener && { opener }),
})

/**
 * The team with each constellation of a character, everyone's builds made anew: on weapons anyone
 * can get, and on `weapon`. Both can ask for another rotation than the team's (an attack that lasts
 * longer, no more second Skill from a Sacrificial weapon), so some are searched: for the main DPS
 * (SEARCHED), and for anyone where the team does less than with the constellation before, or than on
 * a weapon anyone can get. Each number is with the best of them. `known`: what this found before,
 * to go on from.
 */
async function byConstellation(character, team, weapon, known) {
  const { members, mainDps } = team
  const inTeam = members.find((m) => m.character === character)
  const cellsOn = (weapon) =>
    CONSTELLATIONS.map((constellation) => ({
      weapon,
      constellation,
      isTeam: !weapon && constellation === inTeam.constellation,
    }))
  const startOf = ({ weapon, constellation, isTeam }) =>
    (!isTeam &&
      known?.rotations?.find((each) =>
        each[weapon ? 'withWeapon' : 'free']?.includes(constellation)
      )) ||
    team
  const free = cellsOn()
  const onWeapon = weapon ? cellsOn(weapon) : []
  const cells = [...free, ...onWeapon]

  const play = async ({ weapon, constellation }, rotation) => ({
    ...(await call('simulate_team', {
      members: members.map((m) =>
        m.character === character
          ? { character, constellation, ...(weapon && { weapon }) }
          : { character: m.character, constellation: m.constellation }
      ),
      ...rotationOf(rotation),
    })),
    weapon,
  })
  /** Much faster: nobody's builds are made anew */
  const playOnBuildsOf = async (
    { team, weapon: worn, byItself = 1 },
    { weapon, constellation }
  ) => {
    const { dps, ...played } = await call('simulate_team', {
      ...team,
      members: team.members.map((m) =>
        m.character === character
          ? {
              ...m,
              constellation,
              weapon: weapon ?? (worn ? inTeam.weapon : m.weapon),
            }
          : m
      ),
    })
    return { ...played, dps: Math.round(dps / byItself), byItself, weapon }
  }
  /** The better one stays, where it is better by more than a tie or `isListed` for others anyway */
  const take = (cell, played, isListed) => {
    const { most, isTeam } = cell
    const isSame = played.team.rotation === most.team.rotation
    // (as they are in the team, its number and rotation hold)
    if (isSame && isTeam) return
    const least = isSame || (isListed && !isTeam) ? 1 : WORTH
    if (
      played.dps > least * most.dps &&
      lackingEnergy(played) <= lackingEnergy(most)
    )
      cell.most = played
  }

  const searched = new Set()
  const search = async (cell) => {
    const { constellation, weapon } = cell
    const found = await call('search_rotations', {
      members: members.map((m) =>
        m.character === character
          ? { character, constellation, ...(weapon && { weapon }) }
          : { character: m.character, constellation: m.constellation }
      ),
      mainDps,
      seconds: SEARCH_SECONDS,
    })
    searched.add(constellation)
    const played = await play(cell, found)
    take(cell, played)
    await each(
      cells.filter(
        (other) => other !== cell && !ONLY_LEVELS.includes(other.constellation)
      ),
      async (other) => {
        const { dps } = await playOnBuildsOf(played, other)
        if (dps > WORTH * Math.max(other.most.dps, other.likely?.dps ?? 0))
          other.likely = { dps, found }
      }
    )
  }
  /** The rotation that did the most on another's builds, on builds of its own */
  const playLikely = () =>
    each(
      cells.filter(({ likely }) => likely),
      async (cell) => {
        const { found } = cell.likely
        delete cell.likely
        take(cell, await play(cell, found))
      }
    )
  const before = ({ weapon, constellation }) =>
    (weapon ? onWeapon : free)[constellation - 1]
  const after = ({ weapon, constellation }) =>
    (weapon ? onWeapon : free)[constellation + 1]
  const onOther = ({ weapon, constellation }) =>
    (weapon ? free : onWeapon)[constellation]
  /** Now and then the rotation or builds of the constellation next to it, or on the other weapon, do more */
  const tryBuildsOfOthers = async ({ keepsRotations = false } = {}) => {
    for (const cell of cells)
      for (const other of [before(cell), onOther(cell), after(cell)]) {
        const isSame = other?.most.team.rotation === cell.most.team.rotation
        if (other && (isSame || !keepsRotations))
          take(cell, await playOnBuildsOf(other.most, cell), true)
      }
  }
  /** As few rotations as possible: another's stays where it does about as much */
  const settle = async () => {
    const { constellation: usual } = inTeam
    for (const [cell, ...others] of [
      ...free.slice(usual + 1).map((cell) => [cell, before(cell)]),
      ...free
        .slice(0, usual)
        .reverse()
        .map((cell) => [cell, free[cell.constellation + 1]]),
      ...onWeapon.map((cell) => [cell, before(cell), onOther(cell)]),
    ])
      for (const other of others) {
        if (!other) continue
        if (other.most.team.rotation === cell.most.team.rotation) break
        const played = await play(cell, other.most.team)
        if (
          WORTH * played.dps < cell.most.dps ||
          lackingEnergy(played) > lackingEnergy(cell.most)
        )
          continue
        cell.most = played
        break
      }
  }

  await each(cells, async (cell) => {
    cell.most = await play(cell, startOf(cell))
  })
  const wasSearched = (c) => !searchesAgain && known?.searched?.includes(c)
  if (character === mainDps)
    for (const cell of [
      ...onWeapon.filter((cell) => cell.constellation === inTeam.constellation),
      ...free.filter(
        ({ constellation: c }) =>
          SEARCHED.includes(c) &&
          c !== inTeam.constellation &&
          (c > inTeam.constellation || c === 0)
      ),
    ])
      if (!wasSearched(cell.constellation)) await search(cell)
  await playLikely()
  await tryBuildsOfOthers()
  // (once is enough on a weapon that does less than a free one: it can just be the worse one)
  let isWeaponSearched = false
  for (const cell of cells) {
    const { constellation: c, weapon } = cell
    const doesLessThan = (other) =>
      other && cell.most.dps < FITS * other.most.dps
    const isUnfit =
      doesLessThan(before(cell)) ||
      (weapon && !isWeaponSearched && doesLessThan(onOther(cell)))
    if (!isUnfit || wasSearched(c) || searched.has(c)) continue
    if (weapon) isWeaponSearched = true
    await search(cell)
  }
  await playLikely()
  await tryBuildsOfOthers()
  await settle()
  await tryBuildsOfOthers({ keepsRotations: true })
  return {
    free: free.map(({ most }) => most),
    onWeapon: onWeapon.map(({ most }) => most),
    searched: [...new Set([...(known?.searched ?? []), ...searched])].sort(),
  }
}

/**
 * The rotations that do more than the team's own, each with the constellations it does so at: on
 * weapons anyone can get, and on the one they would wish for
 */
function otherRotations(own, { free, onWeapon }) {
  const others = new Map()
  for (const [on, best] of Object.entries({ free, withWeapon: onWeapon }))
    for (const [constellation, { team }] of best.entries()) {
      const { rotation, opener } = team
      if (rotation === own) continue
      const other = others.get(rotation) ?? {
        rotation,
        ...(opener && { opener }),
      }
      other[on] = [...(other[on] ?? []), constellation]
      others.set(rotation, other)
    }
  return [...others.values()]
}

/** The weapon a player would wish for: their own, or the best from a limited banner without one */
async function wishedWeapon(character, { bestWeapons }) {
  const { signatureWeapon } = await call('get_game_data', {
    name: character,
    kind: 'character',
  })
  if (
    signatureWeapon &&
    isLimited(
      await call('get_game_data', { name: signatureWeapon, kind: 'weapon' })
    )
  )
    return { name: signatureWeapon, refinement: 1, isSignature: true }
  const best = bestWeapons.find(isLimited)
  return best && { name: best.weapon, refinement: best.refinement }
}

/** What a character's constellations add to the team, without and with that weapon */
async function upgradesOf(character, team, last) {
  const inTeam = team.members.find((m) => m.character === character)
  const wished = await wishedWeapon(character, inTeam)
  const { name, refinement } = wished ?? {}
  const played = await byConstellation(
    character,
    team,
    wished && { name, refinement },
    last
  )
  const { searched } = played
  const rotations = otherRotations(team.rotation, played)
  const [free, withWeapon] = [played.free, played.onWeapon].map((best) =>
    best.map(({ dps }) => dps)
  )
  console.log(
    `${free.join(' ')}  ${character}${wished ? `, ${name}: ${withWeapon.join(' ')}` : ''}`
  )
  for (const { free = [], withWeapon = [], rotation } of rotations)
    console.log(
      `  ${free.includes(inTeam.constellation) ? 'BETTER FOR THE TEAM TOO, ' : ''}C${free.join('')}, on their weapon C${withWeapon.join('')}: ${rotation}`
    )
  return {
    members: team.members.map((m) => m.character),
    free,
    ...(wished && { weapon: wished, withWeapon }),
    ...(searched.length && { searched }),
    ...(rotations.length && { rotations }),
  }
}

const known = await knownTeams()
const asked = keepsTeams ? [] : known.filter(({ members }) => isAsked(members))
console.log(`${asked.length} of ${known.length} teams`)
const before =
  (keepsTeams || isTeamsOnly || only.length) && existsSync(TEAMS)
    ? readTeams()
    : undefined
const kept = (before?.teams ?? []).filter(
  ({ members }) => keepsTeams || !isAsked(members.map((m) => m.character))
)
const teams = [...kept, ...(await each(asked, answerOf))].sort(
  (a, b) => b.dps - a.dps
)
const upgrades = { ...before?.upgrades }
/** A team with another rotation now: its former one stays known for the constellations it was played at */
for (const { members, rotation, opener } of before?.teams ?? []) {
  const order = members.map((m) => m.character).join()
  const now = teams.find(
    (team) => team.members.map((m) => m.character).join() === order
  )
  if (!now || now.rotation === rotation) continue
  for (const [character, byRole] of Object.entries(upgrades))
    upgrades[character] = Object.fromEntries(
      Object.entries(byRole).map(([id, table]) => [
        id,
        table.members.join() === order
          ? withFormer(table, { rotation, opener })
          : table,
      ])
    )
}
function withFormer(table, { rotation, opener }) {
  const { rotations = [] } = table
  const playedAt = (on) =>
    (table[on] ?? []).flatMap((_, constellation) =>
      rotations.some((each) => each[on]?.includes(constellation))
        ? []
        : [constellation]
    )
  const [free, withWeapon] = [playedAt('free'), playedAt('withWeapon')]
  if (!free.length && !withWeapon.length) return table
  const former = {
    rotation,
    ...(opener && { opener }),
    ...(free.length && { free }),
    ...(withWeapon.length && { withWeapon }),
  }
  return { ...table, rotations: [...rotations, former] }
}

const lines = (entries) => entries.map((entry) => `    ${entry}`).join(',\n')
const byName = (values) =>
  lines(
    Object.entries(values)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([name, value]) => `${JSON.stringify(name)}: ${JSON.stringify(value)}`
      )
  )
// (a line for each, so that a change shows whom it is about)
function save() {
  const all = {
    generated: new Date().toISOString().slice(0, 10),
    version,
    game: GAME_VERSION,
    teams,
    upgrades,
  }
  const written = isBeta ? onlyBeta(all, readJson(TEAMS)) : all
  writeFileSync(
    isBeta ? TEAMS_BETA : TEAMS,
    `{
  "generated": "${written.generated}",
  "version": "${written.version}",
  "game": "${written.game}",
  "teams": [
${lines(written.teams.map((team) => JSON.stringify(team)))}
  ],
  "upgrades": {
${byName(written.upgrades)}
  }
}
`
  )
  const { teams: ranked, ...names } = packRankings(
    Object.fromEntries(
      written.teams
        .map(({ members }) => teamId(members.map((m) => m.character)))
        .filter((id) => rankings[id])
        .sort()
        .map((id) => [id, rankings[id]])
    )
  )
  writeFileSync(
    rankingsFile,
    `{
${Object.entries(names)
  .map(([of, list]) => `  "${of}": ${JSON.stringify(list)},`)
  .join('\n')}
  "teams": {
${byName(ranked)}
  }
}
`
  )
}

save()
const characters = isTeamsOnly
  ? []
  : [
      ...new Set(
        teams.flatMap(({ members }) => members.map((m) => m.character))
      ),
    ].sort()
const released = readJson(TEAMS)
const changed = new Set(
  onlyBeta({ teams, upgrades }, released).teams.map(({ members }) =>
    teamId(members.map((m) => m.character))
  )
)
/** What is known of someone: in a beta that does not change them, the released game's too */
const changedKits = new Set([...beta.characters, ...(beta.kitUpdates ?? [])])
const tablesOf = (character) => [
  ...Object.values(upgrades[character] ?? {}),
  ...(isBeta && !changedKits.has(keyOf(character))
    ? Object.values(released.upgrades[character] ?? {})
    : []),
]
/**
 * What is known of someone in the team as it is now: a rotation found for their constellations can
 * have become its own, which is no other one then. Nothing, where the rest was played with the one
 * it had before.
 */
function stillRight(table, { team }) {
  const { rotations = [], ...numbers } = table
  const isOwn = ({ rotation }) => rotation === team.rotation
  if (!rotations.some(isOwn)) return table
  const others = rotations.filter((each) => !isOwn(each))
  const isListed = (on) =>
    (numbers[on] ?? []).every((_, constellation) =>
      rotations.some((each) => each[on]?.includes(constellation))
    )
  if (!isListed('free') || !isListed('withWeapon')) return undefined
  return { ...numbers, ...(others.length && { rotations: others }) }
}
const isChanged = ({ members }) =>
  changed.has(teamId(members.map((m) => m.character)))
const isDue = (character, roles) => {
  const known = upgrades[character] ?? {}
  if (isMissingOnly)
    return (
      isAsked([character]) &&
      (Object.keys(known).length !== roles.length ||
        !roles.every(
          ({ id, teams: [best] }) =>
            hasNumbersFor(best, known[id]) &&
            stillRight(known[id], best) === known[id]
        ))
    )
  return isBeta && !named.length
    ? roles.some(({ teams: [best] }) => isChanged(best.team))
    : isAsked([character])
}
for (const character of characters) {
  const roles = rolesIn(character, teams)
  if (!isDue(character, roles)) continue
  const last = tablesOf(character)
  const byRole = {}
  for (const {
    id,
    teams: [best],
  } of roles) {
    const known = last.find((each) =>
      isMissingOnly
        ? hasNumbersFor(best, each)
        : each.members.join() ===
          best.team.members.map((m) => m.character).join()
    )
    byRole[id] =
      (isMissingOnly && known && stillRight(known, best)) ||
      (await upgradesOf(character, best.team, known))
  }
  upgrades[character] = byRole
  save()
}
if (!isBeta) writeExample(teams)
writeOtherRotations({ teams, upgrades })
await close()
console.log(`${teams.length} teams`)
