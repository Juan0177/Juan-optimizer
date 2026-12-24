import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { gcsimLinkOf } from '../gcsimLink'
import {
  type LibraryRotation,
  libraryRotation,
  loadRotationLibrary,
  type RotationLibrary,
} from './rotationLibrary'

const team: CharacterKey[] = ['HuTao', 'Xingqiu', 'Zhongli', 'Yelan']
const otherTeam: CharacterKey[] = ['HuTao', 'Xingqiu', 'Zhongli', 'Albedo']

const entry = (huTao: number, dps: number): LibraryRotation => ({
  members: team,
  main: 'HuTao',
  text: 'HuTao E N1 C',
  seconds: 20,
  constellations: { HuTao: huTao, Xingqiu: 0, Zhongli: 0, Yelan: 0 },
  dps,
  source: {
    name: 'KQM database',
    url: 'https://db.kqm.gg/db/abcdef',
    author: '',
  },
})
const fixture: RotationLibrary = {
  HuTao: {
    'HuTao|Xingqiu|Yelan|Zhongli': [entry(1, 90000), entry(0, 70000)],
  },
}

describe('rotation library (juanlab)', () => {
  it('every entry is a converted rotation with its source, never a config', async () => {
    const library = await loadRotationLibrary()
    expect(Object.keys(library).length).toBeGreaterThan(0)
    for (const [main, teams] of Object.entries(library))
      for (const [id, list] of Object.entries(teams)) {
        expect(list.length).toBeGreaterThan(0)
        expect(list.length).toBeLessThanOrEqual(3)
        for (const r of list) {
          expect(r.main).toBe(main)
          expect([...r.members].sort().join('|')).toBe(id)
          expect(r.text).not.toMatch(/add weapon|char lvl|active |options /)
          expect(gcsimLinkOf(r.source.url)?.site).toBe('kqmdb')
          expect(r.source.author).toMatch(/^[\w .-]{0,40}$/)
          expect(r.source.author).not.toMatch(/^\d+$/)
          expect(r.seconds).toBeGreaterThanOrEqual(5)
        }
      }
  })

  it('gives the best entry whose constellations the members have', () => {
    expect(
      libraryRotation(fixture, 'HuTao', team, { HuTao: 0 })!.constellations
        .HuTao
    ).toBe(0)
    // (the C1 entry, higher)
    expect(libraryRotation(fixture, 'HuTao', team, { HuTao: 1 })!.dps).toBe(
      90000
    )
    expect(libraryRotation(fixture, 'HuTao', otherTeam, {})).toBeUndefined()
  })
})
