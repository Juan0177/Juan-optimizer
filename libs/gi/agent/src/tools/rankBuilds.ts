import type {
  KqmOption,
  KqmWeaponSource,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmWeaponSource } from '@genshin-optimizer/engine/optimizers/kqm'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import { STAGES } from '../completeTeam'
import type { AgentCall } from '../context'
import { mainStatName } from '../describe'
import { equippedMember } from '../inventory'
import type { AgentNames } from '../names'
import { rotationNote, withRotation } from '../rotations'
import { standardBuilds } from '../standardBuilds'
import type { AskedMember, AskedTeam } from '../team'
import { askedTeam, keysOf, teamInputOf } from '../team'

const TOP = 10

const SOURCES: Record<KqmWeaponSource, string> = {
  gacha: 'limited banner',
  starglitter: 'Starglitter shop',
  standard: 'standard wishes',
  bp: 'Battle Pass',
  craft: 'craftable',
  event: 'past event',
  fishing: 'fishing',
  quest: 'quest',
  console: 'console',
}

const mainNames = ({ mains }: KqmOption) =>
  [mains.sands, mains.goblet, mains.circlet].map(mainStatName).join(' / ')

const setNames = ({ sets }: KqmOption, names: AgentNames) =>
  Object.entries(sets)
    .map(([key, count]) => `${count} ${names.setName(key as ArtifactSetKey)}`)
    .join(' + ')

/** A ranking's best options, as shares of the best one that meets everyone's Energy needs */
function ranked<Named extends object>(
  options: readonly KqmOption[],
  top: number,
  seconds: number,
  names: AgentNames,
  named: (option: KqmOption) => Named
) {
  const best =
    options.find((option) => !option.unmet)?.total ?? options[0]?.total ?? 1
  return options
    .filter((option) => !option.compare)
    .slice(0, top)
    .map((option) => ({
      ...named(option),
      teamDps: Math.round(option.total / seconds),
      percentOfBest: Math.round((1000 * option.total) / best) / 10,
      mainStats: mainNames(option),
      ...(option.unmet && { missesEnergyNeeds: true }),
      ...(option.takenFrom && {
        takenFrom: names.characterName(option.takenFrom),
      }),
    }))
}

/**
 * A team with this member's build open where it is given in full, as an answer's team is: there
 * would be nothing to rank. A weapon or a set given alone stays.
 */
function withOpenBuild(team: AskedTeam, key: CharacterKey) {
  const isGiven = ({ characterKey, build }: AskedMember) =>
    characterKey === key && !!build.weapon && !!(build.sets ?? build.stats)
  return {
    isOpened: team.members.some(isGiven),
    team: {
      ...team,
      members: team.members.map((member) =>
        isGiven(member) ? { ...member, build: { mains: {} } } : member
      ),
    },
  }
}

export async function rankBuilds(
  { rankFor, top = TOP, ...input }: AgentInput<'rank_builds'>,
  { names, host, report, isCancelled }: AgentCall
): Promise<AgentAnswer> {
  const given = askedTeam(input, names, (key) =>
    equippedMember(host.database, key, names)
  )
  const key = names.character(rankFor)
  if (!keysOf(given).includes(key))
    throw new AgentError(
      `${names.characterName(key)} is not in this team: ${keysOf(given).map(names.characterName).join(', ')}.`
    )
  const { team: asked, isOpened } = withOpenBuild(given, key)
  const options = { gender: host.database.gender, isCancelled }
  if (!asked.rotation) report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, options)
  const from = asked.rotation ? 0 : 0.25
  const run = await standardBuilds(team, names, {
    ...options,
    everyWeaponOf: key,
    onStep: ({ stage, progress }) =>
      report({
        progress: from + (1 - from) * progress,
        message: STAGES[stage],
      }),
  })
  const ranking = run?.result.rankings[key]
  if (!run || !ranking)
    throw new Error('No builds could be found for this team.')
  const { result, teamOpt } = run
  const seconds = result.played?.rotationTime ?? teamOpt.rotationTime ?? 20
  const character = names.characterName(key)
  const weapons = ranked(ranking.weapons, top, seconds, names, (option) => ({
    weapon: names.weaponName(option.weapon.key),
    refinement: option.weapon.refinement,
    rarity: getWeaponStat(option.weapon.key).rarity,
    from: SOURCES[kqmWeaponSource(option.weapon.key)],
    sets: setNames(option, names),
  }))
  const artifactSets = ranked(ranking.sets, top, seconds, names, (option) => ({
    sets: setNames(option, names),
    weapon: names.weaponName(option.weapon.key),
  }))
  const teamDps = Math.round(result.after.total / seconds)
  const assumptions = [
    ...(source ? [rotationNote(source)] : []),
    ...(isOpened
      ? [
          `${character}'s own weapon and artifacts were given in full, so they were left out and everything was ranked. Give only a weapon, or only a set, to keep it.`,
        ]
      : []),
  ]
  const notes = (option: (typeof weapons | typeof artifactSets)[number]) =>
    `${option.missesEnergyNeeds ? ', not enough Energy' : ''}${option.takenFrom ? `, taken from ${option.takenFrom}` : ''}`
  return {
    data: {
      character,
      weapons,
      artifactSets,
      teamDps,
      rotationSeconds: seconds,
      team: teamInputOf(team, names),
      assumptions,
    },
    text: [
      `${character} in ${keysOf(team).map(names.characterName).join(' / ')}, ranked by the team's DPS (100% = ${teamDps.toLocaleString('en-US')}). KQM-standard artifacts, limited 5★ weapons at R1. Differences under about 2% are ties.`,
      'Weapons, each with its best artifacts:',
      ...weapons.map(
        (option, i) =>
          `${i + 1}. ${option.weapon} R${option.refinement} (${option.rarity}★, ${option.from}): ${option.percentOfBest}%${notes(option)}; ${option.sets}, ${option.mainStats}`
      ),
      `Artifact sets, with ${artifactSets[0]?.weapon}:`,
      ...artifactSets.map(
        (option, i) =>
          `${i + 1}. ${option.sets}: ${option.percentOfBest}%${notes(option)}; ${option.mainStats}`
      ),
      `Rotation: ${team.rotation}`,
      ...assumptions,
    ].join('\n'),
  }
}
