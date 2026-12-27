import type { ShareKit } from './kit'
import { cleanNotes, drawMode, joinNotes, noteLines } from './notes'

const type = { size: 10 }
/** A letter is as wide as the size is high */
const kit = () => {
  const drawn: { value: string; x: number; y: number; size: number }[] = []
  const k = {
    p: { muted: '#888' },
    width: (value: string, { size }: { size: number }) => value.length * size,
    middle: (y: number) => y,
    text: (value: string, x: number, y: number, { size }: { size: number }) =>
      drawn.push({ value, x, y, size }),
  } as unknown as ShareKit
  return { k, drawn }
}
const lines = (text: string, letters: number) =>
  noteLines(kit().k, text, letters * 10, type)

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

describe('the game mode beside a picture’s figures', () => {
  const line = '3,106,837 DPR  ·  20.6s rotation'

  it('is on their line where both fit, from the left or up to the right', () => {
    const { k, drawn } = kit()
    expect(drawMode(k, 'Stygian Onslaught', line, 40, 100, 1200)).toBe(29)
    expect(drawn.map((t) => t.value.trim())).toEqual([
      'Stygian Onslaught',
      `·  ${line}`,
    ])
    expect(new Set(drawn.map((t) => t.y)).size).toBe(1)
    expect(drawn[0].x).toBe(40)
    drawn.length = 0
    drawMode(k, 'Stygian Onslaught', line, 1400, 100, 1200, { right: true })
    const last = drawn[1]
    expect(last.x + last.value.length * last.size).toBe(1400)
  })

  it('goes over it where they do not, no smaller than can be read', () => {
    const { k, drawn } = kit()
    expect(drawMode(k, 'Stygian Onslaught', line, 40, 100, 700)).toBe(58)
    expect(drawn.map((t) => t.value)).toEqual(['Stygian Onslaught', line])
    expect(drawn[1].y).toBeGreaterThan(drawn[0].y)
    expect(drawn[0].size).toBe(19)
  })

  it('takes no room when there is neither', () => {
    const { k, drawn } = kit()
    expect(drawMode(k, undefined, '', 0, 0, 500)).toBe(0)
    expect(drawMode(k, undefined, line, 0, 0, 900)).toBe(29)
    expect(drawn.map((t) => t.value)).toEqual([line])
  })
})
