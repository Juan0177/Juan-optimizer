/**
 * The Energy Recharge asked for is for the rotation as it is played: with a Sacrificial weapon,
 * with the Skill resets its damage has. Without them the rotation waits for the Skill's cooldown,
 * so its Bursts have longer to charge, and the ones really played came too soon.
 */
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
  defaultEnergyCalculator,
} from '@genshin-optimizer/engine/energy'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { replayWithEnergy } from '../../energyReplay'
import { writtenKqmReplay } from '../../kqmReplay'
import { writtenTeamReplay } from '../../teamReplay'
import { writtenEnergy } from '../../writtenEnergy'
import { simulateWrittenWithPlay } from '../../writtenPlay'
import { playArgs } from './writtenPlayCompare'

type Case = {
  members: CharacterKey[]
  text: string
  holder: CharacterKey
  weapon: NonNullable<SimGear['weapon']>
}
const CASES: Record<string, Case> = {
  'a Skill used twice': {
    members: ['Furina', 'Bennett', 'Xingqiu', 'Xiangling'],
    text: 'Furina E Q -> Xingqiu E Q E -> Bennett E Q -> Xiangling Q E N3',
    holder: 'Xingqiu',
    weapon: 'SacrificialSword',
  },
  'a Skill used again later': {
    members: ['Faruzan', 'YumemizukiMizuki', 'Bennett', 'Xiangling'],
    text: 'Faruzan Q -> YumemizukiMizuki E W1 -> Bennett E Q -> Xiangling Q E -> YumemizukiMizuki E W2 -> Faruzan E',
    holder: 'YumemizukiMizuki',
    weapon: 'SacrificialFragments',
  },
  'a teammate whose hits are random': {
    members: ['Furina', 'Bennett', 'Chasca', 'Sucrose'],
    text: 'Furina E Q -> Sucrose E Q E -> Bennett E Q -> Chasca E CA CA CA N2',
    holder: 'Sucrose',
    weapon: 'SacrificialFragments',
  },
}

/** A rotation's length (s) and the waits of its Bursts at the Energy Recharge asked for */
async function atTarget(
  { members, text, holder, weapon }: Case,
  how: 'kqm' | 'team',
  sacrificial?: false
) {
  const gear = { [holder]: { weapon, refinement: 5 } }
  const args = playArgs(members, text, how, gear)
  const played = () => {
    if (sacrificial === false) {
      const without = { ...args, sacrificial, timelineOnly: true }
      const { played, play } = simulateWrittenWithPlay(without)
      const sim = played!.counted?.sim ?? played!.sim!
      const counted = played!.counted?.rotations ?? 2
      return {
        rotationTime: sim.frames / 60 / counted,
        energy: writtenEnergy(sim, counted, without, true, false, play),
      }
    }
    if (how === 'team')
      return writtenTeamReplay({
        ...args,
        teamOpt: initTeamOpt(),
        includeEnergy: true,
      })!({ gear, overrides: {} })
    const replay = writtenKqmReplay({ ...args, teamOpt: initTeamOpt() })!
    return replay({
      constellations: {},
      gear,
      overrides: { ownBuild: false },
    } as Parameters<typeof replay>[0])
  }
  const { rotationTime = 0, energy } = played()
  const settings = automaticEnergyCalculator(
    members,
    defaultEnergyCalculator(members, rotationTime),
    rotationTime,
    members[0],
    {},
    energy
  )
  const { targets } = calculateEnergyRecharge(
    members,
    settings,
    { [holder]: weapon },
    { [holder]: 5 }
  )
  const replay = await replayWithEnergy(
    args,
    {
      settings,
      er: Object.fromEntries(members.map((m) => [m, targets[m]! / 100])),
      empty: false,
    },
    () => false
  )
  return { rotationTime, waits: replay!.waits, never: replay!.never }
}

describe('Energy Recharge with a Sacrificial weapon', () => {
  it.each(
    Object.entries(CASES).flatMap(([name, c]) => [
      [name, 'kqm', c] as const,
      [name, 'team', c] as const,
    ])
  )('is enough for every Burst of the rotation as it is played: %s (%s)', async (_, how, c) => {
    const { rotationTime, waits, never } = await atTarget(c, how)
    expect(waits).toEqual({})
    expect(never).toEqual([])
    // (the ER of the longer rotation without the resets isn't)
    const without = await atTarget(c, how, false)
    expect(without.rotationTime).toBeGreaterThan(rotationTime + 5)
    expect(without.waits).not.toEqual({})
  })
})
