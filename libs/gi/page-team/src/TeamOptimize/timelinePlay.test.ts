/**
 * The KQM tab's timeline plays with the shown result's builds, as its run does. A player report:
 * at the run's Min ER, Anastasya's Q waited in the timeline's Energy replay, which counted Danica's
 * Favonius procs at her own build's CRIT, not the KQM build's the Min ER counted them at.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  replayWithEnergy,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { timelinePlay } from './timelinePlay'

const MEMBERS: CharacterKey[] = ['Danica', 'Anastasya']
const stored = new Map<string, string>()
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, String(v)),
      removeItem: (k: string) => stored.delete(k),
      clear: () => stored.clear(),
      key: (i: number) => [...stored.keys()][i] ?? null,
      get length() {
        return stored.size
      },
    },
  })
})
afterAll(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
})

describe('the KQM timeline plays with the shown builds', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  // (the KQM build: Danica's R5 Favonius Greatsword, every hit a CRIT; her own has neither)
  const overrides: TeamDataOverrides = {
    weapons: {
      Danica: {
        id: 'kqm-Danica',
        key: 'FavoniusGreatsword',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: 'Danica',
        lock: false,
      },
    },
    bonusStats: { Danica: { critRate_: 100 } },
  }
  const play = (kqm: boolean) =>
    timelinePlay({
      kqm,
      text: 'Danica E Q -> Anastasya hE N3 D Q N5',
      opener: '',
      timing: { edits: {} },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: {},
        elements: Object.fromEntries(
          MEMBERS.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: { Danica: { weapon: 'FavoniusGreatsword', refinement: 5 } },
      },
      names: MEMBERS.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      members: teamOptMembers(database, teamId),
      database: database as never,
      teamId,
      gender: 'F',
      overrides,
    })

  it('KQM’s plays with the result’s builds; Team optimize’s with the members’ own', () => {
    expect(play(true).calculation).toBe(overrides)
    expect(play(false).calculation).toBeUndefined()
  })

  it('its Energy replay counts Favonius at the result’s builds’ CRIT', async () => {
    const favonius = async (kqm: boolean) => {
      const replay = (await replayWithEnergy(
        play(kqm),
        {
          settings: {
            ...defaultEnergyCalculator(MEMBERS, 20),
            method: 'timed',
          },
          er: { Danica: 2, Anastasya: 2 },
          empty: false,
        },
        () => false
      ))!
      return replay.gauges
        .Anastasya!.arrivals.filter((a) => a.item?.key === 'FavoniusGreatsword')
        .reduce((total, a) => total + a.energy, 0)
    }
    // (every CRIT a trigger once off cooldown: more than the own build's, with no CRIT to read)
    expect(await favonius(true)).toBeGreaterThan(await favonius(false))
  }, 120_000)
})
