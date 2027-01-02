import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { rotationAttacks, seenHits } from '@genshin-optimizer/engine/sim'
import {
  attackHitData,
  simTeamOf,
  simulateWritten,
  teamBurstEvery,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { hitRows } from '@genshin-optimizer/gi/team-play'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { percentGain, rounded, spaced, thousands } from '../describe'
import { playedAlone } from '../playedAnswer'
import { keysOf } from '../team'
import { wholeTeam } from '../wholeTeam'

type PlayedAlone = Awaited<ReturnType<typeof playedAlone>>
type Attacks = TeamOpt['attacks']
type Change = NonNullable<AgentInput<'list_attacks'>['change']>[number]

const CRITS = { average: 'avgHit', always: 'critHit', never: 'hit' } as const

const pathKey = (key: CharacterKey, path: readonly string[]) =>
  `${key}|${path.join('.')}`

/** Which of an attack's hits one is: "(2)" */
const NUMBER = / \(\d+\)$/

const lettersOf = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '')

/** What the simulation calls each attack, by its member and path */
function labelsOf({ hits }: Pick<SimulationResult, 'hits'>) {
  const labels = new Map<string, string>()
  for (const { characterKey, path, label } of hits) {
    const key = pathKey(characterKey, path)
    if (label && !labels.has(key)) labels.set(key, label.replace(NUMBER, ''))
  }
  return (key: CharacterKey, { path }: TeamOptAttack) =>
    labels.get(pathKey(key, path)) ?? spaced(path.join(' '))
}

/** The rotation as a timeline shows it */
function timelineOf({
  database,
  teamId,
  gender,
  names,
  text,
  saved,
  played,
}: PlayedAlone) {
  const members = teamOptMembers(database, teamId)
  const written = simulateWritten({
    text,
    ...saved,
    names,
    members,
    database,
    teamId,
    gender,
    team: simTeamOf(members, database),
    burstEvery: teamBurstEvery(played.teamOpt),
    openerWarning: (warning) => warning,
  })
  if (!written?.sim) throw new Error('The rotation could not be played.')
  return written
}

/** One hit of an attack: on average, without a CRIT and with one */
function rollsOf(
  { database, teamId, gender, played: { teamOpt } }: PlayedAlone,
  keys: readonly CharacterKey[]
) {
  const { bonusStats, ownBonusStats } = teamOptExtraBuffs(teamOpt, keys)
  return (characterKey: CharacterKey, attack: TeamOptAttack) => {
    const { rolls, hit } =
      attackHitData(database, teamId, gender, {
        attack,
        characterKey,
        onField: teamOpt.onField,
        bonusStats,
        ownBonusStats,
        rolls: true,
      }) ?? {}
    return rolls && { ...rolls, average: hit?.value ?? 0 }
  }
}

/** The attacks once an agent's changes are made to them */
function changedAttacks(
  attacks: Attacks,
  changes: readonly Change[],
  labelOf: ReturnType<typeof labelsOf>,
  { names }: AgentCall
): Attacks {
  const next: Attacks = { ...attacks }
  for (const { character, attack, hits, reaction, crits } of changes) {
    const key = names.character(character)
    const own = next[key] ?? []
    const isAsked = (one: TeamOptAttack) =>
      labelOf(key, one).toLowerCase() === attack.trim().toLowerCase()
    const count = own.reduce(
      (sum, one) => sum + (isAsked(one) ? seenHits(one) : 0),
      0
    )
    if (!count)
      throw new AgentError(
        `${names.characterName(key)} has no attack "${attack}" in this rotation: ${[...new Set(own.map((one) => `"${labelOf(key, one)}"`))].join(', ') || 'none at all'}.`
      )
    next[key] = own.map((one) =>
      isAsked(one)
        ? {
            ...one,
            ...(hits !== undefined && { hits: (one.hits * hits) / count }),
            ...(crits && { hitMode: CRITS[crits] }),
            ...(reaction && {
              reaction: reaction === 'none' ? undefined : reaction,
            }),
          }
        : one
    )
  }
  return next
}

