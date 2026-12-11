import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { applySavedRotation, cadenceReplay } from './rotationReplay'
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
