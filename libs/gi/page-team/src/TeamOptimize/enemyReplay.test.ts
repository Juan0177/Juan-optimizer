// @vitest-environment jsdom
/**
 * A rotation's saved attacks are played again when its tab's enemy changes how it reacts (an
 * innate aura set, or whether it can be frozen), unless they were changed by hand: a lone Pyro
 * member's hits Vaporize on an enemy with innate Hydro.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { simulateWritten, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { i18n } from 'i18next'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applySavedRotation, applyWritten, enemyReplay } from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Xiangling']
const TEXT = 'Xiangling E Q N3'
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
  const vaporizes = () =>
    (database.teams.get(teamId)?.teamOpt?.attacks.Xiangling ?? []).some(
      (a) => a.reaction === 'vaporize'
    )
  const setEnemy = (update: Parameters<typeof database.teams.set>[1]) =>
    database.teams.set(teamId, update)
  const replay = () => enemyReplay(database as never, teamId)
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
    vaporizes,
    setEnemy,
    replay,
    applySaved,
  }
}

describe('an enemy whose reactions changed', () => {
  it('plays the saved attacks again on an innate aura, and again without it', () => {
    const { apply, vaporizes, setEnemy, replay, applySaved } = setup()
    apply()
    expect(vaporizes()).toBe(false)
    expect(replay()).toBeUndefined()
    setEnemy({ innateAura: 'hydro' })
    expect(replay()).toBe('replay')
    expect(applySaved()).toBe(true)
    expect(replay()).toBeUndefined()
    expect(vaporizes()).toBe(true)
    setEnemy((team) => {
      delete team.innateAura
    })
    expect(replay()).toBe('replay')
    expect(applySaved()).toBe(true)
    expect(vaporizes()).toBe(false)
  })

  it('plays them again when whether it can be frozen changes', () => {
    const { apply, setEnemy, replay } = setup()
    apply()
    setEnemy({ freezeImmune: true })
    expect(replay()).toBe('replay')
  })

  it('keeps attacks changed by hand', () => {
    const { apply, setTeamOpt, setEnemy, replay } = setup()
    apply()
    setTeamOpt((o) => {
      o.attacks.Xiangling = [
        ...(o.attacks.Xiangling ?? []),
        { path: ['normal', '0'], hits: 3 },
      ]
    })
    setEnemy({ innateAura: 'hydro' })
    expect(replay()).toBeUndefined()
  })

  it('plays a rotation saved before its enemy was recorded only for an innate aura', () => {
    const { database, teamId, apply, setEnemy, replay } = setup()
    apply()
    database.teams.setRotationField(teamId, 'Enemy', null)
    expect(replay()).toBe('record')
    setEnemy({ freezeImmune: true })
    expect(replay()).toBe('record')
    setEnemy({ innateAura: 'hydro' })
    expect(replay()).toBe('replay')
  })
})