/** What a played team hits with, and its DPS with some of that changed */
export async function listAttacks(
  { who, everyHit, change, ...input }: AgentInput<'list_attacks'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, report } = call
  const { team } = await wholeTeam(input, call)
  const keys = keysOf(team)
  const asked = who?.map((name) => names.character(name)) ?? keys
  report({ progress: 0.2, message: 'Playing the rotation' })
  const alone = await playedAlone(team, call)
  const { database, teamId, gender, played } = alone
  const { teamOpt, attackStates, seconds } = played
  const evaluate = (attacks: Attacks) =>
    evaluateTeamRotation(
      database,
      teamId,
      gender,
      teamOptCurrentSettings(
        database,
        teamId,
        { ...teamOpt, attacks },
        attackStates
      )
    )
  const written = timelineOf(alone)
  const labelOf = labelsOf(written.counted?.sim ?? written.sim)
  const isChanged = !!change?.length
  const attacks = isChanged
    ? changedAttacks(teamOpt.attacks, change, labelOf, call)
    : teamOpt.attacks
  const evaluation = isChanged ? evaluate(attacks) : played.evaluation
  if (!evaluation) throw new Error('The attacks could not be calculated.')
  report({ progress: 0.5, message: 'Reading each attack' })
  const oneHit = rollsOf(alone, keys)

  const groups = new Map<
    string,
    {
      character: string
      attack: string
      element?: string
      reaction?: string
      hits: number
      /** …with the second hits a Lunar reaction may have */
      counted: number
      damage: number
      normal: number
      crit: number
      shared: Map<CharacterKey, number>
    }
  >()
  for (const key of keys.filter((one) => asked.includes(one)))
    for (const [i, attack] of (attacks[key] ?? []).entries()) {
      const damage = evaluation.attacks[key]?.[i] ?? 0
      if (!(damage > 0) || !(attack.hits > 0)) continue
      const label = labelOf(key, attack)
      const { element, reaction } = attack
      const id = [key, label, element, reaction].join('|')
      const group = groups.get(id) ?? {
        character: names.characterName(key),
        attack: label,
        element,
        reaction,
        hits: 0,
        counted: 0,
        damage: 0,
        normal: 0,
        crit: 0,
        shared: new Map<CharacterKey, number>(),
      }
      const rolls = oneHit(key, attack)
      const scale = rolls?.average ? damage / rolls.average : 0
      group.hits += seenHits(attack)
      group.counted += attack.hits
      group.damage += damage
      group.normal += (rolls?.normal ?? 0) * scale
      group.crit += (rolls?.crit ?? 0) * scale
      const by = evaluation.shared?.[key]?.[i] ?? {}
      for (const from of keys) {
        const part = by[from]
        if (part) group.shared.set(from, (group.shared.get(from) ?? 0) + part)
      }
      groups.set(id, group)
    }
  const listed = [...groups.values()]
    .sort((a, b) => b.damage - a.damage)
    .map(
      ({
        hits,
        counted,
        damage,
        normal,
        crit,
        element,
        reaction,
        shared,
        ...own
      }) => ({
        ...own,
        ...(element && { element }),
        ...(reaction && { reaction }),
        hits: rounded(hits, 2),
        ...(counted > hits && {
          hitTwicePercent: rounded((100 * counted) / hits - 100),
        }),
        averageHit: rounded(damage / counted),
        ...(crit > normal && {
          withoutCrit: rounded(normal / counted),
          withCrit: rounded(crit / counted),
        }),
        damagePerRotation: rounded(damage),
        sharePercent: rounded((100 * damage) / evaluation.total, 1),
        ...(shared.size && {
          sharedBy: [...shared]
            .sort((a, b) => b[1] - a[1])
            .map(([from, part]) => ({
              character: names.characterName(from),
              percent: rounded((100 * part) / damage, 1),
            })),
        }),
      })
    )
  const dps = evaluation.total / seconds
  const before = played.evaluation.total / seconds

  const rows = everyHit
    ? hitsOf(written.sim, {
        attacksOf: (hitAttacks) =>
          rotationAttacks(
            { ...written.sim, samples: undefined },
            written.own,
            [],
            hitAttacks,
            written.explicitGear
          ),
        evaluate,
        oneHit,
        nameOf: names.characterName,
      }).filter(
        ({ character }) =>
          !who || asked.some((key) => names.characterName(key) === character)
      )
    : undefined
  return {
    data: {
      dps: rounded(dps),
      ...(isChanged && { dpsBefore: rounded(before) }),
      rotationSeconds: seconds,
      damagePerRotation: rounded(evaluation.total),
      attacks: listed,
      ...(rows && { everyHit: rows }),
    },
    text: [
      isChanged
        ? `${thousands(dps)} DPS with these changes, ${thousands(before)} without (${percentGain(dps, before)}).`
        : `${thousands(dps)} DPS, ${thousands(evaluation.total)} damage per ${seconds} s rotation. By attack:`,
      ...listed.map(
        (one) =>
          `- ${one.character}, ${one.attack}${one.element ? ` (${[one.element, one.reaction].filter(Boolean).join(', ')})` : ''}: ${one.hits} × ${thousands(one.averageHit)}${one.withCrit ? ` (${thousands(one.withoutCrit!)} without a CRIT, ${thousands(one.withCrit)} with)` : ''}${one.hitTwicePercent ? `, ${one.hitTwicePercent}% hit twice` : ''}, ${one.sharePercent}%${one.sharedBy ? ` (shared by their stats: ${one.sharedBy.map(({ character, percent }) => `${character} ${percent}%`).join(', ')})` : ''}`
      ),
      ...(rows
        ? [
            '',
            'Every hit of one rotation (seconds, who, what, average damage):',
            ...rows.map(
              (one) =>
                `${one.seconds.toFixed(2)} ${one.character}, ${one.attack}${one.reaction ? ` (${one.reaction})` : ''}: ${thousands(one.averageDamage)}`
            ),
          ]
        : []),
    ].join('\n'),
  }
}

