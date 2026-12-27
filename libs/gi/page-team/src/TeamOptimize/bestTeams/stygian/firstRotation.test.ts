import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { ChosenRotation } from '../rotationFor'
import { firstRotationsOf } from './firstRotation'

const namesOf = (...keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const rotation = (text: string, opener = '') =>
  ({ kind: 'template', text, opener }) as unknown as ChosenRotation

describe('firstRotationsOf', () => {
  const names = namesOf('Furina', 'Escoffier', 'Shenhe', 'Skirk')
  const loop = 'Furina E D Q -> Escoffier E Q -> Shenhe hE Q -> Skirk tE Q N5'
  const bare = 'Furina E D -> Escoffier E -> Shenhe hE -> Skirk tE Q N5'

  it('has no Bursts but those that take no Energy', () => {
    const { options, replaces } = firstRotationsOf(rotation(loop), names)
    expect(replaces).toBe(false)
    expect(options).toMatchObject([
      { opener: bare, first: { hasBursts: true } },
      {
        opener: `Skirk tE N1 -> ${bare}`,
        first: { start: { text: 'Skirk tE N1', guide: 'skirk' } },
      },
    ])
    // (the loop itself is as it was)
    expect(options.every((o) => o.text === loop)).toBe(true)
  })

  it('takes the Bursts out of a written opener', () => {
    const { options, replaces } = firstRotationsOf(
      rotation(loop, 'Furina E Q -> Escoffier E Q -> Shenhe E -> Skirk E N5'),
      names
    )
    expect(replaces).toBe(true)
    expect(options[0]).toMatchObject({
      opener: 'Furina E -> Escoffier E -> Shenhe E -> Skirk E N5',
    })
    expect(options[0]!.first).toBeUndefined()
    expect(options).toHaveLength(3)
  })

  it('leaves an opener without Bursts to be tried as it is', () => {
    const opener = 'Furina E -> Escoffier E -> Shenhe E -> Skirk E N5'
    expect(firstRotationsOf(rotation(loop, opener), names).replaces).toBe(false)
  })
})
