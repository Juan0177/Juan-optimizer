import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  applySavedRotation,
  applySavedRotationAsync,
  cadenceReplay,
} from './rotationReplay'
import {
  draftKey,
  openerDraftKey,
  readStored,
  rotationIdOf,
  saveDrafts,
  setOpenerDraft,
  setRotationDraft,
  writtenRotationOf,
} from './rotationStore'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const TEXT = 'Bennett Q E N1 W15 -> Sucrose E N2 -> Bennett'

withMemoryLocalStorage()

function setup() {
  const { database, teamId, setTeamOpt, apply } = replayTeam(MEMBERS, TEXT)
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
  it.each([
    false,
    true,
  ])('replays the saved Q? without losing a draft Q or its opener (KQM %s)', async (kqm) => {
    const saved = TEXT.replace('Q', 'Q?')
    const { database, teamId, apply, setTeamOpt } = replayTeam(MEMBERS, saved)
    const rid = rotationIdOf(teamId, kqm)
    apply(kqm)
    setRotationDraft(database, rid, TEXT)
    setOpenerDraft(database, rid, 'Bennett E')
    saveDrafts()
    setTeamOpt((team) => {
      const tab = kqm ? team.kqm! : team
      const calc = defaultEnergyCalculator(MEMBERS)
      calc.members.Bennett = {
        ...calc.members.Bennett!,
        burstEvery: 2,
        edited: ['burstEvery'],
      }
      tab.energySource = 'calculator'
      tab.energyCalculator = calc
    })
    expect(cadenceReplay(database, teamId, kqm)).toBe('replay')
    const replay = applySavedRotationAsync(database, teamId, {
      kqm,
      i18n: i18nStub,
      gender: 'F',
    })
    // An edit made while replay is in flight must also survive.
    setOpenerDraft(database, rid, 'Bennett E N1')
    expect(await replay).toBe(true)
    expect(cadenceReplay(database, teamId, kqm)).toBeUndefined()
    saveDrafts()
    expect(writtenRotationOf(database, rid).text).toBe(saved)
    expect(readStored(database, draftKey(rid))).toBe(TEXT)
    expect(readStored(database, openerDraftKey(rid))).toBe('Bennett E N1')
    apply(kqm)
    expect(readStored(database, draftKey(rid))).toBeNull()
    expect(readStored(database, openerDraftKey(rid))).toBeNull()
    saveDrafts()
  })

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
        { path: ['normal', '0'], hits: 3, hitMode: 'avgHit' },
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
