import type { ShareKit } from './kit'
import { cleanNotes, joinNotes, noteLines } from './notes'

/** A letter is as wide as the size is high */
const kit = {
  width: (value: string, { size }: { size: number }) => value.length * size,
} as unknown as ShareKit
const lines = (text: string, letters: number) =>
  noteLines(kit, text, letters * 10, { size: 10 })

describe('the notes of a share picture', () => {
  it('are joined without the empty ones', () => {
    expect(joinNotes(['KQM Standard', undefined, '', 'Enemy Lv. 100'])).toBe(
      'KQM Standard  ·  Enemy Lv. 100'
    )
    expect(joinNotes([undefined, ''])).toBe('')
  })

  it('lose what is blank around them, not their own lines', () => {
    expect(cleanNotes('  Two targets \t\nthen one  \n\n\n\nAoE\n ')).toBe(
      'Two targets\nthen one\n\nAoE'
    )
    expect(cleanNotes(' \n \n')).toBe('')
  })

  it('stay on one line where they fit', () => {
    expect(lines('KQM Standard  ·  First 4', 30)).toEqual([
      'KQM Standard  ·  First 4',
    ])
  })

  it('break between two notes first, then between a note’s parts, then its words', () => {
    const text = 'KQM Standard · Talents 9/9/9  ·  First 4  ·  Lv. 100'
    expect(lines(text, 30)).toEqual([
      'KQM Standard · Talents 9/9/9',
      'First 4  ·  Lv. 100',
    ])
    expect(lines(text, 20)).toEqual([
      'KQM Standard',
      'Talents 9/9/9',
      'First 4  ·  Lv. 100',
    ])
    expect(lines('two targets for ten seconds', 12)).toEqual([
      'two targets',
      'for ten',
      'seconds',
    ])
  })

  it('keep the lines they were typed on, an empty one too', () => {
    expect(lines('one\ntwo\n\nthree', 20)).toEqual(['one', 'two', '', 'three'])
  })

  it('break a word longer than a line anywhere, and lose none of it', () => {
    const word = 'https://example.com/abcdefghijklmnopqrstuvwxyz'
    const shown = lines(`see ${word}`, 10)
    for (const line of shown) expect(line.length).toBeLessThanOrEqual(10)
    expect(shown.join('').replace(/ /g, '')).toBe(`see${word}`)
  })
})
