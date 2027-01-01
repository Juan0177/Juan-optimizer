import type {
  BurstPaces,
  RotationEditKinds,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  likelyMain,
  mainMember,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { openerCounted, rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  FoundRotation,
  RunFailure,
  SearchOutcome,
} from '@genshin-optimizer/gi/rotation-search'
import {
  LONGEST_ROTATION,
  listedRotations,
  NoFirstBuilds,
  startRotationSearch,
  yoursToBeat,
} from '@genshin-optimizer/gi/rotation-search'
import type { AgentInput } from '../catalog'
import { MOST_SEARCH_SECONDS } from '../catalog/inputs'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { percentGain, thousands } from '../describe'
import { memberNamed, tabRotation } from '../fight'
import { equippedMember } from '../inventory'
import { knownRotation } from '../knownTeams'
import type { AgentNames } from '../names'
import { playedAnswer } from '../playedAnswer'
import { knownRotationSource } from '../rotations'
import { standardTeam, withStandardBuilds } from '../standardBuilds'
import type { AskedTeam, RotationSource, WholeTeam } from '../team'
import { askedTeam, isWhole, keysOf, rotationNames } from '../team'
import { scratchTeam } from '../teamDatabase'
import { assumptionsOf, buildsNote } from './simulateTeam'

const SECONDS = 30
/** With fewer rotations tried than this, a longer search often finds a clearly better one */
const FEW = 1000
/**
 * It is told to stop this long after its time (s): the first builds and the last ones come on top
 * of it, and some clients give a call up after a minute
 */
const MORE_SECONDS = 20
/** Others listed beside the best one */
const LISTED = 4
/** One that does less than this share more than the one it started from is no better */
const TIE = 0.005

/** The rotation a search starts from: the one given, else a guide's for these members */
function startOf(asked: AskedTeam): {
  team: AskedTeam
  source?: RotationSource
} {
  const known = asked.rotation ? undefined : knownRotation(asked.members)
  if (!known) return { team: asked }
  const { text: rotation, opener } = known
  return {
    team: { ...asked, rotation, ...(opener && { opener }) },
    source: knownRotationSource(known),
  }
}

/** The team to search with: on the builds it has, where all are given, else on KQM-standard ones */
function searchedTeam(team: AskedTeam, names: AgentNames) {
  if (!team.members.every(({ build }) => isWhole(build)))
    return { tab: 'kqm' as const, ...standardTeam(team, names) }
  const { database, teamId } = scratchTeam(team, names)
  const saved = database.teams.get(teamId)!.teamOpt!
  return {
    tab: 'team' as const,
    database,
    teamId,
    teamOpt: { ...saved, energySource: 'calculator' as const },
  }
}

const longer = (seconds: number) => Math.min(MOST_SEARCH_SECONDS, seconds * 4)

/** Why no rotation of this team got builds, for the player to change */
function explained(
  failure: RunFailure,
  { rotation = '' }: AskedTeam,
  names: AgentNames
) {
  if (failure.type === 'unplayable')
    return new AgentError(
      failure.isWritten
        ? `The rotation "${rotation.slice(0, 200)}" has no actions to play. Leave it out, or write it as get_guide "rotation" says.`
        : 'No rotation could be made for this team: give one to start from.'
    )
  if (failure.type === 'requirements') {
    const short = Object.keys({ ...failure.kept, ...failure.shortfalls })
    return new AgentError(
      `No rotation tried charges everyone's Bursts in time with these builds${short.length ? `: ${short.map((key) => names.characterName(key as CharacterKey)).join(', ')} would need more Energy Recharge` : ''}. Leave their weapon or artifacts out to have them chosen.`
    )
  }
  return new Error(
    `no builds were found to start with (${JSON.stringify(failure)})`
  )
}

/** A rotation found as the whole team that plays it */
const teamOf = (
  { text, opener, run }: FoundRotation,
  team: AskedTeam
): WholeTeam => {
  const { opener: _, ...rest } = team
  return {
    ...(run?.tab === 'kqm' ? withStandardBuilds(rest, run.result) : rest),
    rotation: text,
    ...(opener?.text.trim() && { opener: opener.text.trim() }),
  }
}

/** Why the rotation it was to start from is not what others are measured by, for the player */
function leftOut(
  { rotation = '' }: AskedTeam,
  members: ReturnType<typeof rotationNames>,
  main: CharacterKey,
  names: AgentNames
) {
  const its = mainMember(rotationWords(rotation, members))
  return its && its !== main
    ? `${names.characterName(its)} is its main DPS, not ${names.characterName(main)}`
    : 'no builds found charge its Bursts in time'
}

/** How the best one stands beside the one the search started from */
const beside = (
  { dps, time, isLong, hasOtherBursts, short }: FoundRotation,
  best: number,
  from: string
) =>
  isLong || hasOtherBursts
    ? `. ${from[0]!.toUpperCase()}${from.slice(1)} ${isLong ? `takes ${time} s, longer than asked for,` : 'uses its Bursts otherwise than asked for'} and does ${thousands(dps)}`
    : `, against ${thousands(dps)} for ${from}${short ? ', which is short of Energy' : ''} (${percentGain(best, dps)})`

const editsOf = (kinds: readonly (keyof RotationEditKinds)[]) =>
  Object.fromEntries(
    Object.keys(allRotationEdits).map((kind) => [
      kind,
      kinds.includes(kind as keyof RotationEditKinds),
    ])
  ) as unknown as RotationEditKinds

/** How often members are to use their Bursts; none: as the search finds best */
function pacesOf(
  asked: AgentInput<'search_rotations'>['bursts'],
  members: readonly CharacterKey[],
  names: AgentNames
): BurstPaces | undefined {
  const paces = Object.entries(asked ?? {}).map(([name, pace]) => [
    memberNamed(name, members, names, 'bursts'),
    pace,
  ])
  return paces.length ? Object.fromEntries(paces) : undefined
}

const rotationOf = ({ text, opener, dps, time }: FoundRotation) => ({
  dps: Math.round(dps),
  rotationSeconds: time,
  rotation: text,
  ...(opener?.text.trim() && { opener: opener.text.trim() }),
})

type ListedRotation = ReturnType<typeof rotationOf>

const rotationLine = (
  { dps, rotationSeconds, rotation, opener }: ListedRotation,
  best: number
) =>
  `- ${thousands(dps)} DPS (${percentGain(dps, best)}), ${rotationSeconds} s: ${rotation}${opener ? ` (first: ${opener})` : ''}`

export async function searchRotations(
  {
    mainDps,
    seconds = SECONDS,
    longest,
    onlyChange,
    bursts,
    ...input
  }: AgentInput<'search_rotations'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host, report, isCancelled } = call
  const began = Date.now()
  const asked = askedTeam(input, names, (key) =>
    equippedMember(host, key, names)
  )
  const { team, source } = startOf(asked)
  const members = rotationNames(team, names)
  const main = mainDps
    ? names.character(mainDps)
    : likelyMain(team.rotation ?? '', members)
  if (!keysOf(team).includes(main))
    throw new AgentError(`${names.characterName(main)} is not in the team.`)

  const written = mainMember(rotationWords(team.rotation ?? '', members))
  if (onlyChange && written !== main)
    throw new AgentError(
      `To change only a part of a rotation, give one with ${names.characterName(main)} as its main DPS${written ? ` (this one has ${names.characterName(written)})` : ''}.`
    )

  const paces = pacesOf(bursts, keysOf(team), names)
  if (onlyChange && paces)
    throw new AgentError(
      '"bursts" is for new rotations: leave "onlyChange" out, or write the Bursts into the rotation ("Q" every rotation, "Q?" every other one).'
    )

  let startedAt: number | undefined
  let best = 0
  let tried = 0
  const tell = (message: string) => {
    const share = startedAt
      ? Math.min(1, (Date.now() - startedAt) / (seconds * 1000))
      : 0
    report({ progress: startedAt ? 0.1 + 0.8 * share : 0.02, message })
  }
  tell('Finding builds to start with')
  const saved = tabRotation(team)
  let outcome: SearchOutcome
  try {
    outcome = await startRotationSearch({
      ...searchedTeam(team, names),
      gender: host.database.gender,
      names: members,
      text: team.rotation ?? '',
      counted: openerCounted(saved.timing),
      saved,
      main,
      ...(onlyChange
        ? { only: editsOf(onlyChange) }
        : longest !== 'any' && {
            longest: longest ?? LONGEST_ROTATION,
            asLongAsYours: longest === undefined,
          }),
      bursts: paces,
      seconds,
      isCancelled,
      isStopped: () => Date.now() - began > (seconds + MORE_SECONDS) * 1000,
      onStarted: () => {
        startedAt = Date.now()
      },
      onView: ({ found, yours, played }) => {
        best = Math.max(best, found[0]?.dps ?? 0, yours?.dps ?? 0)
        tried = played
        if (best)
          tell(
            `Best so far ${thousands(best)} DPS, ${thousands(tried)} rotations tried`
          )
      },
    })
  } catch (error) {
    throw error instanceof NoFirstBuilds
      ? explained(error.failure, team, names)
      : error
  }
  const { found, yours, played, ended } = outcome
  const toBeat = yoursToBeat(yours, !!onlyChange)
  const listed = listedRotations(
    found.filter(({ run }) => run),
    toBeat,
    LISTED + 1
  )
  const isBetter =
    !!listed[0] && (!toBeat || listed[0].dps > toBeat.dps * (1 + TIE))
  const top = isBetter ? listed[0] : (yours ?? listed[0])
  if (!top)
    throw new AgentError(
      ended === 'converged'
        ? `None of the ${thousands(played)} rotations tried can be used: each is too long${paces ? ', cannot use the Bursts as asked for' : ''}, or has moves that are not calculated yet. Give a "rotation" to start from.`
        : `Nothing was found in ${seconds} s: this computer needs longer. Try "seconds": ${longer(seconds)}.`
    )
  report({ progress: 0.95, message: 'Playing the best one' })
  const shown = await playedAnswer(
    teamOf(top, team),
    call,
    buildsNote(input, asked)
  )
  const { dps } = shown.outcome
  const others = isBetter ? listed.slice(1).map(rotationOf) : []
  const start = yours && rotationOf(yours)
  const from = source?.name
    ? `the one from ${source.name}`
    : 'the rotation given'
  const headline =
    top === yours
      ? `No rotation found in ${seconds} s (${thousands(played)} tried) beats ${from}: ${thousands(dps)} DPS.`
      : `Best of ${thousands(played)} rotations tried in ${seconds} s: ${thousands(dps)} DPS${yours ? beside(yours, dps, from) : ''}.`
  const hint =
    played < FEW && seconds < MOST_SEARCH_SECONDS
      ? ` Few were tried, as this computer is slow or busy: "seconds": ${longer(seconds)} may find a better one.`
      : ''
  const assumptions = [
    ...(start && source?.name
      ? [
          `The search started from the rotation of ${source.name}${source.url ? ` (${source.url})` : ''}.`,
        ]
      : []),
    ...(!start && team.rotation
      ? [
          `The search started without ${from}: ${leftOut(team, members, main, names)}.`,
        ]
      : []),
    ...assumptionsOf(input, asked, { team: teamOf(top, team) }, names, host),
  ]
  return {
    data: {
      rotation: rotationOf(top).rotation,
      ...(top.opener?.text.trim() && { opener: top.opener.text.trim() }),
      rotationsTried: played,
      ...(start && {
        startedFrom: { ...start, ...(source && { source }) },
        gainPercent: Math.round((dps / start.dps - 1) * 1000) / 10,
      }),
      otherRotations: others,
      ...shown.data,
      assumptions,
    },
    text: [
      headline + hint,
      shown.text(assumptions),
      ...(others.length
        ? [
            'Others found:',
            ...others.map((rotation) => rotationLine(rotation, dps)),
          ]
        : []),
    ].join('\n'),
    link: shown.link,
    picture: shown.picture,
  }
}
