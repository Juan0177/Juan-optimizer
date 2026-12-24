import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedCharacter } from '@genshin-optimizer/gi/db'
import { getCharSheet } from '@genshin-optimizer/gi/sheets'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { common, dataObjForCharacter, input } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { talentBoosts } from '../util/talentBoosts'

const character = (key: string, constellation: number, ascension: number) =>
  ({
    key,
    level: 90,
    constellation,
    ascension,
    talent: { auto: 9, skill: 9, burst: 9 },
  }) as ICachedCharacter

describe('talent boosts from the sheet alone', () => {
  it.each([
    [0, 0],
    [0, 6],
    [3, 6],
    [6, 6],
  ])('C%i at ascension %i: as the full calculation for everyone', (cons, asc) => {
    for (const key of allCharacterKeys) {
      const char = character(key, cons, asc)
      const sheet = getCharSheet(key, 'F')!.data
      const full = uiDataForTeam(
        { [key]: [sheet, dataObjForCharacter(char), common] },
        'F',
        key
      )[key]!.target
      expect([key, talentBoosts(char, 'F')]).toEqual([
        key,
        {
          auto: full.get(input.total.autoBoost).value,
          skill: full.get(input.total.skillBoost).value,
          burst: full.get(input.total.burstBoost).value,
        },
      ])
    }
  })
})
