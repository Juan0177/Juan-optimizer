import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  inventoryRequirementsKey,
  kqmRotationSetUp,
  kqmRotationUpdate,
  kqmRotationView,
  kqmRunKey,
  rotationTimeReadout,
} from './useTeamOpt'

it('shows the duration used for DPS only while the played result is current', () => {
  const replay = {
    writtenRotation: {
      text: 'YumemizukiMizuki E W8 Q?',
      names: [],
      opener: '',
      timing: { edits: {} },
      frameData: {},
    },
    rotationTime: 18.2,
  }
  expect(rotationTimeReadout(18.1, replay)).toEqual({
    value: 18.2,
    played: true,
  })
  expect(rotationTimeReadout(18.1, undefined, 20)).toEqual({
    value: 20,
    played: true,
  })
  for (const result of [undefined, { rotationTime: 18.2 }])
    expect(rotationTimeReadout(18.1, result)).toEqual({
      value: 18.1,
      played: false,
    })
})

describe("the KQM tab's own settings", () => {
  it('never has Team optimize’s switch for main stats at +20', () => {
    const teamOpt = { ...initTeamOpt(), assumeMaxMain: true }
    expect(kqmRotationView(teamOpt).assumeMaxMain).toBe(false)
    kqmRotationSetUp(teamOpt)
    expect(kqmRotationView(teamOpt).assumeMaxMain).toBe(false)
    expect(teamOpt.assumeMaxMain).toBe(true)
  })

  it('keeps its own rotation length, extra buffs and on-field member apart from Team optimize', () => {
    const teamOpt = initTeamOpt()
    teamOpt.onField = 'Bennett'
    teamOpt.rotationTime = 18
    teamOpt.bonusStats = { team: { atk: 100 } }
    kqmRotationSetUp(teamOpt)
    // (set up: its rotation, length and on-field member copied once, no extra buffs)
    const view = kqmRotationView(teamOpt)
    expect(view.onField).toBe('Bennett')
    expect(view.rotationTime).toBe(18)
    expect(view.bonusStats).toBeUndefined()
    const next = kqmRotationUpdate((o) => {
      o.bonusStats = { team: { atk_: 20 } }
      o.onField = 'Diluc'
      o.rotationTime = 21
    })(structuredClone(teamOpt))!
    expect(next.bonusStats).toEqual({ team: { atk: 100 } })
    expect(next.onField).toBe('Bennett')
    expect(next.rotationTime).toBe(18)
    expect(kqmRotationView(next)).toMatchObject({
      bonusStats: { team: { atk_: 20 } },
      onField: 'Diluc',
      rotationTime: 21,
    })
    // (Team optimize's changes stay out of the KQM tab)
    next.bonusStats = { team: { hp: 1 } }
    next.onField = 'Xiangling'
    expect(kqmRotationView(next)).toMatchObject({
      bonusStats: { team: { atk_: 20 } },
      onField: 'Diluc',
    })
  })
})

describe('the Extra buffs switch', () => {
  it('is each tab’s own: off on the KQM tab leaves Team optimize’s on', () => {
    const teamOpt = initTeamOpt()
    teamOpt.bonusStats = { team: { atk: 100 } }
    kqmRotationSetUp(teamOpt)
    const next = kqmRotationUpdate((o) => {
      o.extraBuffsOff = true
    })(structuredClone(teamOpt))!
    expect(next.extraBuffsOff).toBeUndefined()
    expect(next.kqm?.extraBuffsOff).toBe(true)
    expect(kqmRotationView(next).extraBuffsOff).toBe(true)
  })

  it('makes a KQM run’s key new, so its results are not reused', () => {
    const teamOpt = initTeamOpt()
    expect(kqmRunKey({ ...teamOpt, extraBuffsOff: true })).not.toBe(
      kqmRunKey(teamOpt)
    )
  })
})

it('tracks changes to the requirements the inventory solver reads', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamCharId = database.teamChars.new('Bennett')
  const teamId = database.teams.new({
    loadoutData: [{ teamCharId } as LoadoutDatum],
  })
  const configId = database.teamChars.get(teamCharId)!.optConfigId
  const before = inventoryRequirementsKey(database, teamId)
  database.optConfigs.set(configId, { optimizationTarget: ['test'] })
  expect(inventoryRequirementsKey(database, teamId)).toBe(before)
  database.optConfigs.set(configId, {
    statFilters: { '["basic","enerRech_"]': [{ value: 500, disabled: false }] },
  })
  const withEr = inventoryRequirementsKey(database, teamId)
  expect(withEr).not.toBe(before)
  database.optConfigs.set(configId, {
    artSetExclusion: { NoblesseOblige: [4] },
  })
  expect(inventoryRequirementsKey(database, teamId)).not.toBe(withEr)
})
