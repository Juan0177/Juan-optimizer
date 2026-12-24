import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'
import { CharacterContext } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { BuildTcContexObj } from './BuildTcContext'
import { BuildTcContext } from './BuildTcContext'
import { InApp } from './tests/openTeam'
import { testTeam } from './tests/testTeam'
import { useSetLevels } from './useSetLevels'

afterEach(cleanup)

type SetBuildTc = BuildTcContexObj['setBuildTc']

/** The setters for `key`, on a build of its own levels when `buildTc` is given */
function levelsOf(key: CharacterKey, buildTc?: BuildTc) {
  const { database } = testTeam([{ key }])
  const character = database.chars.getWithInitWeapon(key)
  const { result } = renderHook(useSetLevels, {
    wrapper: (page) => {
      const setBuildTc: SetBuildTc = (change) => {
        if (typeof change === 'function' && buildTc) change(buildTc)
      }
      const children = createElement(
        CharacterContext.Provider,
        { value: { character } },
        createElement(
          BuildTcContext.Provider,
          { value: { buildTc, setBuildTc } as BuildTcContexObj },
          page.children
        )
      )
      return createElement(InApp, { database, children })
    },
  })
  return {
    database,
    set: (how: (set: ReturnType<typeof useSetLevels>) => void) =>
      act(() => how(result.current)),
  }
}

describe('setting a member’s levels', () => {
  it('levels the Traveler of every element at once, each with its own talents', () => {
    const { database, set } = levelsOf('TravelerPyro')
    for (const key of allTravelerKeys) database.chars.getWithInitWeapon(key)
    set((levels) => levels.setLevel({ level: 80, ascension: 6 }))
    set((levels) => levels.setTalent('burst', 8))
    for (const key of allTravelerKeys) {
      const { level, ascension, talent } = database.chars.get(key)!
      expect([key, level, ascension]).toEqual([key, 80, 6])
      expect(talent.burst === 8).toBe(key === 'TravelerPyro')
    }
  })

  it('changes a theorycraft build’s own levels only', () => {
    const buildTc = initCharTC('HuTao', 'StaffOfHoma')
    buildTc.character = {
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const { database, set } = levelsOf('HuTao', buildTc)
    const before = structuredClone(database.chars.get('HuTao'))
    set((levels) => {
      levels.setLevel({ level: 80 })
      levels.setConstellation(2)
      levels.setTalent('skill', 10)
    })
    expect(buildTc.character).toEqual({
      level: 80,
      ascension: 6,
      constellation: 2,
      talent: { auto: 9, skill: 10, burst: 9 },
    })
    expect(database.chars.get('HuTao')).toEqual(before)
  })
})
