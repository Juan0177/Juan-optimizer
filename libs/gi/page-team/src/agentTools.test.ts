import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { createAgent } from '@genshin-optimizer/gi/agent'
import type { TeamInput } from '@genshin-optimizer/gi/agent/catalog'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { readTeamLink, teamLinkFromText } from '@genshin-optimizer/gi/team-link'
import { describe, expect, it } from 'vitest'
import { currentDamage } from './TeamOptimize/currentDps'
import { importTeamFromLink } from './teamLinkApply'

const LOCALE = resolve(__dirname, '../../dm-localization/assets/locales/en')
const i18n = { t: (key: string) => key.split(':').pop() } as never

const emptyDatabase = () => new ArtCharDatabase(1, new SandboxStorage())

/** The DPS an agent is told, and the one the team's page shows once its link is opened */
async function bothDps(input: TeamInput) {
  const agent = createAgent({
    database: emptyDatabase(),
    text: async (namespace) =>
      JSON.parse(await readFile(resolve(LOCALE, `${namespace}.json`), 'utf8')),
    siteUrl: 'https://stellaroptimizer.com',
  })
  const { data, link } = await agent.call('simulate_team', input)
  const { teams, problems } = readTeamLink(teamLinkFromText(link!))
  expect([...problems, ...teams[0]!.problems]).toEqual([])
  const database = emptyDatabase()
  const { gender } = database
  const teamId = await importTeamFromLink(database, teams[0]!.team!, {
    i18n,
    gender,
    buildName: 'Imported',
  })
  const shown = await currentDamage(database, teamId, { i18n, gender })
  return {
    told: (data as { dps: number }).dps,
    shown: Math.round(shown!.total / shown!.rotationTime),
  }
}

const crit = { critRate_: 33, critDMG_: 66 }

const teams: Record<string, TeamInput> = {
  'a usual one': {
    members: [
      {
        character: 'Raiden',
        constellation: 2,
        weapon: { name: 'Engulfing Lightning' },
        artifacts: {
          sets: { Emblem: 4 },
          sands: 'enerRech_',
          goblet: 'atk_',
          circlet: 'critRate_',
          substats: { ...crit, enerRech_: 22, atk_: 20 },
        },
      },
      {
        character: 'Xingqiu',
        weapon: { name: 'Sac' },
        artifacts: {
          sets: { Emblem: 4 },
          sands: 'atk_',
          goblet: 'hydro_dmg_',
          circlet: 'critRate_',
          substats: { ...crit, enerRech_: 30 },
        },
      },
      {
        character: 'Bennett',
        weapon: { name: 'Fav Sword' },
        artifacts: {
          sets: { Noblesse: 4 },
          sands: 'enerRech_',
          goblet: 'hp_',
          circlet: 'critRate_',
          substats: { enerRech_: 40, critRate_: 25 },
        },
      },
      {
        character: 'Xiangling',
        weapon: { name: 'The Catch' },
        artifacts: {
          sets: { Emblem: 4 },
          sands: 'enerRech_',
          goblet: 'pyro_dmg_',
          circlet: 'critRate_',
          substats: { ...crit, enerRech_: 25, eleMas: 60 },
        },
      },
    ],
    rotation:
      'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C N4C',
  },
  'levels, a 4★ set, an opener, an optional Burst, another enemy': {
    members: [
      {
        character: 'Hu Tao',
        level: 80,
        talents: { auto: 9, skill: 9, burst: 6 },
        weapon: { name: 'Homa', level: 80, ascension: 5 },
        artifacts: {
          sets: { Crimson: 4 },
          sands: 'hp_',
          goblet: 'pyro_dmg_',
          circlet: 'critRate_',
          substats: { ...crit, eleMas: 80 },
          pieces: { circlet: { rarity: 5, level: 16 } },
        },
      },
      {
        character: 'Yelan',
        weapon: { name: 'Fav Bow' },
        artifacts: {
          sets: { 'Heart of Depth': 2, Noblesse: 2 },
          sands: 'hp_',
          goblet: 'hydro_dmg_',
          circlet: 'critDMG_',
          substats: { ...crit, enerRech_: 45 },
        },
      },
      {
        character: 'Bennett',
        weapon: { name: 'Fav Sword' },
        artifacts: {
          sets: { 'The Exile': 4 },
          sands: 'enerRech_',
          goblet: 'hp_',
          circlet: 'heal_',
          substats: { enerRech_: 30 },
        },
      },
    ],
    rotation: 'Yelan E Q? N1 -> Bennett E Q? -> Hu Tao E 6[N2 CA D]',
    opener: 'Yelan Q E -> Hu Tao E 6[N2 CA D]',
    enemy: { level: 95, resistance: 30 },
  },
  'stats from the character screen': {
    members: [
      {
        character: 'Neuvillette',
        weapon: { name: 'Prototype Amber' },
        artifacts: { sets: { Marechaussee: 4 } },
        stats: {
          hp: 38_000,
          critRate_: 55,
          critDMG_: 210,
          enerRech_: 120,
          hydro_dmg_: 46.6,
        },
      },
    ],
    rotation: 'Neuvillette E CA CA CA Q',
  },
}

describe('what an agent is told', () => {
  it.each(
    Object.entries(teams)
  )('is the DPS the site shows: %s', async (_, team) => {
    const { told, shown } = await bothDps(team)
    expect(told).toBeGreaterThan(5000)
    expect(told).toBe(shown)
  })
})
