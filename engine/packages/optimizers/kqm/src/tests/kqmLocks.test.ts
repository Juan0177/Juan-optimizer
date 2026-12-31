import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmLockedSets, kqmSets } from '../kqmArtifacts'
import { memberSpace } from '../kqmSpace'
import { kqmLockedWeapons, kqmWeapons } from '../kqmWeapons'

const kqm = (extra: Partial<TeamOptKqm>): TeamOptKqm => ({
  ...structuredClone(defaultTeamOptKqm),
  ...extra,
})
const member = (characterKey: TeamOptMember['characterKey']) =>
  ({ characterKey }) as TeamOptMember

describe('a member locked to several weapons', () => {
  it('may use only those of its type, each at its own refinement or the weapon’s', () => {
    const settings = kqm({
      refinements: { FavoniusSword: 3 },
      lockedWeapons: {
        Xingqiu: [
          { key: 'SacrificialSword', refinement: 1 },
          { key: 'FavoniusSword' },
          // (another type's: not its)
          { key: 'StaffOfHoma' },
        ],
      },
    })
    expect(kqmLockedWeapons('Xingqiu', settings)).toEqual([
      { key: 'SacrificialSword', refinement: 1 },
      { key: 'FavoniusSword', refinement: 3 },
    ])
    expect(new Set(kqmWeapons('Xingqiu', settings).map((w) => w.key))).toEqual(
      new Set(['SacrificialSword', 'FavoniusSword'])
    )
    expect(
      kqmWeapons('Xingqiu', settings, { all: true }).length
    ).toBeGreaterThan(2)
    expect(kqmLockedWeapons('Bennett', settings)).toBeUndefined()
  })
  it('none of its type: no lock', () => {
    const settings = kqm({
      lockedWeapons: { Xingqiu: [{ key: 'StaffOfHoma' }] },
    })
    expect(kqmLockedWeapons('Xingqiu', settings)).toBeUndefined()
    expect(kqmWeapons('Xingqiu', settings).length).toBeGreaterThan(1)
  })
})

describe('a member locked to artifact sets', () => {
  it('builds only from them, as 4 pieces or 2 + 2, over the sets list', () => {
    const settings = kqm({
      excludedSets: ['EmblemOfSeveredFate'],
      lockedSets: {
        Xingqiu: [
          'EmblemOfSeveredFate',
          'NoblesseOblige',
          'NoSuchSet' as never,
        ],
      },
    })
    expect(kqmLockedSets('Xingqiu', settings)).toEqual([
      'EmblemOfSeveredFate',
      'NoblesseOblige',
    ])
    const space = memberSpace(member('Xingqiu'), settings)
    expect(space.four).toEqual(['EmblemOfSeveredFate', 'NoblesseOblige'])
    expect(space.two).toEqual(space.four)
    // (the others: the list's)
    const other = memberSpace(member('Bennett'), settings)
    expect(other.four).toEqual(
      kqmSets().filter((k) => k !== 'EmblemOfSeveredFate')
    )
  })
})

describe('a member locked to main stats', () => {
  it('builds only with them, the other slots free, another element’s goblet too', () => {
    const settings = kqm({
      lockedMains: {
        Xingqiu: { sands: 'enerRech_' },
        Sucrose: { goblet: 'pyro_dmg_' },
      },
    })
    const { mains } = memberSpace(member('Xingqiu'), settings)
    expect(new Set(mains.map((m) => m.sands))).toEqual(new Set(['enerRech_']))
    expect(new Set(mains.map((m) => m.goblet)).size).toBeGreaterThan(1)
    expect(
      new Set(
        memberSpace(member('Sucrose'), settings).mains.map((m) => m.goblet)
      )
    ).toEqual(new Set(['pyro_dmg_']))
  })
})
