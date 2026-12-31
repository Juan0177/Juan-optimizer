/** The Normal Attack talent's rows: each hit deals its own, and none is taken for another */
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'

/** The rows of a character's Normal Attack in the sheet (`normal.0`, `normal.1` …) */
const rowsOf = (key: CharacterKey) =>
  Object.keys(
    (
      characterFormulas as unknown as Partial<
        Record<CharacterKey, { dmgFormulas?: { normal?: object } }>
      >
    )[key]?.dmgFormulas?.normal ?? {}
  ).filter((row) => /^\d+$/.test(row))

// (Kinich's last row is his mid-air attack, which his kit doesn't play; Varka's are named)
const keys = (Object.keys(kitModels) as CharacterKey[]).filter(
  (key) => rowsOf(key).length && !['Kinich', 'Varka'].includes(key)
)

describe('Normal Attack rows', () => {
  it('are known for nearly every kit', () => {
    expect(keys.length).toBeGreaterThan(100)
  })

  it.each(keys)('%s plays each of them', (key) => {
    const { hits } = simulateRotation({
      rotation: parseRotation(`${key} N9 W1`, [
        { characterKey: key, name: key },
      ]),
      members: [key],
      elements: { [key]: getCharEle(key) },
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
    const played = new Set(
      hits.filter((h) => h.path[0] === 'normal').map((h) => h.path[1])
    )
    expect(rowsOf(key).filter((row) => !played.has(row))).toEqual([])
  })
})

describe('Plunging Attack rows', () => {
  const plunges = Object.entries(
    characterFormulas as unknown as Record<
      string,
      { dm?: { plunging?: Record<'dmg' | 'low' | 'high', number[]> } }
    >
  ).flatMap(([key, { dm }]) =>
    dm?.plunging?.high ? [[key, dm.plunging] as const] : []
  )

  // (a row read too early or too late in the table shows here: Low is twice the fall's DMG)
  it.each(plunges)('%s', (_key, { dmg, low, high }) => {
    expect(low[0] / dmg[0]).toBeCloseTo(2, 1)
    expect(high[0] / low[0]).toBeCloseTo(1.25, 1)
  })

  it("Kinich's Charged Attack is before his mid-air attack, the last row", () => {
    const { normal, charged } = characterFormulas.Kinich.dm
    expect(charged.stam).toBe(50)
    expect(charged.dmg[0]).toBeCloseTo(0.484, 3)
    expect(normal.hitArr[3][0]).toBeCloseTo(1.677, 3)
  })
})
