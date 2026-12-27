import { parseRotation } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { playProblems } from './playCheck'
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

  // (KQM's were played by the tool that writes them)
  it("plays Prydwen's clean, everyone in them, at the constellations they are for", async () => {
    const library = await loadRotationLibrary()
    const unclean: [string, string[]][] = []
    for (const r of Object.values(library)
      .flatMap((teams) => Object.values(teams).flat())
      .filter((r) => r.source.name === 'Prydwen')) {
      const { members, text, opener, constellations } = r
      const { problems, fieldFrames } = playProblems({
        members,
        text,
        opener,
        checked: { constellations },
      })
      if (problems.length || members.some((k) => !fieldFrames[k]))
        unclean.push([text, problems])
    }
    expect(unclean).toEqual([])
  })
})
