import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { weaponTriggersFromRotation } from '../weaponTriggers'

/** Vesna C1 with Beyond the Chrysalis: its Winds of Plenty counted, and the ones its 4 s cooldown left out */
function chrysalis(text: string) {
  const members: CharacterKey[] = ['Vesna']
  const sim = simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: { Vesna: 'anemo' },
    constellations: { Vesna: 1 },
    gear: { Vesna: { weapon: 'BeyondTheChrysalis', refinement: 1 } },
    kits: { Vesna: kitModels.Vesna },
    repeats: 2,
    keep: 'all',
  })
  const skipped: { frame: number; ready: number }[] = []
  const counted = weaponTriggersFromRotation(
    sim,
    members,
    1,
    undefined,
    (frame, _character, weapon, ready) => {
      if (weapon === 'BeyondTheChrysalis') skipped.push({ frame, ready })
    }
  ).Vesna?.BeyondTheChrysalis
  return { counted, skipped }
}

describe('energy weapon triggers its cooldown leaves out', () => {
  it('Beyond the Chrysalis: the extra Skill right after the Burst falls inside the 4 s cooldown', () => {
    const early = chrysalis('Vesna E 2[N1CAE] Q E E 2[N1CAE]')
    const late = chrysalis('Vesna E 2[N1CAE] Q E 2[N1CAE] E')
    expect(early.counted).toBe(3)
    expect(late.counted).toBe(4)
    expect(early.skipped.length).toBe(late.skipped.length + 1)
    for (const { frame, ready } of [...early.skipped, ...late.skipped]) {
      expect(frame).toBeLessThan(ready)
      expect(ready - frame).toBeLessThanOrEqual(240)
    }
  })
})
