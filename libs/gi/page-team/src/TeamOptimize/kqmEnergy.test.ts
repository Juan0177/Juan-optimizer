import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmEnergyUpdate } from './kqmEnergy'

/**
 * A user request: Automatic and Manual ER are a choice. Manual, chosen, stays Manual: a rotation
 * written or changed later never puts the calculator's targets over the ones typed.
 */
describe('KQM ER: Manual stays Manual', () => {
  it('a new rotation leaves Manual targets alone', () => {
    const teamOpt = {
      ...initTeamOpt(),
      kqm: {
        ...defaultTeamOptKqm,
        energySource: 'manual' as const,
        energyRecharge: { Bennett: 180 },
        energyRotation: 'an older rotation',
      },
    }
    for (const written of ['an older rotation', 'a new rotation', ''])
      expect(
        kqmEnergyUpdate({
          members: [],
          teamOpt,
          written,
          ready: !!written,
        })
      ).toBeUndefined()
  })
})

/**
 * Opening a team's page saved its Automatic ER settings twice on every visit: with the typed
 * rotation time while the rotation's energy was worked out, then with the played one
 */
describe('KQM ER: nothing written while the rotation’s energy is worked out', () => {
  const teamOpt = {
    ...initTeamOpt(),
    rotationTime: 27.9,
    kqm: {
      ...defaultTeamOptKqm,
      energySource: 'calculator' as const,
      energyRotation: 'the rotation',
    },
  }
  it('waits while it is worked out', () => {
    expect(
      kqmEnergyUpdate({
        members: [],
        teamOpt,
        written: 'the rotation',
        ready: false,
        updating: true,
      })
    ).toBeUndefined()
  })
  it('follows the rotation without a written one, as before', () => {
    expect(
      kqmEnergyUpdate({ members: [], teamOpt, written: '', ready: false })?.kqm
        .energyCalculator?.rotationTime
    ).toBe(27.9)
  })
})

/**
 * The same settings with their keys in another order (computed: a trace's `repeat` last; saved:
 * in the schema's order) are the same settings: nothing is written again
 */
describe('KQM ER: the same settings in another key order', () => {
  it('writes nothing', () => {
    const teamOpt = {
      ...initTeamOpt(),
      rotationTime: 20,
      kqm: { ...defaultTeamOptKqm, energySource: 'calculator' as const },
    }
    const first = kqmEnergyUpdate({
      members: [],
      teamOpt,
      written: '',
      ready: false,
    })
    const calculator = first?.kqm.energyCalculator
    expect(calculator).toBeDefined()
    const reordered = Object.fromEntries(Object.entries(calculator!).reverse())
    expect(
      kqmEnergyUpdate({
        members: [],
        teamOpt: {
          ...teamOpt,
          kqm: {
            ...teamOpt.kqm,
            energyCalculator: reordered as typeof calculator,
          },
        },
        written: '',
        ready: false,
      })
    ).toBeUndefined()
  })
})
