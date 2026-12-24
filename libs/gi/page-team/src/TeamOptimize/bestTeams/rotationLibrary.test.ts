import { describe, expect, it } from 'vitest'
import { gcsimLinkOf } from '../gcsimLink'
import { loadRotationLibrary } from './rotationLibrary'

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
})
