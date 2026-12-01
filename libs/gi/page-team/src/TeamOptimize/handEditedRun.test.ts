// @vitest-environment jsdom
/**
 * Attacks changed by hand after the written rotation was played (an added attack, an edited one)
 * are what a run computes: it does not play the rotation again over them (they came back after
 * each run). Playing the rotation again replaces them, as its notice says. What-ifs (timed set
 * effects, investments) still play the written rotation.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { simulateWritten, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { i18n } from 'i18next'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  applyWritten,
  kqmRotationReplayOptions,
  kqmRunRotation,
  teamRunRotation,
  teamRunRotationForRun,
} from './rotationReplay'
import {
  kqmRotationId,
  noteHandEdit,
  runPlayedRotationKey,
  savedPlayedRotationKey,
} from './rotationStore'
import { kqmRotationUpdate } from './useTeamOpt'

const MEMBERS: CharacterKey[] = ['Sucrose', 'Bennett']
const TEXT = 'Sucrose E -> Bennett E N1 -> Sucrose'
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
      constellation: 6,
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
  const apply = (kqm = false) => {
    const result = simulateWritten({
      kqm,
      text: TEXT,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: { Sucrose: 6, Bennett: 6 },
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
      setTeamOpt: kqm ? (u) => setTeamOpt(kqmRotationUpdate(u)) : setTeamOpt,
      result,
      text: TEXT,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      kqm,
      constellations: { Sucrose: 6, Bennett: 6 },
    })
  }
  const addHit = (kqm = false) => {
    const add = (o: TeamOpt) => {
      o.attacks.Bennett = [
        ...(o.attacks.Bennett ?? []),
        { path: ['normal', '0'], hits: 3 },
      ]
    }
    setTeamOpt(kqm ? kqmRotationUpdate(add) : add)
  }
  const played = (rid: string) =>
    database.teams.get(teamId)?.rotationDocuments?.[
      rid.endsWith('_kqm') ? 'kqm' : 'inventory'
    ]?.Played
  return { database, teamId, setTeamOpt, apply, addHit, played }
}

describe('attacks changed by hand after the rotation was played', () => {
  it('are what a Team optimize run computes, until the rotation is played again', () => {
    const { database, teamId, setTeamOpt, apply, addHit } = setup()
    apply()
    const run = () =>
      teamRunRotationForRun(database as never, 'F', i18nStub, teamId)
    expect(run()?.text).toBe(TEXT)
    addHit()
    expect(run()).toBeUndefined()
    // (what-ifs still play the written rotation)
    expect(
      teamRunRotation(database as never, 'F', i18nStub, teamId)?.text
    ).toBe(TEXT)
    // played again: its attacks replace the hand edits, and runs play it
    apply()
    expect(run()?.text).toBe(TEXT)
    // an attack edited by hand (its hits), then put back as it was: played again
    const before = database.teams.get(teamId)!.teamOpt!.attacks.Sucrose!
    setTeamOpt((o) => {
      o.attacks.Sucrose = before.map((a, i) =>
        i ? a : { ...a, hits: (a.hits ?? 1) + 2 }
      )
    })
    expect(run()).toBeUndefined()
    setTeamOpt((o) => {
      o.attacks.Sucrose = structuredClone(before)
    })
    expect(run()?.text).toBe(TEXT)
  })
  it('count from the first hand edit of a rotation played before attacks were recorded', () => {
    const { database, teamId, apply, addHit, played } = setup()
    apply()
    // (a team from before the record: no print saved)
    database.teams.setRotationField(teamId, 'Played', null)
    expect(played(teamId)).toBeUndefined()
    const run = () =>
      teamRunRotationForRun(database as never, 'F', i18nStub, teamId)
    expect(run()?.text).toBe(TEXT)
    // (noted, nothing changed yet: still played)
    noteHandEdit(database as never, teamId)
    expect(played(teamId)).toBeDefined()
    expect(run()?.text).toBe(TEXT)
    addHit()
    expect(run()).toBeUndefined()
    // (a rotation entered by hand, or none: nothing noted)
    const other = setup()
    noteHandEdit(other.database as never, other.teamId)
    expect(other.played(other.teamId)).toBeUndefined()
  })
  it('are what a KQM run computes on the KQM tab, and its result stays current', () => {
    const { database, teamId, apply, addHit } = setup()
    apply(true)
    const replayText = () =>
      kqmRotationReplayOptions({
        database: database as never,
        teamId,
        members: teamOptMembers(database, teamId),
        gender: 'F',
        names: MEMBERS.map((characterKey) => ({
          characterKey,
          name: characterKey,
        })),
        teamOpt: database.teams.get(teamId)!.teamOpt!,
      }).text
    const key = savedPlayedRotationKey(database as never, kqmRotationId(teamId))
    expect(replayText()).toBe(TEXT)
    expect(runPlayedRotationKey(database as never, teamId)).toBe(key)
    addHit(true)
    // (the run and the result's record: the attacks entered, no rotation played)
    expect(replayText()).toBe('')
    expect(runPlayedRotationKey(database as never, teamId)).toBe('')
    // (the KQM investment what-if still plays it; Team optimize's tab is not touched)
    expect(kqmRunRotation(database as never, 'F', i18nStub, teamId).text).toBe(
      TEXT
    )
    expect(
      teamRunRotationForRun(database as never, 'F', i18nStub, teamId)
    ).toBeUndefined()
    apply(true)
    expect(replayText()).toBe(TEXT)
    expect(runPlayedRotationKey(database as never, teamId)).toBe(key)
  })
})
