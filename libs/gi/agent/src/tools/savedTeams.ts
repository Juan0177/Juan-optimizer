import { swapFramesToPing } from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { parseTiming, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, Team } from '@genshin-optimizer/gi/db'
import { initCharTC, toBuildTc } from '@genshin-optimizer/gi/db'
import { enemyInBrief, fightInBrief } from '@genshin-optimizer/gi/team-link'
import type { AgentInput } from '../catalog'
import type { TeamInput } from '../catalog/inputs'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import type { AskedFight } from '../fight'
import { fightInputOf } from '../fight'
import { askedBuildOf } from '../inventory'
import type { AgentNames } from '../names'
import type { AskedMember } from '../team'
import { teamInputOf } from '../team'

const LISTED = 60

interface SavedTeam {
  id: string
  /** As the player named it; those without a name or with another's are told apart */
  name: string
  team: Team
  members: TeamOptMember[]
}

/** The player's teams, the last changed first */
function savedTeams(database: ArtCharDatabase, names: AgentNames): SavedTeam[] {
  const seen = new Map<string, number>()
  return database.teams.entries
    .filter(([id]) => !database.teams.isHiddenVersion(id))
    .sort(([, a], [, b]) => b.lastEdit - a.lastEdit)
    .flatMap(([id, team]) => {
      const members = teamOptMembers(database, id)
      if (!members.length) return []
      const name =
        team.name.trim() ||
        members.map((m) => names.characterName(m.characterKey)).join(' / ')
      const count = (seen.get(name) ?? 0) + 1
      seen.set(name, count)
      return [
        { id, name: count > 1 ? `${name} (${count})` : name, team, members },
      ]
    })
}

const rotationOf = (database: ArtCharDatabase, id: string) =>
  // (attacks entered by hand stand for no rotation)
  database.teams.getRotationField(id, 'UseAttacks') === '1'
    ? undefined
    : database.teams.getRotationField(id, 'Text')?.trim() || undefined

/** A member's own build: undefined for one that wears what it has equipped */
function ownBuild(
  database: ArtCharDatabase,
  { characterKey, loadoutDatum, artifactIds, weaponId, isTc }: TeamOptMember
): AskedMember | undefined {
  if (loadoutDatum.buildType === 'equipped') return undefined
  const tc = isTc ? database.buildTcs.get(loadoutDatum.buildTcId) : undefined
  const who = tc?.character ?? database.chars.get(characterKey)
  if (!who) return undefined
  const artifacts = Object.values(artifactIds).map((id) =>
    database.arts.get(id)
  )
  const weapon = database.weapons.get(weaponId)
  const { level, ascension, constellation, talent } = who
  return {
    characterKey,
    level,
    ascension,
    constellation,
    talent: { auto: talent.auto, skill: talent.skill, burst: talent.burst },
    build: tc
      ? askedBuildOf(tc)
      : askedBuildOf(
          toBuildTc(
            initCharTC(characterKey, weapon?.key ?? 'DullBlade'),
            weapon,
            artifacts
          ),
          (slot) => artifacts.some((artifact) => artifact?.slotKey === slot)
        ),
  }
}

const timingOf = (database: ArtCharDatabase, id: string) =>
  parseTiming(database.teams.getRotationField(id, 'Timing') ?? null)

const USUAL_ENEMY = JSON.stringify({ level: 100, resistance: 10 })

/** A saved team's fight as simulate_team takes it: what is as for any team goes unsaid */
function fightOf(
  database: ArtCharDatabase,
  id: string,
  team: Team
): AskedFight {
  const { energyCalculator, bonusStats, extraBuffsOff } = team.teamOpt ?? {}
  const enemy = enemyInBrief(team)
  const { rotations, countOpener, playerSkill, pingMs, swapFrames } = timingOf(
    database,
    id
  )
  const ping =
    pingMs ??
    (swapFrames === undefined ? undefined : swapFramesToPing(swapFrames))
  return {
    ...(JSON.stringify(enemy) !== USUAL_ENEMY && { enemy }),
    fight: fightInBrief(team, energyCalculator),
    ...(!extraBuffsOff && { buffs: bonusStats }),
    played: { rotations, countOpener, playerSkill, ping },
  }
}

