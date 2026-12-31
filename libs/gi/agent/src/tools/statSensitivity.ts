import { sensitivityJobs } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  sensitivityLevels,
  sensitivitySubstats,
  sensitivityTalents,
} from '@genshin-optimizer/engine/optimizers/team'
import { getSubstatValue } from '@genshin-optimizer/gi/util'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { mainStatName, rounded, thousands } from '../describe'
import { playedAlone } from '../playedAnswer'
import { keysOf } from '../team'
import { wholeTeam } from '../wholeTeam'

/** A gain (%) under this is none worth telling */
const LEAST = 0.005

const TALENTS = { auto: 'Normal Attack', skill: 'Skill', burst: 'Burst' }

interface MemberGains {
  character: string
  substats: { stat: string; gainPercent: number }[]
  talents: {
    talent: keyof typeof TALENTS
    levels: string
    gainPercent: number
  }[]
  levels: { level: number; gainPercent: number }[]
}

const isPercent = (key: string) => key.endsWith('_')

/** "CRIT Rate", "ATK%", "ATK" */
const statName = (key: string) =>
  isPercent(key) || key === 'eleMas' ? mainStatName(key) : key.toUpperCase()

/** What one more substat roll, talent level or level of each member adds to the team's DPS */
export async function statSensitivity(
  { who, ...input }: AgentInput<'stat_sensitivity'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, report, isCancelled } = call
  const { team } = await wholeTeam(input, call)
  const keys = keysOf(team)
  const asked = who?.map((name) => names.character(name)) ?? keys
  const missing = asked.find((key) => !keys.includes(key))
  if (missing)
    throw new AgentError(`${names.characterName(missing)} is not in the team.`)
  report({ progress: 0.1, message: 'Playing the rotation' })
  const { database, teamId, gender, played } = await playedAlone(team, call)
  const { teamOpt, attackStates } = played
  const { base, run } = sensitivityJobs(database, {
    teamId,
    gender,
    teamOpt,
    subject: {
      result: {
        builds: {},
        weapons: {},
        attacks: teamOpt.attacks,
        ...(attackStates && { attackStates }),
      },
    },
  })
  if (!base) throw new AgentError('This team deals no damage.')
  const gainOf = (total: number | undefined, from = base) =>
    total === undefined ? undefined : rounded((total / from - 1) * 100, 2)
  const members: MemberGains[] = []
  for (const [i, member] of asked.entries()) {
    if (isCancelled()) break
    const character = names.characterName(member)
    report({
      progress: 0.2 + (0.8 * i) / asked.length,
      message: `Trying more of each stat on ${character}`,
    })
    const rolls = await run({ member, substats: [...sensitivitySubstats] })
    const substats = sensitivitySubstats
      .map((key) => ({
        stat: key,
        gainPercent: gainOf(rolls[`sub:${key}`]) ?? 0,
      }))
      .filter(({ gainPercent }) => Math.abs(gainPercent) >= LEAST)
      .sort((a, b) => b.gainPercent - a.gainPercent)
    const talents: MemberGains['talents'] = []
    for (const talent of sensitivityTalents) {
      const totals = await run({ member, talent })
      const level = team.members.find(
        ({ characterKey }) => characterKey === member
      )!.talent[talent]
      const up = totals[`talent:${talent}`]
      const lower = totals[`talentLast:${talent}`]
      if (up !== undefined)
        talents.push({
          talent,
          levels: `${level} to ${level + 1}`,
          gainPercent: gainOf(up)!,
        })
      else if (lower)
        talents.push({
          talent,
          levels: `${level - 1} to ${level}`,
          gainPercent: gainOf(base, lower)!,
        })
    }
    const now = team.members.find(
      ({ characterKey }) => characterKey === member
    )!.level
    const levels: MemberGains['levels'] = []
    for (const level of sensitivityLevels.filter((one) => one > now)) {
      const totals = await run({ member, level })
      const gainPercent = gainOf(totals[`level:${level}`])
      if (gainPercent !== undefined) levels.push({ level, gainPercent })
    }
    members.push({ character, substats, talents, levels })
  }
  const rollSizes = Object.fromEntries(
    sensitivitySubstats.map((key) => [
      key,
      rounded(
        getSubstatValue(key, 5, 'mid', false) * (isPercent(key) ? 100 : 1),
        1
      ),
    ])
  )
  const signed = (value: number) => `${value > 0 ? '+' : ''}${value}%`
  return {
    data: {
      dps: rounded(base / played.seconds),
      members,
      averageRoll: rollSizes,
      notes: [
        "Each gain is of the team's DPS, for one change alone, everything else as it is.",
        "Energy Recharge a Burst needs is not in it: see the team's own answer.",
      ],
    },
    text: [
      `${thousands(base / played.seconds)} DPS. What one more average substat roll adds to it:`,
      ...members.map(
        ({ character, substats }) =>
          `- ${character}: ${
            substats
              .map(
                ({ stat, gainPercent }) =>
                  `${statName(stat)} (${rollSizes[stat]}${isPercent(stat) ? '%' : ''}) ${signed(gainPercent)}`
              )
              .join(', ') || 'nothing'
          }`
      ),
      'Talents and levels:',
      ...members.map(
        ({ character, talents, levels }) =>
          `- ${character}: ${[
            ...talents.map(
              ({ talent, levels: from, gainPercent }) =>
                `${TALENTS[talent]} ${from} ${signed(gainPercent)}`
            ),
            ...levels.map(
              ({ level, gainPercent }) =>
                `level ${level} ${signed(gainPercent)}`
            ),
          ].join(', ')}`
      ),
      'Energy Recharge a Burst needs is not counted here.',
    ].join('\n'),
  }
}