/** One counted rotation's hits in time order, each with its damage */
function hitsOf(
  sim: SimulationResult,
  {
    attacksOf,
    evaluate,
    oneHit,
    nameOf,
  }: {
    attacksOf: (
      into: Map<SimHit, { characterKey: CharacterKey; index: number }>
    ) => Attacks
    evaluate: (attacks: Attacks) => ReturnType<typeof evaluateTeamRotation>
    oneHit: ReturnType<typeof rollsOf>
    nameOf: (key: CharacterKey) => string
  }
) {
  const hitAttacks = new Map<
    SimHit,
    { characterKey: CharacterKey; index: number }
  >()
  const attacks = attacksOf(hitAttacks)
  const evaluation = evaluate(attacks)
  const rolls = new Map<TeamOptAttack, ReturnType<typeof oneHit>>()
  const found = (hit: SimHit) => {
    const at = hitAttacks.get(hit)
    const attack = at && attacks[at.characterKey]?.[at.index]
    return attack && { ...at!, attack }
  }
  const starts = sim.rotationStarts ?? []
  return hitRows({
    sim,
    name: nameOf,
    damage: (hit) => {
      const own = found(hit)
      const total = own && evaluation?.attacks[own.characterKey]?.[own.index]
      return total === undefined || !(own!.attack.hits > 0)
        ? undefined
        : (total / own!.attack.hits) * (hit.weight ?? 1)
    },
    rollsOf: (hit) => {
      const own = found(hit)
      if (!own) return undefined
      if (!rolls.has(own.attack))
        rolls.set(own.attack, oneHit(own.characterKey, own.attack))
      return rolls.get(own.attack)
    },
  })
    .filter(({ rotation }) => rotation === String(Math.max(1, starts.length)))
    .flatMap(({ damage, ...row }) =>
      damage
        ? [
            {
              seconds: rounded(row.rotationTime, 2),
              character: row.member,
              attack: row.attack,
              element: row.element,
              ...(row.reaction &&
                lettersOf(row.reaction) !== lettersOf(row.attack) && {
                  reaction: row.reaction,
                }),
              ...(row.weight !== 1 && { hits: rounded(row.weight, 2) }),
              averageDamage: rounded(damage),
              ...(row.nonCrit &&
                row.crit &&
                row.crit > row.nonCrit && {
                  withoutCrit: rounded(row.nonCrit),
                  withCrit: rounded(row.crit),
                }),
            },
          ]
        : []
    )
}
