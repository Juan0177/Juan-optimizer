// @vitest-environment jsdom
/**
 * A rotation's saved attacks are played again when the Burst cadence its runs play changes
 * (Automatic ER measures it from the rotation once it is used), unless they were changed by hand:
 * they were played with Q every rotation while the runs played it every 2nd.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { simulateWritten, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { i18n } from 'i18next'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  applySavedRotation,
  applyWritten,
  cadenceReplay,
} from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const TEXT = 'Bennett Q E N1 W15 -> Sucrose E N2 -> Bennett'
const i18nStub = { t: (key: string) => key } as unknown as i18n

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

function setup() {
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
  const members = teamOptMembers(database, teamId)
  const setTeamOpt = (update: (o: TeamOpt) => TeamOpt | void) =>
    database.teams.set(teamId, (team) => {
      const draft = structuredClone(team.teamOpt ?? initTeamOpt())
      team.teamOpt = update(draft) ?? draft
    })
  const apply = () => {
    const result = simulateWritten({
      text: TEXT,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: {},
        elements: Object.fromEntries(
          MEMBERS.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: {},
      },
      names: MEMBERS.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      members,
      database: database as never,
      teamId,
      gender: 'F',
      openerWarning: (w) => w,
    })!
    applyWritten({
      database: database as never,
      teamId,
      members,
      setTeamOpt,
      result,
      text: TEXT,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      constellations: {},
    })
  }
  const bennettEvery = (burstEvery: number) =>
    setTeamOpt((o) => {
      const calc = defaultEnergyCalculator(MEMBERS)
      o.energySource = 'calculator'
      o.energyCalculator = {
        ...calc,
        members: {
          ...calc.members,
          Bennett: { ...calc.members.Bennett!, burstEvery },
        },
      }
    })
  const burstHits = () =>
    (database.teams.get(teamId)?.teamOpt?.attacks.Bennett ?? [])
      .filter((a) => a.path[0] === 'burst')
      .reduce((n, a) => n + (a.hits ?? 1), 0)
  const replay = () => cadenceReplay(database as never, teamId)
  const applySaved = () =>
    applySavedRotation(database as never, teamId, {
      i18n: i18nStub,
      gender: 'F',
    })
  return {
    database,
    teamId,
    setTeamOpt,
    apply,
    bennettEvery,
    burstHits,
    replay,
    applySaved,
  }
}

describe('a measured Burst cadence', () => {
  it('plays the saved attacks again with it', () => {
    const { apply, bennettEvery, burstHits, replay, applySaved } = setup()
    apply()
    const everyRotation = burstHits()
    expect(everyRotation).toBeGreaterThan(0)
    expect(replay()).toBeUndefined()
    bennettEvery(2)
    expect(replay()).toBe('replay')
    expect(applySaved()).toBe(true)
    expect(replay()).toBeUndefined()
    expect(burstHits()).toBeCloseTo(everyRotation / 2)
  })

  it('keeps attacks changed by hand', () => {
    const { apply, setTeamOpt, bennettEvery, replay } = setup()
    apply()
    setTeamOpt((o) => {
      o.attacks.Bennett = [
        ...(o.attacks.Bennett ?? []),
        { path: ['normal', '0'], hits: 3 },
      ]
    })
    bennettEvery(2)
    expect(replay()).toBeUndefined()
  })

  it('plays a rotation saved before cadences were recorded only when there is one', () => {
    const { database, teamId, apply, bennettEvery, replay } = setup()
    apply()
    database.teams.setRotationField(teamId, 'Cadence', null)
    expect(replay()).toBe('record')
    bennettEvery(2)
    expect(replay()).toBe('replay')
  })
})
