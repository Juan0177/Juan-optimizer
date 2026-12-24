import { parseRotation } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { loadRotationLibrary } from './rotationLibrary'

describe('rotation library (juanlab), every entry', () => {
  it('reads back without warnings', async () => {
    const library = await loadRotationLibrary()
    const warned: string[] = []
    for (const teams of Object.values(library))
      for (const list of Object.values(teams))
        for (const r of list) {
          const names = r.members.map((characterKey) => ({
            characterKey,
            name: characterKey,
          }))
          for (const text of [r.text, r.opener ?? ''])
            if (parseRotation(text, names).warnings.length)
              warned.push(r.source.url)
        }
    expect(warned).toEqual([])
  })
})
