import { describe, expect, it } from 'vitest'
import { GAME_NAMES } from './gameNames'
import { cleanText as cleanTextOf, problemKey } from './post'

const HOST = 'https://stellaroptimizer.com'
const cleanText = (text: string) => cleanTextOf(text, GAME_NAMES)

describe('the text of an error', () => {
  it('keeps of an address only the name of its file, and the place in it', () => {
    for (const [text, clean] of [
      [`at f (${HOST}/assets/a-Ab12.js:1:22)`, 'at f (a-Ab12.js:1:22)'],
      [`f@${HOST}/assets/a-Ab12.js:1:22`, 'f@a-Ab12.js:1:22'],
      [`at ${HOST}/?x=1#/teams/team_3:12:3`, 'at page:12:3'],
      [
        `Could not load ${HOST}/a.json?key=1#z now`,
        'Could not load a.json now',
      ],
      ['blob:https://stellaroptimizer.com/12-ab:1:2', '(data)'],
      ['https://enka.network/api/uid/812345678', 'page'],
      ['No showcase for 812345678', 'No showcase for #'],
    ])
      expect(cleanText(text)).toBe(clean)
  })

  it('leaves out the text a browser quotes from a file that is no JSON', () => {
    for (const [text, clean] of [
      [
        `Unexpected token 'M', "My "own" words"... is not valid JSON`,
        `Unexpected token 'M', "…" is not valid JSON`,
      ],
      [
        `Unexpected token 'M', ..."me":\nMy words" is not valid JSON`,
        `Unexpected token 'M', ..."…" is not valid JSON`,
      ],
      [
        `JSON Parse error: Unexpected identifier "My"`,
        `JSON Parse error: Unexpected identifier "…"`,
      ],
    ])
      expect(cleanText(text)).toBe(clean)
  })

  it('says that it was a character, a weapon or a set, not which', () => {
    for (const [text, clean] of [
      [
        'No build for HuTao, TravelerAnemo',
        'No build for (character), (character)',
      ],
      ["reading 'StaffOfHoma'", "reading '(weapon)'"],
      ['at char_Mona.GladiatorsFinale4', 'at char_(character).(set)4'],
    ])
      expect(cleanText(text)).toBe(clean)
  })

  it('leaves the names in it, which say what broke', () => {
    const text = "Cannot read properties of undefined (reading 'level')"
    expect(cleanText(text)).toBe(text)
  })
})

describe('the same error', () => {
  const stack = 'at f (a.js:1:2)\nat g (a.js:1:9)'

  it('is one whatever numbers and ids its text has', () => {
    expect(problemKey('No team_3 of 12', stack)).toBe(
      problemKey('No team_41 of 9', stack)
    )
  })

  it('is another from another place, or in other words', () => {
    const keys = [
      problemKey('No team', stack),
      problemKey('No build', stack),
      problemKey('No team', 'at f (a.js:1:3)'),
      problemKey('No team'),
    ]
    expect(new Set(keys).size).toBe(keys.length)
  })
})
