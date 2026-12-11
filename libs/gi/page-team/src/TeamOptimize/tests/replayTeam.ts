import { SandboxStorage } from '@genshin-optimizer/common/database'
import { simulateWritten, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { i18n } from 'i18next'
import { afterAll, beforeAll } from 'vitest'
import { applyWritten } from '../rotationReplay'
import { kqmRotationUpdate } from '../useTeamOpt'

export const i18nStub = { t: (key: string) => key } as unknown as i18n

/** A localStorage of the file's own while its tests run (the store's rotation keys live there) */
export function withMemoryLocalStorage() {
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
}

/**
 * A team of `members` at Lv. 90 (talents 9) in a new database, with the written rotation `text`
 * played and applied as the page does (`apply`, on the KQM tab with `kqm`)
 */
export function replayTeam(
  members: CharacterKey[],
  text: string,
  constellation = 0
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  const teamMembers = teamOptMembers(database, teamId)
  const constellations = Object.fromEntries(
    members.map((k) => [k, constellation])
  )
  const setTeamOpt = (update: (o: TeamOpt) => TeamOpt | void) =>
    database.teams.set(teamId, (team) => {
      const draft = structuredClone(team.teamOpt ?? initTeamOpt())
      team.teamOpt = update(draft) ?? draft
    })
  const apply = (kqm = false) => {
    const result = simulateWritten({
      ...(kqm && { kqm }),
      text,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      team: {
        members,
        constellations: constellation ? constellations : {},
        elements: Object.fromEntries(
          members.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: {},
      },
      names: members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      members: teamMembers,
      database: database as never,
      teamId,
      gender: 'F',
      openerWarning: (w) => w,
    })!
    applyWritten({
      database: database as never,
      teamId,
      members: teamMembers,
      setTeamOpt: kqm ? (u) => setTeamOpt(kqmRotationUpdate(u)) : setTeamOpt,
      result,
      text,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      ...(kqm && { kqm }),
      constellations: constellation ? constellations : {},
    })
  }
  return { database, teamId, members: teamMembers, setTeamOpt, apply }
}
