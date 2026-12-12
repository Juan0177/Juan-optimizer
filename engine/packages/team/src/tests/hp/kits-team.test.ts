import { SandboxStorage } from '@genshin-optimizer/common/database'
import { energyFromRotation } from '@genshin-optimizer/engine/energy'
import type { KitModel } from '@genshin-optimizer/engine/sim'
import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { rotationCalculation } from '../../rotationCalculation'

/** Clorinde (level 60, before or after her 4th ascension) and Bennett */
function team(ascension: 3 | 4) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const members = ['Clorinde', 'Bennett'] as const
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: key === 'Clorinde' ? 60 : 90,
      ascension: key === 'Clorinde' ? ascension : 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: 'HarbingerOfDawn',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  return rotationCalculation(database, teamId, 'F')
}

/** Bennett's stand-in: heals Clorinde 4000 HP 30 frames in */
const healer: KitModel = {
  characterKey: 'Bennett',
  element: 'pyro',
  source: 'test',
  onStart(c) {
    c.at(30, (at) => at.healAmount('Bennett', 'Clorinde', 4000))
  },
  act: () => ({ frames: 30 }),
}

describe('Clorinde’s Night Vigil on the team’s stats', () => {
  it('turns a heal into Bond of Life by her ascension: 80%, 100% from A4', () => {
    for (const [ascension, share] of [
      [3, 0.8],
      [4, 1],
    ] as const) {
      const calculate = team(ascension)
      expect(calculate('Clorinde', ['asc'], [], 'Clorinde')).toBe(ascension)
      const max = calculate('Clorinde', ['total', 'hp'], [], 'Clorinde')!
      const members: CharacterKey[] = ['Clorinde', 'Bennett']
      const sim = simulateRotation({
        rotation: parseRotation(
          'Clorinde E W2',
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        elements: { Clorinde: 'electro', Bennett: 'pyro' },
        constellations: {},
        repeats: 1,
        keep: 'all',
        calculate,
        startHp: { Clorinde: 0.5 },
        kits: { ...kitModels, Bennett: healer },
      })
      const gain = sim.hits.find(
        (h) => h.path.join('.') === '_marker.bondOfLife.gain' && h.t === 30
      )
      expect(gain?.bondChange?.after).toBeCloseTo((4000 * share) / max, 9)
    }
  })
})

describe('Sigewinne’s Energy from a Bond of Life clear', () => {
  it('reaches the ER calculator as her bonus energy (1 per 2,000 HP cleared)', () => {
    const members: CharacterKey[] = ['Sigewinne']
    const sim = simulateRotation({
      rotation: parseRotation('Sigewinne E Q W10', [
        { characterKey: 'Sigewinne', name: 'Sigewinne' },
      ]),
      members,
      elements: { Sigewinne: 'hydro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      // (20000 Max HP: her droplets' 4,000 HP of Bond, cleared by her final self-heal)
      calculate: (_k, path) => {
        const key = path.join('.')
        if (key === 'total.hp') return 20000
        if (key === 'display.skill.selfHeal') return 10000
        return path[0] === 'total' ? 0 : 3000
      },
    })
    expect(
      energyFromRotation(sim, members, 1).members.Sigewinne?.flatEnergy
    ).toBe(2)
  })
})
