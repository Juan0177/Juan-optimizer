import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationMember } from '../../parse'
import { parseRotation } from '../../parse'
import { frameOverrides, movedEdits } from '../../timing'

const keys: CharacterKey[] = ['Navia', 'Furina', 'Bennett']
const names: RotationMember[] = keys.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
const read = (text: string) => parseRotation(text, names)

describe('movedEdits', () => {
  // E Q N3 | E Q | E Q
  const written = read('Navia E Q N3 -> Furina E Q -> Bennett E Q')
  const edits = {
    2: { characterKey: 'Navia', text: 'N3', frames: 80 },
    4: { characterKey: 'Furina', text: 'Q', frames: 130 },
    6: { characterKey: 'Bennett', text: 'Q', frames: 55 },
  } as const

  it('takes a frame edit along to where its action went', () => {
    const next = read('Navia E N3 -> Furina E Q -> Bennett E Q')
    // (kept by position they would be lost, or be another action's: "Q" of Furina is at 3 now)
    expect(frameOverrides(next, edits)).toEqual({})
    const moved = movedEdits(written, next, edits)
    expect(frameOverrides(next, moved)).toEqual({ 1: 80, 3: 130, 5: 55 })
  })

  it('leaves out the edit of an action that is gone', () => {
    const next = read('Navia E Q N3 -> Furina E -> Bennett E Q')
    expect(movedEdits(written, next, edits)).toEqual({
      2: { characterKey: 'Navia', text: 'N3', frames: 80 },
      5: { characterKey: 'Bennett', text: 'Q', frames: 55 },
    })
  })

  it('keeps the edit of a Burst that is written otherwise', () => {
    for (const as of ['Q?', 'Q/N4', '[Q N1]?/[N2]']) {
      const next = read(`Navia E Q N3 -> Furina E ${as} -> Bennett E Q`)
      const at = next.steps[1].actions[1]
      expect(movedEdits(written, next, edits)[4]).toEqual({
        characterKey: 'Furina',
        text: at.text,
        frames: 130,
      })
      expect(frameOverrides(next, movedEdits(written, next, edits))[4]).toBe(
        130
      )
    }
  })

  it('does not take up an edit that no longer fits the rotation it was made for', () => {
    expect(
      movedEdits(written, written, {
        0: { characterKey: 'Navia', text: 'N2', frames: 9 },
      })
    ).toEqual({})
  })
})
