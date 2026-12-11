import { describe, expect, it } from 'vitest'
import { rotationAttacks } from '../../rotationAttacks'
import type { SimulationResult } from '../../simulationTypes'

function sampleSim(): SimulationResult {
  return {
    frames: 120,
    start: 0,
    hits: [
      {
        t: 60,
        characterKey: 'Illuga',
        path: ['reaction', 'lunarcrystallize'],
        tag: 'other',
        element: 'geo',
        label: 'Lunar-Crystallize',
        onField: 'Zibai',
        contributors: ['Zibai', 'Illuga'],
        statSnapshots: [
          {
            stat: 'eleMas',
            path: ['total', 'eleMas'],
            t: 10,
            onField: 'Illuga',
          },
        ],
      },
    ],
    buffWindows: [
      {
        owner: 'Zibai',
        path: ['AmenomaKageuchi', 'passive'],
        value: 'on',
        start: 0,
        end: 10,
      },
      {
        owner: 'Illuga',
        path: ['Illuga', 'burstSong'],
        value: 'on',
        start: 0,
        end: 120,
      },
      {
        owner: 'Zibai',
        path: ['NightOfTheSkysUnveiling', '4GleamingMoon'],
        value: 'on',
        start: 30,
        end: 120,
      },
    ],
    countedBuffs: [],
    actions: [],
    notes: [],
    warnings: [],
    unsupported: [],
  }
}

describe('rotationAttacks compact captured states', () => {
  it('omits baseline-matching entries in reactionContributorStates and statSnapshots when current is given', () => {
    const sim = sampleSim()
    // Baseline: Illuga.burstSong is on; AmenomaKageuchi & NightOfTheSkysUnveiling are off.
    const current = (owner: string, path: string[]) =>
      owner === 'Illuga' && path.join('.') === 'Illuga.burstSong'
        ? 'on'
        : undefined
    const attack = rotationAttacks(sim, current).Illuga![0]

    // At t=60: Amenoma (off === off) and burstSong (on === on) are omitted; only NightOfTheSkysUnveiling (on !== off) stays.
    expect(attack.reactionContributorStates?.Zibai).toEqual([
      {
        owner: 'Zibai',
        path: ['NightOfTheSkysUnveiling', '4GleamingMoon'],
        value: 'on',
      },
    ])
    // At snapshot t=10: Amenoma (off === off), burstSong (on === on), Night (off === off) all match baseline.
    expect(attack.statSnapshots?.[0].states).toEqual([])
  })

  it('keeps explicit off entries when current has a buff enabled that is off at the captured moment', () => {
    const sim = sampleSim()
    const current = (owner: string, path: string[]) =>
      owner === 'Zibai' && path[0] === 'NightOfTheSkysUnveiling'
        ? 'on'
        : undefined
    const attack = rotationAttacks(sim, current).Illuga![0]

    // At t=10 NightOfTheSkysUnveiling is off while baseline is on -> must emit value: '' to turn it off.
    expect(attack.statSnapshots?.[0].states).toContainEqual({
      owner: 'Zibai',
      path: ['NightOfTheSkysUnveiling', '4GleamingMoon'],
      value: '',
    })
  })

  it('keeps all refs when current is omitted (unknown baseline)', () => {
    const sim = sampleSim()
    const attack = rotationAttacks(sim).Illuga![0]
    expect(attack.reactionContributorStates?.Zibai).toHaveLength(3)
    expect(attack.statSnapshots?.[0].states).toHaveLength(3)
  })
})
