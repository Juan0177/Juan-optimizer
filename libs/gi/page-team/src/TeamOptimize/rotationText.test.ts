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
  // juanlab: the rotation library's texts have blocks
  it('names the steps inside blocks and keeps their brackets, conditions and branches', () => {
    expect(
      templateText(
        '{KaedeharaKazuha Q? | KaedeharaKazuha E} -> {if .raiden.burst.ready: RaidenShogun Q | {while !.kazuha.burst.ready: KaedeharaKazuha N1 -> RaidenShogun N1}} -> RaidenShogun',
        names
      )
    ).toBe(
      '{Kaedehara Kazuha Q? | Kaedehara Kazuha E} -> {if .raiden.burst.ready: Raiden Shogun Q | {while !.kazuha.burst.ready: Kaedehara Kazuha N1 -> Raiden Shogun N1}} -> Raiden Shogun'
    )
  })
  it('reads the text by the names it was written with (juanlab)', () => {
    expect(
      templateText(
        'Raiden Shogun E -> {Kaedehara Kazuha Q? | Raiden Shogun N1}',
        names.map(({ characterKey }) => ({ characterKey, name: characterKey })),
        names
      )
    ).toBe('RaidenShogun E -> {KaedeharaKazuha Q? | RaidenShogun N1}')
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
