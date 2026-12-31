import { characterCalled, charactersWith } from './characterNames'
import type { PageCharacter } from './pageData'

const character = (key: string, name: string, element: string) =>
  ({ key, name, element }) as PageCharacter
const all = [
  character('Anastasya', 'Tsaritsa', 'cryo'),
  character('RaidenShogun', 'Raiden Shogun', 'electro'),
  character('KamisatoAyaka', 'Kamisato Ayaka', 'cryo'),
  character('KamisatoAyato', 'Kamisato Ayato', 'hydro'),
  character('TravelerPyro', 'Pyro Traveler', 'pyro'),
  character('TravelerCryo', 'Cryo Traveler', 'cryo'),
  character('HuTao', 'Hu Tao', 'pyro'),
  character('YunJin', 'Yun Jin', 'geo'),
]
const keyOf = (name: string) => characterCalled(name, all)?.key

describe('whom a name means', () => {
  it.each([
    ['hu tao', 'HuTao'],
    ['HuTao', 'HuTao'],
    ['Hu-Tao', 'HuTao'],
    ['Raiden', 'RaidenShogun'],
    ['Ayaka', 'KamisatoAyaka'],
    ['Ayaka Kamisato', 'KamisatoAyaka'],
    ['Traveler Pyro', 'TravelerPyro'],
    ['Pyro Traveler', 'TravelerPyro'],
    ['Tsaritsa', 'Anastasya'],
    ['Anastasya', 'Anastasya'],
    ['yun', 'YunJin'],
  ])('%s', (name, key) => {
    expect(keyOf(name)).toBe(key)
  })

  it('guesses nobody when it could be two, or none', () => {
    expect(keyOf('Kamisato')).toBeUndefined()
    expect(keyOf('Traveler')).toBeUndefined()
    expect(keyOf('Childe')).toBeUndefined()
    expect(keyOf('')).toBeUndefined()
  })

  it('finds by part of a name and by element', () => {
    const found = (text: string) => charactersWith(text, all).map((c) => c.key)
    expect(found('aya')).toEqual(['KamisatoAyaka', 'KamisatoAyato'])
    expect(found('cryo')).toEqual([
      'Anastasya',
      'KamisatoAyaka',
      'TravelerCryo',
    ])
    expect(found('')).toHaveLength(all.length)
    expect(found('zzz')).toEqual([])
  })
})
