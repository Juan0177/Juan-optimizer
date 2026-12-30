import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { ICachedArtifact, OptConfig } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { memberPools, teamOptPool } from '../teamState'

const art = (id: string, location = '') =>
  ({
    id,
    level: 20,
    slotKey: 'flower',
    mainStatKey: 'hp',
    location,
  }) as unknown as ICachedArtifact
const arts = [art('a'), art('b'), art('c', 'Bennett')]
const member = { location: 'Bennett' } as unknown as TeamOptMember
const optConfig = (artExclusion: string[] = []) =>
  ({ mainStatKeys: {}, artExclusion }) as unknown as OptConfig
const ids = (xs: ICachedArtifact[]) => xs.map((x) => x.id)
const pool = (teamOpt = initTeamOpt(), own: string[] = []) =>
  ids(teamOptPool(arts, member, optConfig(own), teamOpt, new Set(), new Set()))

describe("Team Optimize: the team's excluded artifacts", () => {
  it('leaves out the artifacts excluded for the team, equipped ones included', () => {
    expect(pool()).toEqual(['a', 'b', 'c'])
    const teamOpt = { ...initTeamOpt(), excludedArts: ['b', 'c'] }
    expect(pool(teamOpt)).toEqual(['a'])
  })
  it("still leaves out a member's own exclusions, unless the team uses them", () => {
    expect(pool(initTeamOpt(), ['a'])).toEqual(['b', 'c'])
    const teamOpt = { ...initTeamOpt(), useExcludedArts: true }
    expect(pool(teamOpt, ['a'])).toEqual(['a', 'b', 'c'])
    // (the team's list applies either way)
    expect(pool({ ...teamOpt, excludedArts: ['b'] }, ['a'])).toEqual(['a', 'c'])
  })
  it('leaves nothing out while the list is off, and keeps it', () => {
    const teamOpt = {
      ...initTeamOpt(),
      excludedArts: ['b', 'c'],
      excludedArtsOff: true,
    }
    expect(pool(teamOpt, ['a'])).toEqual(['a', 'b', 'c'])
    expect(pool({ ...teamOpt, excludedArtsOff: undefined }, ['a'])).toEqual([])
  })
  it('starts empty', () => {
    expect(initTeamOpt().excludedArts).toEqual([])
  })
})

describe("Team Optimize: a run's pools", () => {
  const bennett = { ...member, characterKey: 'Bennett' } as TeamOptMember
  const fischl = {
    characterKey: 'Fischl',
    location: 'Fischl',
  } as unknown as TeamOptMember
  const pools = (own: string[] = []) =>
    memberPools(
      arts,
      { Bennett: optConfig(own), Fischl: optConfig() },
      initTeamOpt(),
      new Set()
    )

  it('are what each member may use, without what others took', () => {
    const { poolOf } = pools(['a'])
    for (const taken of [[], ['b'], ['a', 'c'], []])
      for (const [who, own] of [
        [bennett, ['a']],
        [fischl, []],
      ] as const)
        expect(poolOf(who, new Set(taken))).toEqual(
          teamOptPool(
            arts,
            who,
            optConfig([...own]),
            initTeamOpt(),
            new Set(),
            new Set(taken)
          )
        )
    expect(ids(poolOf(bennett))).toEqual(['b', 'c'])
    expect(ids(poolOf(fischl))).toEqual(['a', 'b'])
  })
  it('stay whole when a list one gave is changed', () => {
    const { poolOf } = pools()
    poolOf(bennett).length = 0
    expect(ids(poolOf(bennett))).toEqual(['a', 'b', 'c'])
  })
  it('tell whether a member may use a piece', () => {
    const { mayUse } = pools(['a'])
    expect(arts.filter((piece) => mayUse(bennett, piece))).toEqual([
      arts[1],
      arts[2],
    ])
    expect(arts.filter((piece) => mayUse(fischl, piece))).toEqual([
      arts[0],
      arts[1],
    ])
  })
  it('are empty for a member without settings', () => {
    const { mayUse, poolOf } = memberPools(arts, {}, initTeamOpt(), new Set())
    expect(poolOf(bennett)).toEqual([])
    expect(mayUse(bennett, arts[0])).toBe(false)
  })
})

describe('Team Optimize: whose artifacts it takes', () => {
  // the member is Bennett; Fischl and Keqing are outside the team
  const owned = [
    art('a'),
    art('b', 'Bennett'),
    art('f', 'Fischl'),
    art('k', 'Keqing'),
  ]
  const take = (teamOpt: ReturnType<typeof initTeamOpt>) =>
    ids(
      teamOptPool(
        owned,
        member,
        optConfig(),
        teamOpt,
        new Set(['Bennett']),
        new Set()
      )
    )
  it("takes other characters' artifacts only when asked, and not those left out", () => {
    expect(take(initTeamOpt())).toEqual(['a', 'b'])
    const others = { ...initTeamOpt(), useOtherChars: true }
    expect(take(others)).toEqual(['a', 'b', 'f', 'k'])
    expect(take({ ...others, excludedLocations: ['Keqing'] })).toEqual([
      'a',
      'b',
      'f',
    ])
    // (the list only narrows "Other characters’ artifacts": off, none are taken anyway)
    expect(take({ ...initTeamOpt(), excludedLocations: ['Keqing'] })).toEqual([
      'a',
      'b',
    ])
  })
  it("always takes the team's own artifacts, even if a member is listed", () => {
    const teamOpt = {
      ...initTeamOpt(),
      useOtherChars: true,
      excludedLocations: ['Bennett' as const],
    }
    expect(take(teamOpt)).toEqual(['a', 'b', 'f', 'k'])
  })
})
