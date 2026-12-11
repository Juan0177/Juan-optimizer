import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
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
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'
import { kqmRotationUpdate } from './useTeamOpt'

const MEMBERS: CharacterKey[] = ['Sucrose', 'Bennett']
const TEXT = 'Sucrose E -> Bennett E N1 -> Sucrose'

withMemoryLocalStorage()

function setup() {
  const { database, teamId, setTeamOpt, apply } = replayTeam(MEMBERS, TEXT, 6)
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
