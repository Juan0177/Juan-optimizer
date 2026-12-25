import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { createKqmLostTeams } from '../kqmLostTeams'
import type { KqmBuild } from '../kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

const buildOf = (key: WeaponKey, atk_ = 0): KqmBuild => ({
  weapon: { key, refinement: 1 },
  sets: { NoblesseOblige: 4 },
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' },
  rolls: { atk_ },
})
const setup = () => {
  const builds: Team = {
    Bennett: buildOf('AquilaFavonia'),
    Xingqiu: buildOf('SacrificialSword'),
  }
  return { builds, ...createKqmLostTeams(builds) }
}

describe('teams that a run turned down', () => {
  it('are not taken again with the same weapons and sets, another member’s included', () => {
    const { builds, isLost, loseGear } = setup()
    const lost = buildOf('SkywardBlade')
    loseGear({ ...builds, Bennett: lost }, builds)
    expect(isLost('Bennett', lost)).toBe(true)
    // (whatever their artifacts)
    expect(isLost('Bennett', buildOf('SkywardBlade', 5))).toBe(true)
    // (a teammate with another weapon: another team)
    const team = { Xingqiu: buildOf('FavoniusSword') }
    expect(isLost('Bennett', lost, team)).toBe(false)
    builds.Xingqiu = team.Xingqiu
    expect(isLost('Bennett', lost)).toBe(false)
  })

  it('that wore what the better one does are only those very builds', () => {
    const { builds, isLost, loseGear, loseTeam } = setup()
    const lost = buildOf('AquilaFavonia', 5)
    loseGear({ ...builds, Bennett: lost }, builds)
    expect(isLost('Bennett', lost)).toBe(false)
    loseTeam({ ...builds, Bennett: lost })
    expect(isLost('Bennett', lost)).toBe(true)
    expect(isLost('Bennett', buildOf('AquilaFavonia', 4))).toBe(false)
  })
})
