import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expect, it, vi } from 'vitest'
import { createKqmRunNearOptions } from '../kqmRunNearOptions'
import type { KqmBuild } from '../kqmTypes'

type Args = Parameters<typeof createKqmRunNearOptions>

const build = (key: KqmBuild['weapon']['key']): KqmBuild => ({
  weapon: { key, refinement: 1 },
  sets: {},
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' },
  rolls: {},
})

it('a team as it plays itself: artifacts searched for all but the members that keep their own', async () => {
  const builds = {
    HuTao: build('StaffOfHoma'),
    Yelan: build('FavoniusWarbow'),
    Xingqiu: build('SacrificialSword'),
  }
  const searchArtifacts = vi.fn(async (ck: CharacterKey) => [
    { build: builds[ck as keyof typeof builds], score: { total: 1 } },
  ])
  const { asItPlays } = createKqmRunNearOptions(
    {
      builds,
      rankedMembers: [],
      ownBuilds: { HuTao: builds.HuTao },
    } as unknown as Args[0],
    {
      ownPlays: { of: async () => undefined },
      searchArtifacts,
    } as unknown as Args[1],
    {} as Args[2],
    {} as Args[3],
    () => false
  )
  const next = { ...builds, Xingqiu: build('FavoniusSword') }
  const played = await asItPlays(next)
  // (the changed one first)
  expect(searchArtifacts.mock.calls.map(([ck]) => ck)).toEqual([
    'Xingqiu',
    'Yelan',
  ])
  expect(played!.team.HuTao).toBe(builds.HuTao)
})
