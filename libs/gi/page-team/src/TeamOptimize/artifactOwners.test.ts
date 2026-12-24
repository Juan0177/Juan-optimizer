import { cleanup, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { InApp } from '../tests/openTeam'
import { testTeam } from '../tests/testTeam'
import { useArtifactOwners } from './OtherCharsChooser'

afterEach(cleanup)

describe('the characters artifacts can be taken from', () => {
  const { database } = testTeam([
    { key: 'HuTao', set: 'CrimsonWitchOfFlames' },
    { key: 'Sucrose', set: 'ViridescentVenerer' },
    { key: 'Bennett', set: 'NoblesseOblige' },
    { key: 'Xingqiu' },
  ])
  const worn = (key: 'Sucrose' | 'Bennett') =>
    Object.values(database.chars.get(key)!.equippedArtifacts)
  const owners = (skip: string[], skipArts?: string[]) =>
    renderHook(
      () => useArtifactOwners(new Set(skip), skipArts && new Set(skipArts)),
      {
        wrapper: ({ children }) => createElement(InApp, { database, children }),
      }
    ).result.current.map(({ location, count }) => [location, count])

  it('are those who wear some, but for the open one', () => {
    expect(owners(['HuTao'])).toEqual([
      ['Bennett', 5],
      ['Sucrose', 5],
    ])
  })

  it('leave out pieces that can’t be taken, and who has no other on', () => {
    const { flower, ...others } =
      database.chars.get('Bennett')!.equippedArtifacts
    expect(flower).toBeTruthy()
    expect(
      owners(['HuTao'], [...worn('Sucrose'), ...Object.values(others)])
    ).toEqual([['Bennett', 1]])
  })
})
