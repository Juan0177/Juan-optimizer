import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'

const members: CharacterKey[] = ['Zibai', 'Linnea', 'Columbina', 'Illuga']
const text =
  'bina EQ -> illuga EQ -> linnea E -> Zibai E N1 E N4 E N4 Q E N2 E -> bina'

describe('rotation simulator', () => {
  it('parses the rotation', () => {
    const p = parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    )
    expect(p.warnings).toEqual([])
    expect(p.steps.map((s) => s.characterKey)).toEqual([
      'Columbina',
      'Illuga',
      'Linnea',
      'Zibai',
    ])
    expect(p.loopsTo).toBe('Columbina')
    expect(p.steps[3].actions.map((a) => a.text).join(' ')).toBe(
      'E N1 E N4 E N4 Q E N2 E'
    )
  })
})
