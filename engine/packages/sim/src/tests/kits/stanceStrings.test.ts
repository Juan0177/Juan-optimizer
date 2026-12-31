/**
 * A Normal Attack string that outlasts a stance: each press is the stance's only while the stance
 * is up, as in game (each press reads it, not the string's first one).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { play } from '../kit'

const strings: [CharacterKey, string, string][] = [
  ['RaidenShogun', 'Q', 'burst'],
  ['Skirk', 'E', 'skill'],
  ['Flins', 'E', 'skill'],
  ['Anastasya', 'hE', 'skill'],
  ['Razor', 'Q', 'burst'],
]

describe('A string longer than its stance', () => {
  it.each(strings)('%s', (key, opener, node) => {
    /** Each hit of an N5 pressed `wait` s after the stance's start: from the stance or not */
    const hits = (wait: number) => {
      const sim = play(`${key} ${opener} W${wait.toFixed(1)} N5 W2`, [key])
      const { start } = sim.actions.findLast(({ text }) => text === 'N5')!
      return sim.hits
        .filter((h) => h.t >= start && ['normal', node].includes(h.path[0]))
        .map((h) => h.path[0] === node)
    }
    const waits = Array.from({ length: 80 }, (_, i) => i * 0.2).map(hits)
    // some string starts in the stance and ends outside it, and none ever goes back into it
    expect(waits.some((s) => s[0] !== s.at(-1))).toBe(true)
    if (key !== 'Razor')
      for (const s of waits)
        expect(s.lastIndexOf(true)).toBe(s.filter(Boolean).length - 1)
  })

  it("Vesna's attacks are Anemo only while she is Armed for Action", () => {
    const elements = Array.from({ length: 40 }, (_, i) => i * 0.2 + 12).map(
      (wait) => {
        const sim = play(`Vesna E W${wait.toFixed(1)} N5 W2`, ['Vesna'])
        const { start } = sim.actions.findLast(({ text }) => text === 'N5')!
        return new Set(
          sim.hits
            .filter((h) => h.t >= start && h.path[0] === 'normal')
            .map((h) => h.element)
        )
      }
    )
    expect(elements.some((e) => e.size === 2)).toBe(true)
  })

  it('the wolf strikes with no attack that lands after Lightning Fang', () => {
    for (const wait of [13, 13.5, 14, 14.5, 15]) {
      const sim = play(`Razor Q W${wait} N4 W2`, ['Razor'])
      const up = sim.buffWindows.find((w) => w.path[1] === 'TheWolfWithin')!
      const wolves = sim.hits.filter((h) => h.label.startsWith('The Wolf'))
      // (his own hitlag in the string lengthens the Burst a little)
      for (const { t } of wolves) expect(t).toBeLessThan(up.end + 40)
    }
  })
})