/** A saved team as simulate_team takes it, and what of it that cannot say */
function inFull(
  database: ArtCharDatabase,
  { id, team, members }: SavedTeam,
  names: AgentNames
) {
  const rotation = rotationOf(database, id)
  const opener = database.teams.getRotationField(id, 'Opener')?.trim()
  const builds = members.map((member) => ownBuild(database, member))
  const written = teamInputOf(
    { members: builds.flatMap((build) => build ?? []) },
    names
  ).members
  const input: TeamInput = {
    members: members.map(({ characterKey }, i) =>
      builds[i]
        ? written.shift()!
        : { character: names.characterName(characterKey), equipped: true }
    ),
    ...(rotation && { rotation }),
    ...(rotation && opener && { opener }),
    ...fightInputOf(fightOf(database, id, team), names),
  }
  return { input, notes: leftOut(database, id) }
}

/** What of a team simulate_team has no input for: its page counts it, an agent's answer does not */
function leftOut(database: ArtCharDatabase, id: string) {
  return [
    ...(rotationOf(database, id)
      ? []
      : ['No rotation is written for it: simulate_team chooses one.']),
    ...(Object.keys(timingOf(database, id).edits).length
      ? [
          'Some of its actions have lengths of their own (Frame data): those are left out here, so its page shows another DPS.',
        ]
      : []),
  ]
}

function find(teams: readonly SavedTeam[], asked: string) {
  const wanted = asked.trim().toLowerCase()
  const same = teams.filter(({ name }) => name.toLowerCase() === wanted)
  const found = same.length
    ? same
    : teams.filter(({ name }) => name.toLowerCase().includes(wanted))
  if (found.length === 1) return found[0]!
  const listed = (found.length ? found : teams)
    .slice(0, 12)
    .map(({ name }) => `"${name}"`)
    .join(', ')
  throw new AgentError(
    found.length
      ? `"${asked}" could be several teams: ${listed}. Give the full name.`
      : `No saved team is called "${asked}". There are: ${listed}.`
  )
}

export function listTeams(
  { team: asked, with: others = [] }: AgentInput<'list_teams'>,
  { host: { database }, names }: AgentCall
): AgentAnswer {
  const teams = savedTeams(database, names)
  if (!teams.length)
    throw new AgentError(
      'No teams are saved here. simulate_team plays any team from its members’ names.'
    )
  if (asked !== undefined) {
    const saved = find(teams, asked)
    const { input, notes } = inFull(database, saved, names)
    return {
      data: { name: saved.name, team: input, notes },
      text: [
        `${saved.name}, as simulate_team, rank_builds, search_rotations and optimize_artifacts take it:`,
        JSON.stringify(input),
        ...notes,
      ].join('\n'),
    }
  }
  const keys = others.map(names.character)
  const fitting = teams
    .filter(({ members }) =>
      keys.every((key) => members.some((m) => m.characterKey === key))
    )
    .map(({ id, name, members }) => ({
      name,
      members: members.map((m) => names.characterName(m.characterKey)),
      hasRotation: !!rotationOf(database, id),
    }))
  const shown = fitting.slice(0, LISTED)
  return {
    data: { teams: shown, count: fitting.length },
    text: [
      `${fitting.length} saved team${fitting.length === 1 ? '' : 's'}${fitting.length > shown.length ? `, the last changed ${LISTED}` : ''}. With a team's name as "team", list_teams returns it in full.`,
      ...shown.map(
        ({ name, members, hasRotation }) =>
          `- ${name}: ${members.join(', ')}${hasRotation ? '' : ' (no rotation)'}`
      ),
    ].join('\n'),
  }
}
