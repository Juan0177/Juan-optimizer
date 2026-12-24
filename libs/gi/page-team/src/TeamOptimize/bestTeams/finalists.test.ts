import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { nextFull } from './finalists'
import type { BestTeamRow } from './searchRows'

const keys: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']

/** A team's row with this many TC members */
const row = (stage: BestTeamRow['stage'], dps: number, tc: number) =>
  ({
    stage,
    dps,
    total: dps * 20,
    seconds: 20,
    erShort: [],
    result: {},
    sources: Object.fromEntries(
      keys.map((k, i) => [
        k,
        i < tc
          ? { kind: 'tc', rolls: 20, asked: 20 }
          : { kind: 'own', from: 'equipped' },
      ])
    ),
  }) as unknown as BestTeamRow

describe('nextFull', () => {
  it.each([
    [1, 970],
    [2, 930],
    [3, 880],
    [4, 780],
  ])('with %i TC members, an estimate from %i may be of a team of 1000', (tc, least) => {
    const top = [1400, 1300, 1200, 1100, 1000].map(
      (dps): [string, BestTeamRow] => [`${dps}`, row('full', dps, 0)]
    )
    const against = (dps: number) =>
      nextFull([...top, ['new', row('estimate', dps, tc)]], () => false, false)
    expect(against(least + 1)).toMatchObject({ close: 1, needed: false })
    expect(against(least + 1).next![0]).toBe('new')
    expect(against(least - 1)).toEqual({
      next: undefined,
      needed: false,
      close: 0,
    })
  })
})
