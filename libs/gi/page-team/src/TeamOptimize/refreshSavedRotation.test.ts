import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { cadenceReplay, refreshSavedRotation } from './rotationReplay'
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
  const refresh = () =>
    refreshSavedRotation(database as never, teamId, {
      i18n: i18nStub,
      gender: 'F',
    })
  return { database, teamId, apply, bennettEvery, burstHits, refresh }
}

describe('refreshing the saved rotation away from its writer', () => {
  it('plays it again as the writer would when its Burst cadence changed', async () => {
    const { database, teamId, apply, bennettEvery, burstHits, refresh } =
      setup()
    apply()
    const everyRotation = burstHits()
    bennettEvery(2)
    expect(await refresh()).toBe(true)
    expect(cadenceReplay(database as never, teamId)).toBeUndefined()
    expect(burstHits()).toBeCloseTo(everyRotation / 2)
  })

  it('leaves a rotation that is up to date as it is', async () => {
    const { database, teamId, apply, burstHits, refresh } = setup()
    apply()
    const before = JSON.stringify(database.teams.get(teamId)?.teamOpt?.attacks)
    const hits = burstHits()
    expect(await refresh()).toBe(false)
    expect(burstHits()).toBe(hits)
    expect(JSON.stringify(database.teams.get(teamId)?.teamOpt?.attacks)).toBe(
      before
    )
  })
})
