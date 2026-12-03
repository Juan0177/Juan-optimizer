import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { openingEnergyFromRotation } from '../trackedEnergy'

describe('a 0-Energy opening', () => {
  it('needs a refunded Burst’s whole cost for its first cast, the cost less the refund after', () => {
    const team: CharacterKey[] = ['Bennett', 'Jean']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Bennett E -> Jean E Q -> Bennett N2 -> Jean E N3 N3 N3 Q',
        team.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: team,
      elements: Object.fromEntries(
        team.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
    const jean = openingEnergyFromRotation(sim, team, {}).filter(
      (w) => w.characterKey === 'Jean'
    )
    // (Jean's Burst costs 80 and gives 16 back after it)
    expect(jean.map((w) => w.cost)).toEqual([80, 64])
  })
})
