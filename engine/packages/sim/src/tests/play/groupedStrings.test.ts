/**
 * A Normal Attack string written at once ("N5") plays as its presses written one by one
 * ("N1 N1 N1 N1 N1"), every kit in every form its Skill and Burst give it: the same hits on the
 * same frames, and the next action no earlier or later. Hitlag landing in the string moves its later
 * presses, and a form that ends in it leaves the rest to the ordinary string.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { play } from '../kit'

/**
 * Whose string gives itself ATK SPD: a string written at once keeps the speed it started with
 * (Jean's C2, Rosaria's and Xinyan's C1)
 */
const SPEEDS_ITSELF: CharacterKey[] = ['Jean', 'Rosaria', 'Xinyan']

const played = (text: string, who: CharacterKey, cons: number) => {
  const { actions, hits } = play(text, [who], { cons })
  return {
    next: actions.at(-1)?.start,
    // (the label may count the presses of a string: "Tap 2")
    hits: hits
      .filter((h) => !h.path[0].startsWith('_'))
      .map((h) => `${Math.round(h.t)} ${h.path.join('.')}`)
      .sort(),
  }
}

describe('a string written at once plays as its presses one by one', () => {
  it.each(
    (Object.keys(kitModels) as CharacterKey[]).flatMap((who) =>
      [0, 6].map((cons) => [who, cons] as const)
    )
  )('%s C%i', (who, cons) => {
    if (cons && SPEEDS_ITSELF.includes(who)) return
    for (const lead of ['', 'E ', 'Q ', 'E Q ', 'hE ']) {
      const at = (string: string) =>
        played(`${who} ${lead}${string} W40f N1 D`, who, cons)
      expect(at('N7'), lead).toEqual(at('N1 N1 N1 N1 N1 N1 N1'))
    }
  })
})
