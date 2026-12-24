import { describe, expect, it } from 'vitest'
import { fitsTeam, templateText } from './rotationText'

const names = [
  { characterKey: 'RaidenShogun' as const, name: 'Raiden Shogun' },
  { characterKey: 'KaedeharaKazuha' as const, name: 'Kaedehara Kazuha' },
]

describe("a template's text with the team's names (parser audit RP-28)", () => {
  it('names every step, whatever separates them', () => {
    for (const separator of [' -> ', ' → ', '\n', '; ', ', '])
      expect(
        templateText(`RaidenShogun E${separator}KaedeharaKazuha hE Q`, names)
      ).toBe(`Raiden Shogun E${separator}Kaedehara Kazuha hE Q`)
  })
  it('keeps the rest as written, notes and a loop back too', () => {
    expect(
      templateText(
        'RaidenShogun E (note, with a comma) -> KaedeharaKazuha hE -> RaidenShogun',
        names
      )
    ).toBe(
      'Raiden Shogun E (note, with a comma) -> Kaedehara Kazuha hE -> Raiden Shogun'
    )
  })
  it('names the steps with invisible characters in the text, which it keeps (RP-62)', () => {
    expect(
      templateText('KaedeharaKazuha E\u200b Q -> RaidenShogun\u200b E Q', names)
    ).toBe('Kaedehara Kazuha E\u200b Q -> Raiden Shogun\u200b E Q')
  })
})

describe('a written rotation for the team there is now', () => {
  it('fits when every step is a member’s, whatever else is written', () => {
    for (const text of [
      'Raiden Shogun E -> Kaedehara Kazuha hE Q -> Raiden Shogun Q N3',
      'Raiden Shogun E (note, with a comma) -> Kaedehara Kazuha hE',
      '',
    ])
      expect(fitsTeam(text, names)).toBe(true)
  })
  it('does not with a step of someone who has left', () => {
    expect(fitsTeam('Raiden Shogun E -> Bennett Q E', names)).toBe(false)
    expect(fitsTeam('Bennett Q E -> Raiden Shogun E', names)).toBe(false)
  })
})
