import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { shownBurstEvery } from './burstSettings'

const names = (['Fischl', 'Mona'] as CharacterKey[]).map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
const shown = (text: string, tried: number, measured?: number) =>
  shownBurstEvery(parseRotation(text, names).steps, 'Fischl', tried, measured)

describe('how often a Burst chip says its Burst comes', () => {
  it.each([
    'Fischl E?/Q N1 -> Mona E Q',
    'Fischl [E? N1 : Q] -> Mona E Q',
    'Fischl E/Q -> Mona E Q',
    '{Fischl N1 E? | Fischl N2 Q} -> Mona Q',
  ])('as measured where it only plays instead of another action: %s', (text) => {
    expect(shown(text, 1, 2)).toBe(2)
    expect(shown(text, 0, 0)).toBe(0)
    expect(shown(text, 1)).toBe(1)
  })

  it.each([
    'Fischl E Q -> Mona E Q',
    'Fischl E Q?/N3 -> Mona E Q',
    'Fischl E?/Q -> Mona E Q -> Fischl Q',
    '{Fischl Q? -> Mona E | Mona N1}',
  ])('as often as it is tried where it is written for itself: %s', (text) => {
    // (an opener without the Burst has the calculator measure every 2nd)
    expect(shown(text, 1, 2)).toBe(1)
    expect(shown(text, 2, 2)).toBe(2)
  })
})
