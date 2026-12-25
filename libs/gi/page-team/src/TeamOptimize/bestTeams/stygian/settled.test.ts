// juanlab: three teams for Stygian Onslaught, tests of the pieces two teams' builds cannot both be made of
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BestTeamRow } from '../searchRows'
import { dealCopies } from './settled'
import { timedTeam } from './sharing'
import type { FullRun } from './teamRuns'

const rowOf = (key: CharacterKey, from: 'free' | 'equipped', ids: string[]) =>
  ({
    members: [key],
    sources: { [key]: { kind: 'own', from } },
    gear: { [key]: { weaponId: ids[0]!, artifactIds: ids.slice(1) } },
    erShort: [],
    result: { builds: {} },
  }) as unknown as BestTeamRow
const runOf = (row: BestTeamRow) => ({
  row,
  run: {
    row,
    team: { tc: [], sources: {}, teamOpt: {} },
  } as unknown as FullRun,
})

describe('builds made of the free pieces', () => {
  it('do not keep two teams apart, as real ones do', () => {
    const gearOf = (from: 'free' | 'equipped') =>
      timedTeam(rowOf('Yelan', from, ['w', 'a']), [], [], false).gear
    expect(gearOf('free')).toEqual([])
    expect(gearOf('equipped')).toEqual(['w', 'a'])
  })

  it('of two runs that use the same piece the second is to be made again without it', () => {
    const { settled, copies, takenFor } = dealCopies(
      [
        runOf(rowOf('Yelan', 'free', ['w1', 'a1'])),
        runOf(rowOf('Xingqiu', 'free', ['w2', 'a1'])),
        runOf(rowOf('HuTao', 'equipped', ['w3', 'a3'])),
      ],
      [],
      []
    )
    expect(settled).toEqual([true, false, true])
    expect(copies).toEqual([['w1', 'a1'], [], []])
    expect([...takenFor(1)].sort()).toEqual(['a1', 'a3', 'w1', 'w3'])
  })
})
