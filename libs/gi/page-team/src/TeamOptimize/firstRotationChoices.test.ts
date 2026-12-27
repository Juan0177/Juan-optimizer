import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { firstRotationChoices } from './FirstRotationsButton'

const names = (
  [
    ['Furina', 'Furina'],
    ['Escoffier', 'Escoffier'],
    ['Shenhe', 'Shenhe'],
    ['Skirk', 'Sköll'],
  ] as [CharacterKey, string][]
).map(([characterKey, name]) => ({ characterKey, name }))
const loop = 'Furina E D Q -> Escoffier E Q -> Shenhe hE Q -> Sköll tE Q N5'

describe('the first rotations offered in the writer', () => {
  it('are KQM’s, before the loop, with the names of the page', () => {
    const [first] = firstRotationChoices(loop, names, false)
    expect(first).toMatchObject({
      start: 'Sköll tE N1',
      opener: `Sköll tE N1 -> ${loop}`,
      from: { exact: true, guide: 'skirk' },
    })
  })

  it('from no Energy: the loop without its Bursts too', () => {
    const bare = 'Furina E D -> Escoffier E -> Shenhe hE -> Sköll tE Q N5'
    expect(firstRotationChoices(loop, names, true)).toMatchObject([
      { opener: bare },
      { opener: `Sköll tE N1 -> ${bare}` },
    ])
  })

  it('none while no rotation is written', () => {
    expect(firstRotationChoices('', names, true)).toEqual([])
    expect(firstRotationChoices(' ', names, false)).toEqual([])
  })
})
