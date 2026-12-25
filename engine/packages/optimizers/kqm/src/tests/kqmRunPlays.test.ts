/** The rotation played again as builds change, and ahead of that (`createKqmRunPlays`) */
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { createKqmRunPlays } from '../kqmRunPlays'
import type { KqmBuild } from '../kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>
type Parts = Parameters<typeof createKqmRunPlays>

const buildOf = (atk_: number): KqmBuild => ({
  weapon: { key: 'AquilaFavonia', refinement: 1 },
  sets: { NoblesseOblige: 4 },
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' },
  rolls: { atk_ },
})

/** A rotation as long as Bennett has ATK rolls (`builders`: played in a worker) */
function setup({ builders = true }: { builders?: boolean } = {}) {
  const builds: Team = { Bennett: buildOf(1) }
  const plays: number[] = []
  const conditionals = { value: {} }
  const played: { value: KqmPlayed | undefined } = { value: undefined }
  const run = createKqmRunPlays(
    {
      calculator: { value: undefined },
      calculatorFor: () => undefined,
      isRefit: false,
      played,
      replay: () => undefined,
      rotationTimeNow: () => 20,
    } as unknown as Parts[0],
    {
      builder: builders ? {} : undefined,
      builds,
      conditionals,
      ruleConditionals: () => conditionals.value,
      work: {},
      workFor: () => ({}),
      workKey: () => '',
    } as unknown as Parts[1],
    {
      bare: { value: true },
      lastRead: { value: {} },
      lastReplayed: { value: {} },
      ownPlays: { sameAs: () => undefined },
      playBuilds: async (state: Team): Promise<KqmPlayed> => {
        const { atk_ = 0 } = state.Bennett!.rolls
        plays.push(atk_)
        return { attacks: {}, rotationTime: atk_ }
      },
      setSearches: new Map(),
    } as unknown as Parts[2]
  )
  return { builds, conditionals, played, plays, ...run }
}

describe('the rotation played ahead of its replay', () => {
  it('is the replay of the same builds', async () => {
    const { builds, playAhead, played, plays, replayFor } = setup()
    playAhead()
    playAhead()
    expect(plays).toEqual([1])
    expect(await replayFor(builds, true)).toBe(true)
    expect(played.value!.rotationTime).toBe(1)
    // (played already)
    playAhead()
    expect(await replayFor(builds, true)).toBe(false)
    expect(plays).toEqual([1])
  })

  it('counts for nothing once the builds or the rules changed', async () => {
    const { builds, conditionals, playAhead, played, plays, replayFor } =
      setup()
    playAhead()
    builds.Bennett = buildOf(2)
    expect(await replayFor(builds, true)).toBe(true)
    expect(played.value!.rotationTime).toBe(2)
    expect(plays).toEqual([1, 2])
    builds.Bennett = buildOf(3)
    playAhead()
    conditionals.value = {}
    await replayFor(builds, true)
    expect(plays).toEqual([1, 2, 3, 3])
  })

  it('is left to the replay where no worker plays it meanwhile', async () => {
    const { builds, playAhead, plays, replayFor } = setup({ builders: false })
    playAhead()
    expect(plays).toEqual([])
    await replayFor(builds, true)
    expect(plays).toEqual([1])
  })
})
