import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const swirlsOf = (text: string, members: CharacterKey[]) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: {},
    repeats: 1,
  }).hits.filter(
    (h) => h.path[0] === '_reaction' && h.path[1]?.endsWith('Swirl')
  )

describe('what a Swirl spreads around the enemy', () => {
  it('is on its marker: 2.2U for a 1U Anemo hit on an aura that lasts', () => {
    const swirls = swirlsOf('Bennett E -> Sucrose N1 W3', [
      'Bennett',
      'Sucrose',
    ])
    expect(swirls.length).toBeGreaterThan(0)
    expect(swirls[0]).toMatchObject({ element: 'pyro', spread: 55 })
  })
})
