/** The attack a kit gets to read the damage of as a hit lands, against the one the play's list has */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { landingAttack, rotationAttacks } from '../../rotationAttacks'
import { createSimSnapshots } from '../../simSnapshots'
import { simulateRotation } from '../../simulate'

it.each<[string, CharacterKey[], string]>([
  [
    'buffs on their owner and on the enemy held by hit pauses',
    ['Clorinde', 'Fischl', 'Xiangling', 'Bennett'],
    'Xiangling E Q -> Bennett E Q -> Fischl E Q -> Clorinde E N3 E N3 E Q N5',
  ],
  [
    'coordinated attacks and snapshots',
    ['Furina', 'Yelan', 'HuTao', 'Bennett'],
    'Furina E Q -> Yelan E Q -> Bennett E Q -> HuTao E N1 C N1 C N1 C Q',
  ],
])('%s', (_, members, text) => {
  const sim = simulateRotation({
    rotation: parseRotation(
      text,
      members.map((m) => ({ characterKey: m, name: m }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, getCharEle(m)])),
    constellations: Object.fromEntries(members.map((m) => [m, 6])),
    repeats: 2,
  })
  const { endAt } = createSimSnapshots(
    {
      hits: sim.hits,
      windows: sim.buffWindows,
      live: {},
    } as Parameters<typeof createSimSnapshots>[0],
    { calculate: undefined }
  )
  let compared = 0
  for (const hit of sim.hits) {
    const alone = { ...sim, hits: [hit], hitlagEvents: sim.hits }
    const attack = landingAttack(alone, endAt)
    expect(attack).toEqual(
      rotationAttacks(alone, () => '__timeline__')[hit.characterKey]?.[0]
    )
    if (attack) compared++
  }
  expect(compared).toBeGreaterThan(40)
})
