import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const run = (text: string, members: CharacterKey[]) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(
      members.map((m) => [m, getCharEle(m)])
    ) as never,
    constellations: {},
    repeats: 1,
    keep: 'all',
  })

const warnsHeld = (text: string, members: CharacterKey[]) =>
  run(text, members).warnings.some((w) => w.includes('pressed, not held'))

describe('a held Skill where a kit’s state takes the button for a press', () => {
  it('Chiori: the second press in her window is Tapestry', () => {
    expect(warnsHeld('Chiori E hE', ['Chiori', 'Bennett'])).toBe(true)
    expect(warnsHeld('Chiori E E', ['Chiori', 'Bennett'])).toBe(false)
  })
  it('Kachina: with Turbo Twirly out, her Skill mounts it', () => {
    expect(warnsHeld('Kachina E hE', ['Kachina', 'Bennett'])).toBe(true)
    expect(warnsHeld('Kachina E E', ['Kachina', 'Bennett'])).toBe(false)
  })
  it('a held Skill outside those states is the kit’s own hold', () => {
    expect(warnsHeld('Chiori hE', ['Chiori', 'Bennett'])).toBe(false)
    expect(warnsHeld('Kachina hE', ['Kachina', 'Bennett'])).toBe(false)
  })
})
