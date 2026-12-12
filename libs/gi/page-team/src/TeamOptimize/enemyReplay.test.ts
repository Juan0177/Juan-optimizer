import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { applySavedRotation, enemyReplay } from './rotationReplay'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Xiangling']
const TEXT = 'Xiangling E Q N3'

withMemoryLocalStorage()

function setup() {
  const { database, teamId, setTeamOpt, apply } = replayTeam(MEMBERS, TEXT)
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

  it('plays them again when starting energy changes', () => {
    const { apply, setEnemy, replay } = setup()
    apply()
    setEnemy({ fightSettings: { fullEnergy: false } })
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
