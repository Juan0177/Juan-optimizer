import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  TeamEnergyCritHit,
  TeamEnergyTrace,
} from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmEnergyUpdate } from './kqmEnergy'
import { settingsJson } from './settingsJson'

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
describe('KQM ER: the same settings, as computed and as saved', () => {
  it('writes nothing for keys in another order', () => {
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

  it('is written again where the same rotation was saved measured otherwise', () => {
    const teamOpt = {
      ...initTeamOpt(),
      kqm: {
        ...defaultTeamOptKqm,
        energySource: 'calculator' as const,
        energyRotation: 'the rotation',
        energyCalculator: defaultEnergyCalculator([], 30.9),
      },
    }
    const update = kqmEnergyUpdate({
      members: [],
      teamOpt,
      written: 'the rotation',
      ready: true,
      playedTime: 19.4,
    })
    expect(update?.kqm.energyCalculator?.rotationTime).toBe(19.4)
  })

  // (each run started by saving the team again, and drawing its whole page)
  it('is the same text for a calculator read back, without what is never saved', () => {
    const trace: TeamEnergyTrace = {
      members: ['Bennett'],
      frames: 1200,
      repeat: true,
      active: [{ frame: 0, character: 'Bennett' }],
      events: [
        { kind: 'favonius', frame: 60, character: 'Bennett', crit: 'one' },
      ],
    }
    const calculator = {
      ...defaultEnergyCalculator(['Bennett'], 20, 'Bennett', {}),
      timeline: { rotation: trace },
    }
    const context = (key: string): TeamEnergyCritHit => ({
      key,
      characterKey: 'Bennett',
      attack: { path: ['skill', 'press'], hits: 1, hitMode: 'avgHit' },
    })
    const worked = (key: string) => ({
      ...calculator,
      timeline: {
        rotation: {
          ...trace,
          events: trace.events.map((e) => ({ ...e, crit: key })),
          critHits: [context(key)],
        },
      },
    })
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const teamId = database.teams.new({
      teamOpt: { ...initTeamOpt(), energyCalculator: worked('one') },
    })
    const saved = database.teams.get(teamId)?.teamOpt?.energyCalculator
    expect(saved?.timeline?.rotation?.critHits).toBeUndefined()
    expect(settingsJson(saved)).toBe(settingsJson(worked('one')))
    // (another build of theirs crits differently: its events' keys say so)
    expect(settingsJson(saved)).not.toBe(settingsJson(worked('two')))
  })
})
