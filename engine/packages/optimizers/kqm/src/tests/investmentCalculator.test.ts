import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { investmentCalculator } from '../investment'

describe("an upgrade's ER calculator", () => {
  const keys: CharacterKey[] = ['Bennett', 'Xiangling']
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of keys) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: key === 'Bennett' ? 'FavoniusSword' : 'TheCatch',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: keys.map(
      (k) => ({ teamCharId: database.teamChars.new(k) }) as LoadoutDatum
    ),
  })
  // (saved with the chances of an earlier play's hits)
  const saved = {
    ...defaultEnergyCalculator(keys, 20, 'Bennett', {
      Bennett: 0,
      Xiangling: 0,
    }),
    favoniusCrit: { earlier: 0.9 },
  }
  // a replay: its Favonius hit has a CRIT context of its own
  const playedEnergy = {
    members: {},
    timeline: {
      rotation: {
        members: keys,
        frames: 1200,
        repeat: true,
        active: [{ frame: 0, character: 'Bennett' as const }],
        events: [
          {
            kind: 'favonius' as const,
            frame: 30,
            character: 'Bennett' as const,
            crit: 'replayed',
          },
        ],
        critHits: [
          {
            key: 'replayed',
            characterKey: 'Bennett' as const,
            attack: {
              path: ['skill', 'press'],
              hits: 1,
              hitMode: 'avgHit' as const,
            },
          },
        ],
      },
    },
  }
  const calculate = (played?: typeof playedEnergy) =>
    investmentCalculator(database, teamId, 'F', saved, {
      memberKeys: keys,
      onField: 'Bennett',
      constellations: { Xiangling: 1 },
      rotationTime: 20,
      playedEnergy: played,
      overrides: {},
    })

  it("gives a replay's Favonius hits their CRIT chance with the builds (not 50%)", () => {
    const chance = calculate(playedEnergy).favoniusCrit?.['replayed']
    expect(chance).toBeGreaterThan(0)
    expect(chance).toBeLessThan(0.5)
  })

  it('keeps the saved chances when the rotation is not played again', () => {
    expect(calculate().favoniusCrit).toEqual({ earlier: 0.9 })
  })
})
