import type {
  TeamOptMemberOptions,
  TeamOptOption,
  TeamOptResult,
  TeamOptShortfall,
  TeamOptSolver,
  TeamOptStage,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  initStatus,
  runTeamOpt,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import type { AgentInput } from '../catalog'
import type { LimitsInput, TeamInput } from '../catalog/inputs'
import type { AgentAnswer, AgentGear } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { mainStatName, percentGain, thousands } from '../describe'
import { tabRotation } from '../fight'
import {
  equippedMember,
  inventoryCopy,
  nothingLoaded,
  wearerName,
} from '../inventory'
import { poolSettings, setLimits } from '../limits'
import type { AgentNames } from '../names'
import type { PlayArgs } from '../play'
import { automaticSettings } from '../play'
import { playedAnswer } from '../playedAnswer'
import { rotationNote, withRotation } from '../rotations'
import type { WholeTeam } from '../team'
import { askedTeam, keysOf, rotationNames, teamJson } from '../team'
import { createTeam, teamFromJson } from '../teamDatabase'

/** A member's best artifacts, found on this thread: a server has no page to keep smooth */
const solve: TeamOptSolver = async (input) => {
  const setup = preprocess({
    arts: compactArtifacts(input.arts, input.mainStatAssumptionLevel, false),
    optimizationTarget: input.objective,
    constraints: input.constraints,
    exclusion: input.exclusion,
    topN: input.topN ?? 1,
  })
  const [best, ...more] = solveLocal(setup, {}).builds
  return (
    best && {
      value: best.value,
      artifactIds: best.artifactIds,
      more: more.map(({ value, artifactIds }) => ({ value, artifactIds })),
    }
  )
}

const STAGES: Record<TeamOptStage, string> = {
  find: 'Searching artifacts',
  improve: 'Improving the builds',
  swap: 'Trying exchanges between members',
  check: 'Checking for better builds',
}

/** The members as asked, in a copy of the inventory; a weapon named must be the player's */
function preparedInventory(
  source: ArtCharDatabase,
  team: WholeTeam,
  names: AgentNames
) {
  const database = inventoryCopy(source)
  const { members } = teamFromJson(teamJson(team, names, { builds: false }))
  for (const {
    characterKey,
    level,
    ascension,
    constellation,
    talent,
  } of members)
    database.chars.set(characterKey, {
      level,
      ascension,
      constellation,
      talent,
    })
  for (const { characterKey, build } of team.members) {
    const worn = database.weapons.get(
      database.chars.get(characterKey)?.equippedWeapon
    )
    const { weapon } = build
    if (!weapon || worn?.key === weapon.key) continue
    const [own] = database.weapons.values
      .filter(({ key }) => key === weapon.key)
      .sort((a, b) => b.refinement - a.refinement || b.level - a.level)
    if (!own)
      throw new AgentError(
        `The player has no ${names.weaponName(weapon.key)}. simulate_team can play it all the same.`
      )
    database.weapons.set(own.id, {
      location: charKeyToLocCharKey(characterKey),
    })
  }
  return database
}

const shown = (path: readonly string[], value: number) => {
  const stat = path.at(-1) ?? ''
  return stat.endsWith('_')
    ? `${(value * 100).toFixed(1)}% ${mainStatName(stat)}`
    : `${Math.round(value)} ${mainStatName(stat)}`
}

/** Each stat once: a teammate's build that moves it can miss the same minimum by more */
const nearest = (missed: readonly TeamOptShortfall[]) => [
  ...new Map(
    [...missed]
      .sort((a, b) => a.value - b.value)
      .map((shortfall) => [shortfall.path.join(), shortfall])
  ).values(),
]

const shortOf = (
  shortfalls: Partial<Record<CharacterKey, TeamOptShortfall[]>>,
  names: AgentNames
) =>
  Object.entries(shortfalls).flatMap(([key, missed]) =>
    nearest(missed ?? []).map(
      ({ path, value, min }) =>
        `${names.characterName(key as CharacterKey)} needs ${shown(path, min)} and gets ${shown(path, value)}.`
    )
  )

const isEnergy = ({ path }: TeamOptShortfall) => path.at(-1) === 'enerRech_'

/** Minimums no build reaches: the Energy the rotation takes, the player's own "minStats" or both */
function unmetText(
  { shortfalls }: TeamOptRequirementsUnmet,
  limits: Record<string, LimitsInput>,
  names: AgentNames
) {
  const missed = Object.values(shortfalls).flat()
  const isShortOfEnergy = missed.some(isEnergy)
  const goals = [
    ...(isShortOfEnergy ? ["charge everyone's Bursts in time"] : []),
    ...(missed.every(isEnergy) ? [] : ['reach the "minStats" asked for']),
  ]
  const ways = [
    ...(Object.keys(limits).length ? ['looser "limits"'] : []),
    ...(isShortOfEnergy ? ['a rotation with that Burst as "Q?"'] : []),
    'another weapon',
  ]
  return `No builds from these artifacts ${goals.join(' and ')}. ${shortOf(shortfalls, names).join(' ')} Try ${ways.join(', ')}, or useOthersArtifacts.`
}

/** What a search that found nothing ran into, for the player to change */
function explained(
  error: unknown,
  limits: Record<string, LimitsInput>,
  names: AgentNames
): unknown {
  if (error instanceof TeamOptRequirementsUnmet)
    return new AgentError(unmetText(error, limits, names))
  if (error instanceof TeamOptSetRulesUnmet)
    return new AgentError(
      `No builds from these artifacts keep to the sets "limits" allows ${error.characterKeys.map(names.characterName).join(' and ')}. Allow more sets there, or try useOthersArtifacts.`
    )
  if (error instanceof TeamOptSlotsUnfilled)
    return new AgentError(
      `There are not enough artifacts: ${Object.entries(error.slots)
        .map(
          ([key, slots]) =>
            `${names.characterName(key as CharacterKey)} has none for ${slots?.map(({ slotKey }) => slotKey).join(', ')}`
        )
        .join(
          '; '
        )}. A GOOD file has all of a player's artifacts, a UID only those on show.`
    )
  if (error instanceof TeamOptSettingsError)
    return new AgentError(error.message)
  return error
}

const wearerOf = ({ location }: { location: string }, names: AgentNames) => {
  const wornBy = wearerName(location, names)
  return wornBy ? { wornBy } : {}
}

const pieceOf = (
  piece: ICachedArtifact,
  slot: ArtifactSlotKey,
  names: AgentNames
) => ({
  id: piece.id,
  slot,
  set: names.setName(piece.setKey),
  rarity: piece.rarity,
  level: piece.level,
  mainStat: piece.mainStatKey,
  substats: Object.fromEntries(
    piece.substats.flatMap(({ key: stat, value }) =>
      stat && value ? [[stat, value]] : []
    )
  ),
  ...wearerOf(piece, names),
})

/** What the members put on: pieces they do not wear already */
function changesOf(
  database: ArtCharDatabase,
  { builds, weapons }: TeamOptResult,
  keys: readonly CharacterKey[],
  names: AgentNames
) {
  return keys.flatMap((key) => {
    const location = charKeyToLocCharKey(key)
    const weapon = database.weapons.get(weapons[key])
    const artifacts = allArtifactSlotKeys.flatMap((slot) => {
      const piece = database.arts.get(builds[key]?.[slot])
      return piece && piece.location !== location
        ? [pieceOf(piece, slot, names)]
        : []
    })
    const isNewWeapon = weapon && weapon.location !== location
    return artifacts.length || isNewWeapon
      ? [
          {
            character: names.characterName(key),
            ...(isNewWeapon && {
              weapon: {
                name: names.weaponName(weapon.key),
                refinement: weapon.refinement,
                level: weapon.level,
                ...wearerOf(weapon, names),
              },
            }),
            artifacts,
          },
        ]
      : []
  })
}

type Change = ReturnType<typeof changesOf>[number]

const changeLines = ({ character, weapon, artifacts }: Change) => [
  `${character}:`,
  ...(weapon
    ? [
        `- weapon: ${weapon.name} R${weapon.refinement}${weapon.wornBy ? ` (from ${weapon.wornBy})` : ''}`,
      ]
    : []),
  ...artifacts.map(
    ({ id, slot, set, rarity, level, mainStat, substats, wornBy }) =>
      `- ${slot}: ${set} ${rarity}★ +${level}, ${mainStatName(mainStat)}; ${Object.entries(
        substats
      )
        .map(([stat, value]) => `${stat} ${value}`)
        .join(', ')}${wornBy ? ` (from ${wornBy})` : ''} [${id}]`
  ),
]

const RANKED = 5

/** A member's other weapons and sets, best first, as shares of the builds found */
function othersOf(
  database: ArtCharDatabase,
  key: CharacterKey,
  { best, weapons, sets }: TeamOptMemberOptions,
  names: AgentNames
) {
  const ranked = <Named extends object>(
    options: readonly TeamOptOption[],
    named: (option: TeamOptOption) => Named
  ) =>
    options
      .filter(({ artifactIds, unmet }) => artifactIds && !unmet)
      .slice(0, RANKED)
      .map((option) => ({
        ...named(option),
        percentOfBest: Math.round((1000 * option.value) / best) / 10,
      }))
  return {
    character: names.characterName(key),
    weapons: ranked(weapons, ({ weaponId }) => {
      const weapon = database.weapons.get(weaponId)!
      return {
        weapon: names.weaponName(weapon.key),
        refinement: weapon.refinement,
      }
    }),
    artifactSets: ranked(sets, ({ set, setPair }) => ({
      sets:
        setPair?.map((one) => `2 ${names.setName(one)}`).join(' + ') ??
        (set ? `4 ${names.setName(set as ArtifactSetKey)}` : 'no set bonus'),
    })),
  }
}

const otherLines = ({
  character,
  weapons,
  artifactSets,
}: ReturnType<typeof othersOf>) => {
  const listed = (
    options: readonly { percentOfBest: number }[],
    of: string[]
  ) =>
    options
      .map(({ percentOfBest }, i) => `${of[i]} ${percentOfBest}%`)
      .join(', ')
  return [
    ...(weapons.length
      ? [
          `- ${character}, weapons: ${listed(
            weapons,
            weapons.map(({ weapon, refinement }) => `${weapon} R${refinement}`)
          )}`,
        ]
      : []),
    ...(artifactSets.length
      ? [
          `- ${character}, sets: ${listed(
            artifactSets,
            artifactSets.map(({ sets }) => sets)
          )}`,
        ]
      : []),
  ]
}

const gearOf = ({ builds, weapons }: TeamOptResult): AgentGear =>
  Object.fromEntries(
    Object.entries(builds).map(([key, artifacts]) => {
      const weapon = weapons[key as CharacterKey]
      return [key, { artifacts: { ...artifacts }, ...(weapon && { weapon }) }]
    })
  )

/** Puts a result's gear on the members */
function equip(database: ArtCharDatabase, { builds, weapons }: TeamOptResult) {
  const each = Object.entries(builds) as [
    CharacterKey,
    NonNullable<TeamOptResult['builds'][CharacterKey]>,
  ][]
  for (const [key] of each)
    for (const id of Object.values(database.chars.get(key)!.equippedArtifacts))
      if (id) database.arts.set(id, { location: '' })
  for (const [key, build] of each) {
    const location = charKeyToLocCharKey(key)
    for (const id of Object.values(build))
      if (id) database.arts.set(id, { location })
  }
  for (const [key, id] of Object.entries(weapons))
    if (id)
      database.weapons.set(id, {
        location: charKeyToLocCharKey(key as CharacterKey),
      })
}

export async function optimizeArtifacts(
  options: AgentInput<'optimize_artifacts'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { keep = [], limits = {}, rankOthers = false, ...input } = options
  const { names, host, report, isCancelled } = call
  if (!host.database.arts.keys.length) throw nothingLoaded(host)
  if (input.members.some(({ artifacts, stats }) => artifacts || stats))
    throw new AgentError(
      'Leave artifacts and stats out here: this finds them. To play a given build, use simulate_team.'
    )
  const own: TeamInput = {
    ...input,
    members: input.members.map((member) => ({ ...member, equipped: true })),
  }
  const asked = askedTeam(own, names, (key) => equippedMember(host, key, names))
  const kept = keep.map(names.character)
  if (!asked.rotation) report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, {
    gender: host.database.gender,
    isCancelled,
  })
  const database = preparedInventory(host.database, team, names)
  const worn = (): WholeTeam => ({
    ...team,
    members: keysOf(team).map((key) =>
      equippedMember({ ...host, database }, key, names)
    ),
  })
  const before = await playedAnswer(worn(), call)
  const play: PlayArgs = {
    database,
    teamId: createTeam(database, team, names, { builds: false }),
    gender: host.database.gender,
    names: rotationNames(team, names),
    text: team.rotation,
    saved: tabRotation(team),
  }
  setLimits(database, play.teamId, limits, names)
  const teamOpt: TeamOpt = {
    ...automaticSettings(play),
    keep: kept,
    ...poolSettings(database, options, names),
  }
  const status = initStatus()
  let found: TeamOptResult | undefined
  const rankings: Partial<Record<CharacterKey, TeamOptMemberOptions>> = {}
  const from = asked.rotation ? 0.05 : 0.3
  try {
    await runTeamOpt(
      database,
      {
        teamId: play.teamId,
        gender: host.database.gender,
        teamOpt,
        attackStates: before.attackStates,
        rotation: {
          names: play.names,
          text: play.text,
          ...play.saved,
        },
        maxWorkers: 1,
        lowImpact: false,
        ranking: rankOthers,
      },
      status,
      {
        onResult: (result) => {
          found = result
        },
        onOptions: (key, ranking) => {
          rankings[key] = ranking
        },
        onStep: () => {
          const { step } = status
          if (step)
            report({
              progress: from + (0.95 - from) * step.progress,
              message: `${STAGES[step.stage]}: ${names.characterName(step.characterKey)}`,
            })
        },
      },
      isCancelled,
      undefined,
      solve
    )
  } catch (error) {
    throw explained(error, limits, names)
  }
  if (!found) throw new Error('The search ended without a result.')
  const changes = changesOf(database, found, keysOf(team), names)
  const others = keysOf(team).flatMap((key) => {
    const ranked = rankings[key]
    return ranked ? [othersOf(database, key, ranked, names)] : []
  })
  equip(database, found)
  const after = await playedAnswer(worn(), call, 'Optimized with own artifacts')
  const gain = after.outcome.dps / before.outcome.dps - 1
  const gainPercent = Math.round(gain * 1000) / 10
  const assumptions = source ? [rotationNote(source)] : []
  return {
    data: {
      dpsBefore: before.outcome.dps,
      dpsAfter: after.outcome.dps,
      gainPercent,
      changes,
      ...(others.length && { otherOptions: others }),
      ...after.data,
      assumptions,
    },
    text: [
      changes.length
        ? `${thousands(before.outcome.dps)} DPS as equipped, ${thousands(after.outcome.dps)} with the best of these artifacts (${percentGain(after.outcome.dps, before.outcome.dps)}). To change:`
        : `The team already wears the best of these artifacts: ${thousands(before.outcome.dps)} DPS.`,
      ...changes.flatMap(changeLines),
      ...(others.length
        ? [
            '',
            "Their other options, each with its best artifacts and the rest of the team as found (100% = this team's DPS):",
            ...others.flatMap(otherLines),
          ]
        : []),
      '',
      after.text(assumptions),
    ].join('\n'),
    link: after.link,
    picture: after.picture,
    gear: gearOf(found),
  }
}
