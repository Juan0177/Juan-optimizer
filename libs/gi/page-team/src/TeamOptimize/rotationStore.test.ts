import { describe, expect, it } from 'vitest'
import { refreshSavedRotation } from './rotationReplay'
import {
  consKey,
  copyRotationFromKqm,
  playedConstellations,
  readStored,
  rotationIdOf,
  storageKey,
  untimedRotation,
  writeStored,
} from './rotationStore'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

withMemoryLocalStorage()

const KQM = 'Bennett Q E N1 -> Sucrose E N4 W15 N2'

describe('the KQM tab’s rotation taken over by Team optimize', () => {
  const taken = () => {
    const team = replayTeam(['Bennett', 'Sucrose'], KQM)
    const { database, teamId } = team
    writeStored(database, storageKey(rotationIdOf(teamId, true)), KQM)
    team.apply(true)
    const now = () => database.teams.get(teamId)!.teamOpt!
    const text = (kqm = false) =>
      readStored(database, storageKey(rotationIdOf(teamId, kqm)))
    return { ...team, now, text }
  }

  it('takes its text, attacks and time, and leaves the KQM tab as it was', () => {
    const { database, teamId, now, text } = taken()
    const kqm = structuredClone(now().kqm)
    expect(Object.values(now().attacks).flat()).toEqual([])
    copyRotationFromKqm(database, teamId)
    expect([text(), text(true)]).toEqual([KQM, KQM])
    expect(now().attacks).toEqual(kqm!.attacks)
    expect(now().rotationTime).toBe(kqm!.rotationTime)
    expect(now().kqm).toEqual(kqm)
  })

  it('is played again with the team’s own gear, which times its buffs', async () => {
    const { database, teamId, now } = taken()
    copyRotationFromKqm(database, teamId)
    expect(untimedRotation(database, teamId)).toBe(true)
    const played = await refreshSavedRotation(database, teamId, {
      i18n: i18nStub,
      gender: 'F',
    })
    expect(played).toBe(true)
    expect(untimedRotation(database, teamId)).toBe(false)
    expect(now().rotationBuffs?.length).toBeGreaterThan(0)
  })
})

describe('the constellations a rotation was played at', () => {
  const read = (kept: string | null) => {
    const { database, teamId } = replayTeam(['Bennett', 'Sucrose'], KQM)
    writeStored(database, consKey(teamId), kept)
    return playedConstellations(database, teamId)
  }

  it('are the same in whatever order the members stood', () => {
    const played = read('{"Bennett":5,"Sucrose":6}')
    expect(read('{"Sucrose":6,"Bennett":5}')).toBe(played)
    expect(read('{"Sucrose":6,"Bennett":6}')).not.toBe(played)
  })

  it('are none that match where they can’t be read', () => {
    expect(read('{"Bennett":')).toBe('{}')
    expect(read(null)).toBeNull()
  })
})
