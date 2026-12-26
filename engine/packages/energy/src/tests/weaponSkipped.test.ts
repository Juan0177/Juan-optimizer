import type { SimHit } from '@genshin-optimizer/engine/sim'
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

describe('the energy weapons a play triggers', () => {
  const triggers = (hits: Partial<SimHit>[], key: CharacterKey) =>
    weaponTriggersFromRotation(
      {
        start: 0,
        frames: 2000,
        hits: hits.map(
          (h) => ({ characterKey: key, tag: 'skill', ...h }) as SimHit
        ),
      },
      [key]
    )[key]
  const skillHit = (t: number) => ({ t, path: ['skill', 'dmg'] })

  it('are those its wielder can hold', () => {
    const hits = [skillHit(0), { t: 1, path: ['_heal'] }]
    const polearms = [
      'DialoguesOfTheDesertSages',
      'KitainCrossSpear',
      'RightfulReward',
    ]
    const claymores = ['KatsuragikiriNagamasa']
    expect(Object.keys(triggers(hits, 'Xiangling')!).sort()).toEqual(polearms)
    expect(Object.keys(triggers(hits, 'Beidou')!)).toEqual(claymores)
  })

  it('Whitelake Frostfeather: 3 of its wielder’s Skill hits, 0.1 s apart, in the 8 s before', () => {
    const count = (skillHits: number[], conduct: number) =>
      triggers(
        [
          ...skillHits.map(skillHit),
          { t: conduct, path: ['_reaction', 'stellarConduct'] },
        ],
        'Bennett'
      )?.WhitelakeFrostfeather
    expect(count([0, 6, 12], 12)).toBe(1)
    expect(count([0, 3, 6], 12)).toBeUndefined()
    expect(count([0, 6, 12], 11)).toBeUndefined()
    expect(count([0, 6, 12], 479)).toBe(1)
    expect(count([0, 6, 12], 480)).toBeUndefined()
  })
})
