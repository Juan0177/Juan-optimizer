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

  const handSet = (burstEvery: number) =>
    kqm(
      'calculator',
      updateEnergyCalcMember(defaultEnergyCalculator(keys), keys, 'Bennett', {
        burstEvery,
        edited: ['burstEvery'],
      })
    )

  it('a "Q?" counted every 2nd is played every 2nd, as a cadence set by hand is; set every rotation by hand, it is counted so', () => {
    const played = scorer(kqm('calculator'))(optional)!
    const every2nd = scorer(handSet(2))(every)!
    const always = scorer(kqm('calculator'))(every)!
    expect(played.dps).toBeCloseTo(every2nd.dps, 6)
    expect(played.dps).toBeLessThan(always.dps)
    expect(played.er.Bennett!).toBeLessThan(always.er.Bennett!)
    // (its Burst chip set to Every: the "Q?" counted and played every rotation)
    const forced = scorer(handSet(1))(optional)!
    expect(forced.dps).toBeCloseTo(always.dps, 6)
    expect(forced.er.Bennett!).toBeCloseTo(always.er.Bennett!, 6)
  })

  it('plays a rotation at the cadences given with it as if they were set by hand, the others as they are set', () => {
    const score = scorer(kqm('calculator'))
    /** The same play (its shares differ in their last digit by the order they are added in) */
    const same = (a: ReturnType<typeof score>, b: ReturnType<typeof score>) => {
      expect(a!.dps).toBeCloseTo(b!.dps, 6)
      expect([a!.er, a!.time, a!.warnings]).toEqual([
        b!.er,
        b!.time,
        b!.warnings,
      ])
    }
    for (const n of [2, 3])
      same(
        score(every, { burstEvery: { Bennett: n } }),
        scorer(handSet(n))(every)
      )
    // (every rotation and never are what the text says: nothing stays set)
    same(
      scorer(handSet(3))(every, { burstEvery: { Bennett: 1 } }),
      score(every)
    )
    const never = 'Bennett E -> Xiangling Q E 9[N4 D]'
    same(
      scorer(handSet(3))(never, { burstEvery: { Bennett: 0 } }),
      score(never)
    )
    // (Xiangling's given, Bennett's own kept)
    const both = scorer(handSet(2))(every, { burstEvery: { Xiangling: 3 } })!
    expect(both.er.Bennett).toBeLessThan(score(every)!.er.Bennett!)
    same(both, score(every, { burstEvery: { Bennett: 2, Xiangling: 3 } }))
  })

  it('plays a rotation with the frames set by hand for it, not those of the tab’s own', () => {
    const edits = {
      1: { characterKey: 'Bennett' as const, text: 'Q', frames: 200 },
    }
    const withEdits = (own: typeof edits | undefined) =>
      rotationScorer(
        database,
        kqmRotationSearchSetup(
          database,
          teamId,
          'F',
          names,
          kqm('calculator'),
          result,
          { ...saved, timing: { ...saved.timing, edits: own ?? {} } }
        )
      )
    const slow = withEdits(edits)(every)!
    const plain = withEdits(undefined)(every)!
    expect(slow.time).toBeGreaterThan(plain.time + 1)
    expect(withEdits(undefined)(every, { edits })).toEqual(slow)
    expect(withEdits(edits)(every, { edits: {} })).toEqual(plain)
  })

  it('one that deals too little on the way to its cadence is judged by the play it is kept at', () => {
    const score = scorer(kqm('calculator'))
    // (its Burst: only where its Skill is not ready, which every 2nd rotation without one changes)
    const text = 'Bennett E -> Xiangling [E? : N1 Q] 3[N4 D]'
    const { dps } = score(text)!
    const reached = score(text, { least: dps * 0.99 })!
    expect(reached.low).toBeUndefined()
    expect(reached.dps).toBe(dps)
    const missed = score(text, { least: dps * 1.01 })!
    expect(missed.low).toBe(true)
    expect(missed.dps).toBe(dps)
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
    const opened = firstTwo(`${loop} -> Bennett`, {
      opener: { text: loop, counted: true },
    })!
    expect(opened.dps).toBeCloseTo(plain.dps, 6)
    expect(opened.time).toBe(plain.time)
    // (another first rotation: its own damage)
    const other = firstTwo(`${loop} -> Bennett`, {
      opener: { text: 'Xiangling E N3 -> Bennett E Q', counted: true },
    })!
    expect(other.dps).not.toBeCloseTo(plain.dps, 0)
  })

  it('counted from the start, an empty opener is none written, not the tab’s own', () => {
    const own = 'Xiangling E N3 -> Bennett E Q'
    const scorerAt = (opener: string, fullEnergy: boolean) => {
      const { kqm: settings, ...teamOpt } = kqm('manual')
      const enemy = { enemyOverride: {}, fightSettings: { fullEnergy } }
      return rotationScorer(
        database,
        kqmRotationSearchSetup(
          database,
          teamId,
          'F',
          names,
          { ...teamOpt, kqm: { ...settings!, enemy } },
          result,
          {
            ...saved,
            opener,
            timing: { edits: {}, rotations: 2, countOpener: true },
          }
        )
      )
    }
    for (const fullEnergy of [true, false]) {
      const score = scorerAt(own, fullEnergy)
      const none = scorerAt('', fullEnergy)(every)!
      expect(score(every, { opener: { text: '' } })).toEqual(none)
      expect(score(every)!.dps).not.toBeCloseTo(none.dps, 0)
    }
    // (with no Energy: as on the tab, a first rotation without its Bursts)
    const empty = scorerAt('', false)
    const opener = { text: 'Bennett E -> Xiangling E 9[N4 D]', counted: true }
    expect(empty(every, { opener })!.dps).toBe(empty(every)!.dps)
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
