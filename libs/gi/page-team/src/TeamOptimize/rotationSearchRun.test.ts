import type { RotationScore } from '@genshin-optimizer/engine/optimizers/rotation'
import { loopKey } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoundRotation, SearchStage } from './rotationSearchRun'
import {
  listedRotations,
  NoFirstBuilds,
  runRotationSearch,
  searchParts,
} from './rotationSearchRun'
import type {
  FindBuilds,
  FoundBuilds,
  RotationSearchSource,
} from './rotationSearchSource'

/** A made-up player: each rotation's score by its text, and the time its plays take (ms) */
const player = {
  score: (_: string): RotationScore | undefined => undefined,
  played: [] as string[],
  out: 0,
  now: 0,
}
const PLAY_MS = 10
const playerWith: Parameters<typeof runRotationSearch>[0]['playerWith'] =
  () => {
    player.out++
    return {
      threads: () => 2,
      play: async ({ text }) => {
        player.played.push(text)
        player.now += PLAY_MS
        return player.score(text)
      },
      score: async (texts) => texts.map(player.score),
      release: () => {
        player.out--
      },
    }
  }

const names = (['Furina', 'KaedeharaKazuha', 'Neuvillette'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const written =
  'Furina E Q -> KaedeharaKazuha E P -> Neuvillette Q E CA CA -> Furina'
const wordsOf = (text: string, key: CharacterKey) =>
  rotationWords(text, names).flatMap((s) =>
    s.characterKey === key ? s.words : []
  )
/** 1000, 10 more for each word of Neuvillette's up to 12, 1 less for each other one */
const score = (text: string): RotationScore => {
  const words = rotationWords(text, names).flatMap((s) => s.words).length
  const own = wordsOf(text, 'Neuvillette').length
  return {
    dps: 1000 + 10 * Math.min(12, own) - (words - own),
    time: 20,
    er: {},
    warnings: [],
  }
}

beforeEach(() => {
  player.score = score
  player.played = []
  player.out = 0
  player.now = 0
  // (only plays take time: a search plays as many however busy the machine is)
  vi.spyOn(Date, 'now').mockImplementation(() => player.now)
})
afterEach(() => {
  vi.restoreAllMocks()
})
const onRealTime = () => vi.mocked(Date.now).mockRestore()

/**
 * Builds that add a tenth to what a rotation deals, for every rotation or those of `meets`;
 * `plays`: how one plays with them, if that is told
 */
function madeUpBuilds(
  meets: (text: string) => boolean = () => true,
  plays: Pick<FoundBuilds, 'time' | 'er'> = {}
) {
  const asked: string[] = []
  const dpsOf = (text: string) => player.score(text)!.dps * 1.1
  const sourceOf = (text: string): RotationSearchSource => ({
    tab: 'team',
    setup: {
      play: 'team',
      teamId: 'team',
      gender: 'F',
      names,
      teamOpt: initTeamOpt(),
      opener: '',
      timing: { edits: {} },
      frameData: { hitlag: {}, cancels: {} },
      constellations: {},
      gear: {},
      overrides: {},
    } as unknown as RotationSearchSource['setup'],
    funded: { Neuvillette: 120 },
    dps: dpsOf(text),
    manualEr: true,
    prices: async () => ({}),
    confirm: findBuilds,
  })
  const findBuilds: FindBuilds = async (text) => {
    asked.push(text)
    return meets(text)
      ? { dps: dpsOf(text), ...plays, next: sourceOf(text) }
      : undefined
  }
  return { asked, findBuilds, sourceOf }
}

function search(
  options: Partial<Parameters<typeof runRotationSearch>[0]> &
    Pick<Parameters<typeof runRotationSearch>[0], 'findBuilds'>
) {
  const stages: SearchStage['phase'][] = []
  const started = vi.fn()
  const outcome = runRotationSearch({
    playerWith,
    names,
    main: 'Neuvillette',
    seconds: 1,
    pause: async () => undefined,
    isCancelled: () => false,
    onStage: ({ phase }) => {
      if (stages.at(-1) !== phase) stages.push(phase)
    },
    onStarted: () => {
      started()
      stages.push('starting')
    },
    ...options,
  })
  return { outcome, stages, started }
}

describe('a tab’s rotation search', () => {
  it('needs nothing but the main DPS: it finds builds for a first rotation, then better ones', async () => {
    const { asked, findBuilds } = madeUpBuilds()
    const { outcome, stages, started } = search({ findBuilds })
    const { found, yours, played } = await outcome
    expect(stages.slice(0, 3)).toEqual(['firstBuilds', 'starting', 'search'])
    expect(stages).toContain('builds')
    expect(started).toHaveBeenCalledOnce()
    expect(yours).toBeUndefined()
    expect(played).toBeGreaterThan(20)
    // (the first builds were for a rotation of the team's kits; the best has builds of its own)
    expect(wordsOf(asked[0], 'Neuvillette').length).toBeGreaterThan(0)
    expect(found[0].checked).toBe(true)
    expect(asked).toContain(found[0].text)
    expect(found[0].dps).toBeGreaterThan(score(asked[0]).dps * 1.1)
    // (none is another one written from another visit, or with its repeats written out)
    const loopsOf = (texts: string[]) =>
      new Set(texts.map((text) => loopKey(rotationWords(text, names)))).size
    expect(loopsOf(found.map((r) => r.text))).toBe(found.length)
    expect(loopsOf(asked)).toBe(asked.length)
    // (no player is left)
    expect(player.out).toBe(0)
  })

  it('goes on from the builds shown and the rotation written, which stays apart as yours', async () => {
    const { asked, findBuilds, sourceOf } = madeUpBuilds()
    const { outcome, stages } = search({
      findBuilds,
      source: sourceOf(written),
      written,
    })
    const { found, yours } = await outcome
    expect(stages).not.toContain('firstBuilds')
    expect(asked).not.toContain(written)
    expect(yours!.text).toBe(written)
    expect(yours!.dps).toBeCloseTo(score(written).dps * 1.1)
    expect(found.map((r) => r.text)).not.toContain(written)
    expect(found[0].dps).toBeGreaterThan(yours!.dps)
    // (estimates are what the rotation would have with builds of its own)
    for (const { dps, text } of found)
      expect(dps).toBeCloseTo(score(text).dps * 1.1)
  })

  it('without a run yet, its first builds are for the rotation written', async () => {
    const { asked, findBuilds } = madeUpBuilds()
    const { outcome } = search({ findBuilds, written })
    expect((await outcome).yours!.text).toBe(written)
    expect(asked[0]).toBe(written)
  })

  it('another main DPS: the rotation written is no start', async () => {
    const { asked, findBuilds, sourceOf } = madeUpBuilds()
    const { outcome, stages } = search({
      findBuilds,
      source: sourceOf(written),
      written,
      main: 'KaedeharaKazuha',
    })
    const { found, yours } = await outcome
    expect(stages[0]).toBe('firstBuilds')
    expect(asked).not.toContain(written)
    expect(yours).toBeUndefined()
    expect(found.length).toBeGreaterThan(0)
  })

  it('only changes to yours: nothing else is played', async () => {
    const { findBuilds, sourceOf } = madeUpBuilds()
    const { outcome } = search({
      findBuilds,
      source: sourceOf(written),
      written,
      only: {
        order: true,
        visits: false,
        attacks: false,
        actions: false,
        cadence: false,
      },
    })
    await outcome
    expect(new Set(player.played).size).toBeGreaterThan(1)
    for (const text of player.played)
      for (const { characterKey } of names)
        expect(wordsOf(text, characterKey)).toEqual(
          wordsOf(written, characterKey)
        )
  })

  it('no builds for any first rotation: it says so, having tried yours and three others', async () => {
    const { asked, findBuilds } = madeUpBuilds(() => false)
    const { outcome, started } = search({ findBuilds, written })
    await expect(outcome).rejects.toBeInstanceOf(NoFirstBuilds)
    expect(asked[0]).toBe(written)
    expect(new Set(asked).size).toBe(4)
    expect(started).not.toHaveBeenCalled()
  })

  const burstOf = (text: string) =>
    wordsOf(text, 'Furina').find((word) => /^Q/.test(word))
  /**
   * Builds with 200% for Furina, whose Burst gains more used every time than when ready, and needs
   * `most` %, or half of it; a search takes 250% to be in reach
   */
  const shortBuilds = (most: number, tab: 'kqm' | 'team' = 'team') => {
    const { asked, findBuilds, sourceOf } = madeUpBuilds()
    const needOf = (text: string) => {
      const burst = burstOf(text)
      return burst ? (burst === 'Q' ? most : most / 2) : 100
    }
    player.score = (text) => {
      const played = score(text)
      const burst = burstOf(text)
      const gain = burst ? (burst === 'Q' ? 60 : 30) : 0
      return { ...played, dps: played.dps + gain, er: { Furina: needOf(text) } }
    }
    const source = (text: string): RotationSearchSource => ({
      ...sourceOf(text),
      funded: { Furina: 200 },
      prices: async () => ({
        Furina: { roll: 0, er: 5, floor: 100, cap: 250 },
      }),
      confirm: find,
    })
    const find: FindBuilds = async (text, ...args) => {
      const { dps } = (await findBuilds(text, ...args)) as FoundBuilds
      const needs = needOf(text)
      const builds = { dps, er: { Furina: needs }, next: source(text) }
      return needs <= 200
        ? builds
        : {
            short: { Furina: { needs, reached: 200 } },
            ...(tab === 'kqm' && { nearest: builds }),
          }
    }
    return { asked, find, source, needOf }
  }

  it('starts with fewer Bursts where no builds can fund them all', async () => {
    const half = shortBuilds(400)
    const found = await search({ findBuilds: half.find }).outcome
    expect(half.asked.slice(0, 2).map(burstOf)).toEqual(['Q', 'Q?'])
    expect(found.found[0].checked).toBe(true)
    const none = shortBuilds(1000)
    const { outcome, started } = search({ findBuilds: none.find })
    await outcome
    expect(none.asked.slice(0, 3).map(burstOf)).toEqual(['Q', 'Q?', undefined])
    expect(started).toHaveBeenCalledOnce()
  })

  it('…and never lists one that needs more than builds have', async () => {
    for (const tab of ['team', 'kqm'] as const) {
      const { find, needOf } = shortBuilds(400, tab)
      const { found } = await search({ findBuilds: find }).outcome
      expect(found.length).toBeGreaterThan(1)
      for (const { text } of found)
        expect(needOf(text)).toBeLessThanOrEqual(200)
    }
  })

  it('goes on to the next best where no builds fund the best, and asks for no more like it', async () => {
    const { find, asked, source } = shortBuilds(230)
    const without = written.replace('Furina E Q', 'Furina E')
    const { found } = await search({
      findBuilds: find,
      source: source(without),
      written: without,
    }).outcome
    expect(asked.map(burstOf)).toContain('Q')
    expect(asked.filter((text) => burstOf(text) === 'Q')).toHaveLength(1)
    expect(found[0].checked).toBe(true)
    expect(burstOf(found[0].text)).toBe('Q?')
    for (const { text } of found) expect(burstOf(text)).not.toBe('Q')
  })

  it('the rotation written is played as it is with the KQM builds nearest to its needs', async () => {
    const { find, asked, needOf } = shortBuilds(400, 'kqm')
    const { yours, found } = await search({ findBuilds: find, written }).outcome
    expect(asked[0]).toBe(written)
    expect(yours!.text).toBe(written)
    // (others may need as much as it does)
    expect(found.some(({ text }) => needOf(text) === 400)).toBe(true)
  })

  it('changes to yours only: with fewer Bursts, unless their number stays', async () => {
    const only = {
      order: true,
      visits: false,
      attacks: false,
      actions: false,
      cadence: true,
    }
    const eased = shortBuilds(400)
    await search({ findBuilds: eased.find, written, only }).outcome
    expect(eased.asked.slice(0, 2)).toEqual([
      written,
      written.replace('Furina E Q', 'Furina E Q?'),
    ])
    const kept = shortBuilds(400)
    const { outcome } = search({
      findBuilds: kept.find,
      written,
      only: { ...only, cadence: false },
    })
    await expect(outcome).rejects.toBeInstanceOf(NoFirstBuilds)
    expect(kept.asked).toEqual([written])
  })

  it('a rotation no builds meet the requirements of is not listed', async () => {
    const { findBuilds, sourceOf, asked } = madeUpBuilds(
      (text) => wordsOf(text, 'Neuvillette').length < 8
    )
    const { outcome } = search({
      findBuilds,
      source: sourceOf(written),
      written,
    })
    const { found } = await outcome
    const failed = asked.filter(
      (text) => wordsOf(text, 'Neuvillette').length >= 8
    )
    expect(failed.length).toBeGreaterThan(0)
    for (const text of failed)
      expect(found.map((r) => r.text)).not.toContain(text)
  })

  it('one with builds of its own has the length and Energy needs it has with them', async () => {
    const plays = { time: 23.4, er: { Neuvillette: 131 } }
    const { findBuilds } = madeUpBuilds(undefined, plays)
    const { found } = await search({ findBuilds }).outcome
    const checked = found.filter((r) => r.checked)
    const estimates = found.filter((r) => !r.checked)
    expect(checked.length).toBeGreaterThan(0)
    expect(estimates.length).toBeGreaterThan(0)
    for (const { play } of checked) expect(play).toMatchObject(plays)
    for (const { play } of estimates)
      expect(play).toMatchObject({ time: 20, er: {} })
  })

  it('one that plays out as the one it plays from is no other: not listed, no builds of its own', async () => {
    player.score = () => ({ ...score(written), dps: 1000 })
    const { asked, findBuilds } = madeUpBuilds()
    const { found } = await search({ findBuilds }).outcome
    expect(new Set(player.played).size).toBeGreaterThan(20)
    expect(asked).toHaveLength(1)
    expect(found.map((r) => r.text)).toEqual(asked)
  })

  it('stopped while it finds its first builds: nothing found, and no error', async () => {
    let stopped = false
    const { outcome } = search({
      findBuilds: async (_, isCancelled) => {
        stopped = true
        return isCancelled() ? undefined : undefined
      },
      isCancelled: () => stopped,
    })
    expect(await outcome).toEqual({
      found: [],
      played: 0,
      ended: 'cancelled',
    })
  })

  it('estimates come down as far as those that got builds of their own did', async () => {
    const { sourceOf } = madeUpBuilds()
    // (its first builds suit their rotation better than any after them do theirs)
    const builds =
      (gain: number): FindBuilds =>
      async (text) => ({
        dps: score(text).dps * gain,
        next: { ...sourceOf(text), confirm: builds(0.9) },
      })
    const { found } = await search({ findBuilds: builds(1.1) }).outcome
    // (the first one, which none of the others beats now, stays on top)
    const [first, ...others] = found
    expect(first.checked).toBe(true)
    expect(first.dps / score(first.text).dps).toBeCloseTo(1.1, 6)
    expect(others.some((r) => r.checked)).toBe(true)
    expect(others.some((r) => !r.checked)).toBe(true)
    for (const { text, dps } of others)
      expect(dps / score(text).dps).toBeCloseTo(0.9, 6)
  })

  it('past its time, it waits for the best one’s builds only', async () => {
    onRealTime()
    const { findBuilds, sourceOf } = madeUpBuilds()
    let asked = 0
    const slow: FindBuilds = async (...args) => {
      asked++
      await new Promise((resolve) => setTimeout(resolve, 700))
      return findBuilds(...args)
    }
    const { outcome } = search({
      findBuilds: slow,
      source: { ...sourceOf(written), confirm: slow },
      written,
    })
    const { found, ended } = await outcome
    expect(asked).toBe(1)
    expect(found[0].checked).toBe(true)
    expect(found.slice(1).every((r) => !r.checked)).toBe(true)
    expect(ended).toBe('time')
  })

  it('stopped while it waits for builds: they are stopped too, the rotations stay as estimates', async () => {
    onRealTime()
    const { sourceOf } = madeUpBuilds()
    let aborted = false
    let stopped = false
    const never: FindBuilds = (_, __, onAbort) =>
      new Promise((resolve) => {
        onAbort?.(() => {
          aborted = true
          resolve(undefined)
        })
        stopped = true
      })
    const { outcome } = search({
      findBuilds: never,
      source: { ...sourceOf(written), confirm: never },
      written,
      isCancelled: () => stopped,
    })
    const { found, ended } = await outcome
    expect(aborted).toBe(true)
    expect(ended).toBe('cancelled')
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((r) => !r.checked)).toBe(true)
  })
})

describe('how a search spends its time', () => {
  const builds = (seconds: number, buildSeconds: number) =>
    searchParts(seconds, buildSeconds).map((part) => part.builds)
  it('one part when builds take long; more, each with builds after it, when they don’t', () => {
    expect(builds(30, 60)).toEqual([1])
    expect(builds(30, 7)).toEqual([1])
    expect(builds(30, 3)).toEqual([1, 2])
    expect(builds(120, 5)).toEqual([2, 3])
    expect(builds(300, 5)).toEqual([2, 2, 3])
  })
  it('all of the time is some part’s', () => {
    for (const seconds of [30, 120, 300, 900])
      for (const buildSeconds of [0, 1, 5, 20, 100])
        expect(
          searchParts(seconds, buildSeconds).reduce((n, p) => n + p.share, 0)
        ).toBeCloseTo(1)
  })
})

describe('the rotations a search lists', () => {
  const found = (
    text: string,
    dps: number,
    checked = false
  ): FoundRotation => ({
    text,
    dps,
    checked,
    play: { text, dps, estimate: dps, time: 20, er: {}, warnings: [] },
    funded: {},
  })
  const rows = [found('a', 120, true), found('b', 105), found('c', 100)]
  const texts = (yours?: FoundRotation, most = 10) =>
    listedRotations({ found: rows, yours }, most).map((r) => r.text)
  it('all of them with nothing written, those that beat it with one of yours', () => {
    expect(texts()).toEqual(['a', 'b', 'c'])
    expect(texts(undefined, 2)).toEqual(['a', 'b'])
    expect(texts(found('yours', 100, true))).toEqual(['a', 'b'])
    expect(texts(found('yours', 130, true))).toEqual([])
  })
})
