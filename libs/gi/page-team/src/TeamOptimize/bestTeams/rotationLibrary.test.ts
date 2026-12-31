import { gcsimLinkOf } from '@genshin-optimizer/gi/team-play'
import { describe, expect, it } from 'vitest'
import type { PrydwenRotation } from './rotationLibrary'
import { loadRotationLibrary, mergedLibrary } from './rotationLibrary'
import { entry, libraryOf, libraryTeam, TEXT } from './testTeams'

describe('rotation library (juanlab)', () => {
  it('every entry is a converted rotation with its source, never a config', async () => {
    const library = await loadRotationLibrary()
    expect(Object.keys(library).length).toBeGreaterThan(0)
    const sources = new Set<string>()
    for (const [main, teams] of Object.entries(library))
      for (const [id, list] of Object.entries(teams)) {
        expect(list.length).toBeGreaterThan(0)
        for (const name of ['KQM database', 'Prydwen'])
          expect(
            list.filter((r) => r.source.name === name).length
          ).toBeLessThanOrEqual(3)
        for (const r of list) {
          sources.add(r.source.name)
          expect(r.main).toBe(main)
          expect([...r.members].sort().join('|')).toBe(id)
          expect(r.text).not.toMatch(/add weapon|char lvl|active |options /)
          if (r.source.name === 'Prydwen')
            expect(r.source.url).toMatch(
              /^https:\/\/www\.prydwen\.gg\/genshin-impact\/characters\/[a-z-]+$/
            )
          else expect(gcsimLinkOf(r.source.url)?.site).toBe('kqmdb')
          expect(r.source.author).toMatch(/^[\w .-]{0,40}$/)
          expect(r.source.author).not.toMatch(/^\d+$/)
          expect(r.seconds).toBeGreaterThanOrEqual(5)
          expect(r.dps).toBeGreaterThan(0)
        }
      }
    expect(sources).toEqual(new Set(['KQM database', 'Prydwen']))
  })

  it("puts Prydwen's teams beside KQM's, after its rotations of the same team", () => {
    const main = 'HuTao'
    const other = [main, 'Yelan', 'Zhongli', 'Bennett'] as typeof libraryTeam
    const kqm = libraryOf(
      entry(libraryTeam, TEXT, {
        dps: 80000,
        constellations: { HuTao: 0, Xingqiu: 6 },
      }),
      // (its constellations are not what a guide's teams have)
      entry(['HuTao', 'Yelan', 'Xingqiu', 'Furina'], TEXT, {
        dps: 900000,
        constellations: { HuTao: 6, Yelan: 6 },
      })
    )
    const id = [...libraryTeam].sort().join('|')
    const otherId = [...other].sort().join('|')
    const prydwen = (
      members: typeof libraryTeam,
      share?: number
    ): PrydwenRotation => ({
      members,
      main: members[0]!,
      text: TEXT,
      seconds: 20,
      constellations: {},
      share,
      source: {
        name: 'Prydwen',
        url: 'https://www.prydwen.gg/genshin-impact/characters/hu-tao',
      },
    })
    const before = JSON.stringify(kqm)
    const merged = mergedLibrary(kqm, {
      [main]: {
        [id]: [prydwen(libraryTeam, 1)],
        [otherId]: [prydwen(other, 0.9)],
      },
      Klee: { x: [prydwen(['Klee', ...other.slice(1)], 0.5)] },
    })
    expect(JSON.stringify(kqm)).toBe(before)
    expect(merged[main]![id]!.map((r) => [r.source.name, r.dps])).toEqual([
      ['KQM database', 80000],
      ['Prydwen', 79999],
    ])
    expect(merged[main]![otherId]![0]!.dps).toBe(72000)
    // (a main KQM's database has no team of: of what the others there reach)
    expect(merged['Klee']!['x']![0]!.dps).toBe(40000)
  })
})
