import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { findBestConstellationRotations } from '../consRotationHints'
import type { RotationScore } from '../rotationCandidate'

const names = (['Furina', 'Neuvillette'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)

describe('a constellation’s own rotation search', () => {
  // (a long turn: many words left out and swapped, more than its first round plays)
  const baseText =
    'Furina E Q -> Neuvillette N1 CA N1 CA N1 CA N1 CA N1 CA N1 CA Q -> Furina'
  const search = (score: (text: string) => RotationScore | undefined) =>
    findBestConstellationRotations({
      baseText,
      names,
      characterKey: 'Neuvillette',
      targetCons: 1,
      baseConstellations: {},
      score,
      maxMs: 60_000,
    })

  it('plays the words a constellation adds before those it leaves out or swaps', async () => {
    const played: string[] = []
    // (an E added anywhere is what pays)
    const { candidates } = await search((text) => {
      played.push(text)
      return {
        dps: /Neuvillette[^>]*\bE\b/.test(text) ? 110 : 100,
        time: 20,
        er: {},
        warnings: [],
      }
    })
    expect(candidates[0]?.text).toMatch(/Neuvillette[^>]*\bE\b/)
    expect(played.length).toBeGreaterThan(1)
  })

  it('finds the short Burst a constellation makes room for', async () => {
    const team = (['Ineffa', 'Flins'] as const).map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    const { candidates } = await findBestConstellationRotations({
      baseText: 'Ineffa E Q -> Flins E N1 E Q N5 D N5 E Q N5 D N2 -> Ineffa',
      names: team,
      characterKey: 'Flins',
      targetCons: 1,
      baseConstellations: {},
      score: (text) => ({
        dps: 100 + (text.match(/E Q/g)?.length ?? 0),
        time: 20,
        er: {},
        warnings: [],
      }),
      maxMs: 60_000,
    })
    expect(candidates[0]?.text.match(/E Q/g)).toHaveLength(4)
  })

  it('never leaves out the member’s own Burst', async () => {
    const played: string[] = []
    await search((text) => {
      played.push(text)
      return { dps: 100, time: 20, er: {}, warnings: [] }
    })
    expect(
      played.every((t) => /Neuvillette[^>]*\bQ\b/.test(t.split(' -> ')[1]))
    ).toBe(true)
  })
})
