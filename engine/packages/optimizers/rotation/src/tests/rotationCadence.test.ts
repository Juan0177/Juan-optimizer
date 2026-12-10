import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  defaultEnergyCalculator,
  updateEnergyCalcMember,
} from '@genshin-optimizer/engine/energy'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import { parseFrameData, parseTiming } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeAll, describe, expect, it } from 'vitest'
import { kqmRotationSearchSetup } from '../rotationSearchPool'
import { rotationScorer } from '../rotationSearchScore'

const keys: CharacterKey[] = ['Bennett', 'Xiangling']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const saved = {
  opener: '',
  timing: parseTiming(null),
  frameData: parseFrameData(null),
}

describe('a Burst cadence the ER calculator measures, as the tab plays it', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  let teamId = ''
  let result: KqmResult
  const kqm = (
    energySource: 'calculator' | 'manual',
    energyCalculator: TeamOptEnergyCalculator = defaultEnergyCalculator(keys)
  ): TeamOpt => ({
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      energySource,
      energyCalculator,
    },
  })
  const scorer = (teamOpt: TeamOpt) =>
    rotationScorer(
      database,
      kqmRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        teamOpt,
        result,
        saved
      )
    )
  beforeAll(async () => {
    for (const key of keys)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    teamId = database.teams.new({
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
    result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt: {
        ...kqm('manual'),
        attacks: {
          Bennett: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
          Xiangling: [{ path: ['burst', 'dmg1'], hits: 1, hitMode: 'avgHit' }],
        },
      },
      maxRounds: 2,
    }))!
  }, 300_000)

  // (longer than both Bursts' cooldowns: each is ready every rotation)
  const every = 'Bennett E Q -> Xiangling Q E 9[N4 D]'
  const optional = 'Bennett E Q? -> Xiangling Q E 9[N4 D]'

  it('a "Q?" ready every rotation is counted every rotation, as "Q" is; a cadence set by hand thins it', () => {
    // (a player report: a "Q?" was counted every 2nd by the ER calculator, not as the rotation plays)
    const played = scorer(kqm('calculator'))(optional)!
    const always = scorer(kqm('calculator'))(every)!
    const handSet = scorer(
      kqm(
        'calculator',
        updateEnergyCalcMember(defaultEnergyCalculator(keys), keys, 'Bennett', {
          burstEvery: 2,
          edited: ['burstEvery'],
        })
      )
    )(optional)!
    expect(played.dps).toBeCloseTo(always.dps, 6)
    expect(played.er.Bennett!).toBeCloseTo(always.er.Bennett!, 6)
    expect(handSet.dps).toBeLessThan(always.dps)
    expect(handSet.er.Bennett!).toBeLessThan(always.er.Bennett!)
  })

  it('with Energy Recharge typed in, a "Q?" ready every rotation is played every rotation', () => {
    const score = scorer(kqm('manual'))
    expect(score(optional)!.dps).toBeCloseTo(score(every)!.dps, 6)
  })

  it('counted from the start, the rotation played as a counted opener plays as itself', () => {
    const firstTwo = rotationScorer(
      database,
      kqmRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        kqm('manual'),
        result,
        { ...saved, timing: { edits: {}, rotations: 2 } }
      )
    )
    const loop = 'Bennett E Q -> Xiangling Q E 9[N4 D]'
    const plain = firstTwo(`${loop} -> Bennett`)!
    const opened = firstTwo(`${loop} -> Bennett`, 0, {
      text: loop,
      counted: true,
    })!
    expect(opened.dps).toBeCloseTo(plain.dps, 6)
    expect(opened.time).toBe(plain.time)
    // (another first rotation: its own damage)
    const other = firstTwo(`${loop} -> Bennett`, 0, {
      text: 'Xiangling E N3 -> Bennett E Q',
      counted: true,
    })!
    expect(other.dps).not.toBeCloseTo(plain.dps, 0)
  })

  it('profiles the play: field time, damage shares and the Bursts', () => {
    const { profile } = scorer(kqm('calculator'))(every)!
    expect(profile).toBeDefined()
    const shares = Object.values(profile!.damage).reduce((n, s) => n + s!, 0)
    expect(shares).toBeCloseTo(1, 6)
    expect(profile!.field.Xiangling).toBeGreaterThan(profile!.field.Bennett!)
    expect(profile!.bursts.Bennett!.seconds).toBeGreaterThan(0)
    expect(profile!.bursts.Xiangling!.damage).toBeGreaterThan(0)
  })
})
