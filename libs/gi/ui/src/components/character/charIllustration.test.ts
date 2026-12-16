import {
  charIllustration,
  charSplashSet,
} from '@genshin-optimizer/gi/char-cards'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'

describe('character art', () => {
  it('a character with splash art shows its card, not a pre-release illustration', () => {
    const both = allCharacterKeys.filter(
      (ck) => charSplashSet(ck, 'F') && charIllustration(ck)
    )
    expect(both).toEqual([])
  })
})
