import type {
  BurstPaces,
  FightStart,
  OpenerPlay,
  RotationEditKinds,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  climbThread,
  keepsPaces,
  loopKey,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { TeamOptSettingsError } from '@genshin-optimizer/engine/optimizers/team'
import { parseRotation, rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RotationSearchRun } from './rotationSearchRun'
import { NoFirstBuilds, runRotationSearch } from './rotationSearchRun'
import type {
  BuildsWay,
  FindBuilds,
  FoundBuilds,
  RotationPlayed,
  RotationSearchSource,
} from './rotationSearchSource'
import type {
  FoundRotation,
  SearchStage,
  SearchView,
  TriedNow,
} from './rotationSearchView'
import {
  belowYours,
  listedRotations,
  MOST_LISTED,
  yoursToBeat,
} from './rotationSearchView'
import type { RunFailure } from './runFailure'
import { unknownFailure } from './runFailure'

const names = (['Furina', 'KaedeharaKazuha', 'Neuvillette'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const written =
  'Furina E Q -> KaedeharaKazuha E P -> Neuvillette Q E CA CA -> Furina'
const steady: FightStart = { counted: false, zeroEnergy: false }
const none: OpenerPlay = { text: '' }

const wordsOf = (text: string, key?: CharacterKey) =>
  rotationWords(text, names).flatMap((s) =>
    !key || s.characterKey === key ? s.words : []
  )
const loopsOf = (all: readonly { text: string }[]) =>
  new Set(all.map(({ text }) => loopKey(rotationWords(text, names)))).size
const texts = (rows: readonly { text: string }[]) => rows.map((r) => r.text)
const isFalling = (values: readonly number[]) =>
  values.every((v, i) => !i || v <= values[i - 1])

/** How often everyone plays in a rotation: twice in a loop played twice */
const roundsOf = (text: string) => {
  const steps = rotationWords(text, names).filter((s) => s.words.length)
  const visits = names.map(
    ({ characterKey }) =>
      steps.filter((s) => s.characterKey === characterKey).length
  )
  return Math.max(1, Math.min(...visits))
}

/**
 * What a rotation deals: 10 more for each word of Neuvillette's up to 12, 1 less for others. A loop
 * played twice deals what it does once
 */
const dealt = (text: string, rounds = roundsOf(text)) => {
  const own = wordsOf(text, 'Neuvillette').length
  const others = wordsOf(text).length - own
  return 1000 + 10 * Math.min(12, own / rounds) - others / rounds
}
const scoreOf = (
  dps: number,
  more: Partial<RotationScore> = {}
): RotationScore => ({ dps, time: 20, er: {}, warnings: [], ...more })

interface Play {
  text: string
  opener?: OpenerPlay
  swapOffset?: number
  /** Nothing below this DPS matters */
  least?: number
  /** Only its first ones */
  rotations?: number
}
type ScoreOf = (play: Play) => RotationScore | undefined
const plain: ScoreOf = ({ text }) => scoreOf(dealt(text))

/** How long a play takes, and builds (ms) */
const PLAY_MS = 250
const BUILD_MS = 2_000
/** The threads a search plays on */
const THREADS = 4
/** Asked this often at one moment whether to stop, it goes round in circles */
const ROUNDS = 10_000

/** Players of a made-up score, one play at a time on each of the threads */
function playersOf(score: ScoreOf, playMs: number) {
  let threads = THREADS
  let most = threads
  let playing = 0
  const waiting: { player: number; begin: () => void; end: () => void }[] = []
  const log = {
    /** `asked`: when it was asked for; `at`: when it began, with `most` threads to play on */
    plays: [] as (Play & {
      asked: number
      at: number
      most: number
      player: number
    })[],
    players: [] as {
      /** The rotation its builds were found for */
      for: string
      automaticOpeners?: boolean
      released: boolean
    }[],
    /** Plays asked of a player after its release */
    late: 0,
    limits: [] as { threads?: number; letGo?: boolean; at: number }[],
    /** The threads left each time the memory ran out */
    spared: [] as number[],
  }
  const go = () => {
    while (playing < most && waiting.length) {
      playing++
      waiting.shift()!.begin()
    }
  }
  const pool: RotationSearchRun['pool'] = {
    limit: (count, letGo) => {
      log.limits.push({ threads: count, letGo, at: Date.now() })
      most = Math.min(threads, count ?? threads)
      go()
    },
    spare: () => {
      if (threads === 1) return false
      threads /= 2
      most = Math.min(most, threads)
      log.spared.push(threads)
      return true
    },
    player: ({ automaticOpeners, overrides }) => {
      const id = log.players.length
      const own = {
        for: (overrides as unknown as { text: string }).text,
        automaticOpeners,
        released: false,
      }
      log.players.push(own)
      return {
        threads: () => most,
        play: ({ text, opener, swapOffset, least, rotations }) => {
          if (own.released) log.late++
          return new Promise((resolve) => {
            const play = { text, opener, swapOffset, least, rotations }
            const asked = Date.now()
            waiting.push({
              player: id,
              end: () => resolve(undefined),
              begin: () => {
                const at = Date.now()
                log.plays.push({ ...play, asked, at, most, player: id })
                setTimeout(() => {
                  playing--
                  resolve(score(play))
                  go()
                }, playMs)
              },
            })
            go()
          })
        },
        score: async () => [],
        release: () => {
          own.released = true
          for (const run of waiting.filter((r) => r.player === id)) {
            waiting.splice(waiting.indexOf(run), 1)
            run.end()
          }
        },
      }
    },
  }
  return { pool, log }
}
type Log = ReturnType<typeof playersOf>['log']

interface Asked {
  text: string
  opener?: OpenerPlay
  isAlone?: boolean
  from?: RotationSearchSource
  way?: BuildsWay
  began: number
  ended?: number
  /** It was let go before it was done */
  aborted?: true
}

/**
 * A tab's builds for any rotation, found in `takes` each: they add a tenth to what it deals, or
 * come to what `find` says. `quick`: how long quick ones take, which come to 1% less
 */
function buildsOf(
  score: ScoreOf = plain,
  {
    find = (found) => found,
    takes = BUILD_MS,
    quick,
    source,
  }: {
    find?: (
      found: FoundBuilds,
      rotation: RotationPlayed & { way?: BuildsWay }
    ) => Awaited<ReturnType<FindBuilds>>
    takes?: number
    quick?: number | ((rotation: RotationPlayed) => number)
    source?: Partial<RotationSearchSource>
  } = {}
) {
  const asked: Asked[] = []
  const sourceOf = (
    text: string,
    opener?: OpenerPlay,
    way?: BuildsWay
  ): RotationSearchSource => {
    const { dps, time } = score({ text, opener: opener ?? none })!
    const own = dps * 1.1 * (way === 'quick' ? 0.99 : 1)
    return {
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
        overrides: { text },
      } as unknown as RotationSearchSource['setup'],
      funded: { Neuvillette: 120 },
      dps: own,
      shown: { dps: own, time },
      manualEr: true,
      prices: async () => ({}),
      ...(quick && { quickRun: {} }),
      ...source,
    }
  }
  const findBuilds: FindBuilds = async (
    { text, opener },
    { isCancelled, isAlone, from, way, onAbort }
  ) => {
    const began = Date.now()
    const own: Asked = { text, opener, isAlone, from, way, began }
    asked.push(own)
    await new Promise<void>((resolve) => {
      const quickly =
        typeof quick === 'function' ? quick({ text, opener }) : quick
      const timer = setTimeout(resolve, way === 'quick' ? quickly : takes)
      onAbort?.(() => {
        own.aborted = true
        clearTimeout(timer)
        resolve()
      })
    })
    onAbort?.(undefined)
    own.ended = Date.now()
    if (isCancelled()) return undefined
    const found: FoundBuilds = {
      next: sourceOf(text, opener, way),
      run: {
        tab: 'team',
        seconds: takes / 1000,
        teamOpt: initTeamOpt(),
        result: { of: text } as unknown as TeamOptResult,
      },
    }
    return find(found, { text, opener, way })
  }
  return { asked, findBuilds, sourceOf }
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'Date',
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
    ],
    now: 1_000_000,
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Lets time pass, whenever nothing else is left to do, until a search is over */
async function played<T>(search: Promise<T>): Promise<T> {
  let isOver = false
  const over = () => {
    isOver = true
  }
  search.then(over, over)
  while (!isOver) {
    await new Promise((resolve) => setImmediate(resolve))
    if (!isOver) vi.advanceTimersToNextTimer()
  }
  return search
}

/** A search with a made-up score and builds, for 30 seconds of made-up time */
async function search({
  score = plain,
  playMs = PLAY_MS,
  builds = buildsOf(score),
  from,
  stop,
  cancel,
  ...options
}: Partial<Omit<RotationSearchRun, 'pool' | 'source' | 'written'>> & {
  score?: ScoreOf
  playMs?: number
  builds?: ReturnType<typeof buildsOf>
  /** The rotation written, and whether the tab has builds for it */
  from?: { text: string; opener?: OpenerPlay; built?: boolean }
  /** Told to stop, or cancelled, from when this is so */
  stop?: (log: Log) => boolean
  cancel?: (log: Log) => boolean
} = {}) {
  const { pool, log } = playersOf(score, playMs)
  const stages: SearchStage['phase'][] = []
  const views: (SearchView & { at: number })[] = []
  const tried: { recent: TriedNow[]; view: SearchView }[] = []
  const told: { started?: number; stopped?: number; cancelled?: number } = {}
  let rounds = { at: 0, asks: 0 }
  const isTold = (
    key: 'stopped' | 'cancelled',
    now?: (log: Log) => boolean
  ) => {
    const at = Date.now()
    rounds = { at, asks: rounds.at === at ? rounds.asks + 1 : 1 }
    if (rounds.asks > ROUNDS) throw new Error('It goes round in circles.')
    if (told[key] === undefined && now?.(log)) told[key] = at
    return told[key] !== undefined
  }
  const { text, opener = none, built } = from ?? {}
  const over = await played(
    runRotationSearch({
      pool,
      thread: climbThread(),
      names,
      main: 'Neuvillette',
      written: text === undefined ? undefined : { text, opener },
      source: text && built ? builds.sourceOf(text, opener) : undefined,
      start: steady,
      fightSeconds: 90,
      findBuilds: builds.findBuilds,
      beside: { threads: 2 },
      seconds: 30,
      pause: async () => undefined,
      isStopped: () => isTold('stopped', stop),
      isCancelled: () => isTold('cancelled', cancel),
      onStage: ({ phase }) => stages.push(phase),
      onStarted: () => {
        expect(told.started).toBeUndefined()
        told.started = Date.now()
      },
      onView: (view) => views.push({ ...view, at: Date.now() }),
      onTried: (recent) => tried.push({ recent, view: views.at(-1)! }),
      ...options,
    }).then(
      (found) => ({ found, error: undefined }),
      (error: unknown) => ({ found: undefined, error })
    )
  )
  // (whatever became of it: no player is left or used after its release, no thread kept back)
  expect(log.players.filter((p) => !p.released)).toEqual([])
  expect(log.late).toBe(0)
  expect(log.limits.at(-1)?.threads).toBeUndefined()
  expect(rounds.asks).toBeLessThan(ROUNDS)
  return {
    error: over.error,
    outcome: over.found!,
    asked: builds.asked,
    log,
    stages,
    views,
    tried,
    ...told,
    ended: Date.now(),
  }
}

const nothing = { found: [], played: 0, ended: 'cancelled' }

describe('a rotation search', () => {
  it('needs nothing but the main DPS: builds for a likely rotation, then better ones', async () => {
    const { outcome, asked, stages, started, views } = await search()
    const { found, yours, played } = outcome
    expect(stages.slice(0, 3)).toEqual(['firstBuilds', 'starting', 'search'])
    expect(started).toBe(asked[0].ended)
    expect(yours).toBeUndefined()
    expect(played).toBeGreaterThan(100)
    // (the first builds are for a rotation of the team's kits, with nothing else going on)
    expect(wordsOf(asked[0].text, 'Neuvillette').length).toBeGreaterThan(0)
    expect(asked[0]).toMatchObject({ isAlone: true, from: undefined })
    expect(asked.length).toBeGreaterThan(2)
    for (const { isAlone, from } of asked.slice(1))
      expect([isAlone, !!from]).toEqual([false, true])
    expect(found[0].dps).toBeGreaterThan(dealt(asked[0].text) * 1.1)
    expect(isFalling(found.map((r) => r.dps))).toBe(true)
    // (what is listed, on its way too, has builds of its own: never an estimate)
    for (const { text, dps, run } of [
      ...found,
      ...views.flatMap((v) => v.found),
    ]) {
      expect(dps).toBeCloseTo(dealt(text) * 1.1, 6)
      expect(run!.result).toEqual({ of: text })
    }
    // (none is another one written from another visit, or with its repeats written out)
    expect(loopsOf(found)).toBe(found.length)
    expect(loopsOf(asked)).toBe(asked.length)
  })

  it('goes on from the builds shown and the rotation written, which stays apart as yours', async () => {
    const { outcome, asked, stages, log } = await search({
      from: { text: written, built: true },
    })
    const { found, yours } = outcome
    expect(stages[0]).toBe('starting')
    expect(texts(asked)).not.toContain(written)
    expect(log.players[0].for).toBe(written)
    expect(yours).toMatchObject({ text: written, run: undefined })
    expect(yours!.dps).toBeCloseTo(dealt(written) * 1.1, 6)
    expect(texts(found)).not.toContain(written)
    // (what builds of its own didn't make better is kept, not listed)
    const listed = listedRotations(found, yours, 30)
    expect(listed.length).toBeGreaterThan(0)
    expect(listed).toEqual(found.filter((r) => r.dps > yours!.dps))
  })

  it('without a run yet, its first builds are for the rotation written', async () => {
    const { outcome, asked } = await search({ from: { text: written } })
    expect(asked[0]).toMatchObject({ text: written, isAlone: true })
    expect(outcome.yours).toMatchObject({
      text: written,
      run: { result: { of: written } },
    })
  })

  it('another main DPS: the rotation written is no start', async () => {
    const { outcome, asked, stages } = await search({
      from: { text: written, built: true },
      main: 'KaedeharaKazuha',
    })
    expect(stages[0]).toBe('firstBuilds')
    expect(texts(asked)).not.toContain(written)
    expect(outcome.yours).toBeUndefined()
    expect(outcome.found.length).toBeGreaterThan(0)
  })

  it('goes on with better builds, on a player with those, from what it found out', async () => {
    const thread = climbThread()
    const climbs = vi.spyOn(thread, 'start')
    const { outcome, log } = await search({
      from: { text: written, built: true },
      thread,
    })
    const goesOn = climbs.mock.calls.flatMap(([job]) =>
      'rotations' in job ? [!!job.goesOn] : []
    )
    expect(goesOn.length).toBeGreaterThan(1)
    expect(goesOn).toEqual(goesOn.map((_, i) => i > 0))
    const [first, next] = log.players
    expect(first.for).toBe(written)
    expect(texts(outcome.found)).toContain(next.for)
    expect(dealt(next.for)).toBeGreaterThan(dealt(written))
    const later = log.plays.filter((p) => p.player > 0)
    expect(new Set(texts(later)).size).toBeGreaterThan(20)
  })

  it('goes on from builds however little better where nothing else is to get any', async () => {
    const isBetter = (text: string) =>
      wordsOf(text, 'Furina').length === wordsOf(written, 'Furina').length + 1
    const score: ScoreOf = ({ text }) =>
      scoreOf(text === written ? 1000 : isBetter(text) ? 1003 : 900)
    const { outcome, log } = await search({
      score,
      playMs: 1_000,
      from: { text: written, built: true },
      only: nothingBut({ attacks: true }),
    })
    // (it had more to try with the builds before)
    expect(outcome.ended).toBe('time')
    expect(log.players).toHaveLength(2)
    expect(isBetter(log.players[1].for)).toBe(true)
  })

  it('one with builds of its own has the length and Energy needs it has with them', async () => {
    const builds = buildsOf(plain, {
      find: (found) => ({
        ...found,
        er: { Neuvillette: 131 },
        next: { ...found.next, shown: { ...found.next.shown, time: 23.4 } },
      }),
    })
    const { found } = (await search({ builds })).outcome
    expect(found.length).toBeGreaterThan(1)
    for (const { time, play } of found)
      expect([time, play.time, play.er.Neuvillette]).toEqual([23.4, 23.4, 131])
  })

  it('a rotation no builds meet the requirements of is not listed, and not asked for again', async () => {
    const isLong = ({ text }: { text: string }) =>
      wordsOf(text, 'Neuvillette').length >= 8
    const builds = buildsOf(plain, {
      find: (found, rotation) => (isLong(rotation) ? undefined : found),
    })
    const { outcome, asked } = await search({
      builds,
      from: { text: written, built: true },
    })
    expect(asked.filter(isLong).length).toBeGreaterThan(0)
    expect(loopsOf(asked)).toBe(asked.length)
    expect(outcome.found.filter(isLong)).toEqual([])
  })

  it('one that plays out as the one it plays from is no other', async () => {
    const { outcome, asked, log } = await search({ score: () => scoreOf(1000) })
    expect(new Set(texts(log.plays)).size).toBeGreaterThan(20)
    expect(asked).toHaveLength(1)
    expect(texts(outcome.found)).toEqual(texts(asked))
  })

  it('it is what one deals at every swap time that counts, not at the tab’s own', async () => {
    const isLucky = (text: string) => wordsOf(text, 'Furina').includes('Q')
    /**
     * A tenth more at the tab's swap time for some, and `other` as much at the others (none
     * without the main DPS's Burst comes near)
     */
    const luck =
      (other: number): ScoreOf =>
      ({ text, swapOffset }) =>
        scoreOf(
          dealt(text) *
            (isLucky(text) ? 1 + 0.1 * (swapOffset ? other : 1) : 1) *
            (wordsOf(text, 'Neuvillette').includes('Q') ? 1 : 0.5)
        )
    const from = {
      text: written.replace('Furina E Q', 'Furina E'),
      built: true,
    }
    const only = {
      order: false,
      visits: false,
      attacks: false,
      actions: false,
      cadence: true,
    }
    const seconds = 12
    const byAFrame = await search({ score: luck(-1), from, only, seconds })
    expect(texts(byAFrame.log.plays).some(isLucky)).toBe(true)
    expect(texts(byAFrame.asked).some(isLucky)).toBe(false)
    const onAverage = await search({ score: luck(0.1), from, only, seconds })
    expect(texts(onAverage.asked).some(isLucky)).toBe(true)
  })
})

const everything: RotationEditKinds = {
  order: true,
  visits: true,
  attacks: true,
  actions: true,
  cadence: true,
}
const nothingBut = (kinds: Partial<RotationEditKinds>): RotationEditKinds => ({
  order: false,
  visits: false,
  attacks: false,
  actions: false,
  cadence: false,
  ...kinds,
})

describe('where only so much of the main DPS’s turn is in time', () => {
  const IN_TIME = 6
  /** Every action: whose it is, and its place in that visit */
  const actionsOf = (text: string) =>
    parseRotation(text, names).steps.flatMap((s) =>
      s.actions.map((_, at) => ({
        isOwn: s.characterKey === 'Neuvillette',
        at,
      }))
    )
  const turnOf = (text: string) =>
    1 + Math.max(...actionsOf(text).map(({ isOwn, at }) => (isOwn ? at : -1)))
  /** The rest of it is left out: it deals nothing more */
  const score: ScoreOf = ({ text }) => {
    const all = actionsOf(text)
    const own = all.filter(({ isOwn }) => isOwn).length
    const leftOut = all.flatMap(({ isOwn, at }, i) =>
      isOwn && at >= IN_TIME ? [i] : []
    )
    const order = rotationWords(text, names).map((s) => s.characterKey)
    const isLed = order[order.indexOf('Neuvillette') - 1] === 'KaedeharaKazuha'
    const inTime = Math.min(own - leftOut.length, IN_TIME)
    return scoreOf(
      (1000 + 10 * inTime - (all.length - own)) * (isLed ? 1.05 : 1),
      leftOut.length ? { leftOut } : {}
    )
  }
  const from = {
    text: 'KaedeharaKazuha E P -> Furina E Q -> Neuvillette Q E 8[CA] -> KaedeharaKazuha',
    built: true,
  }

  it('what it lists has no more of it, and yours stays as it is', async () => {
    const { outcome, asked, log } = await search({
      score,
      from,
      builds: buildsOf(score, { takes: 500 }),
      seconds: 60,
    })
    expect(log.plays.some((p) => turnOf(p.text) > IN_TIME)).toBe(true)
    expect(outcome.found.length).toBeGreaterThan(1)
    for (const { text, play } of outcome.found) {
      expect(turnOf(text)).toBeLessThanOrEqual(IN_TIME)
      expect(play.leftOut).toBeUndefined()
    }
    // (nor are builds looked for again where it is found so later)
    expect(loopsOf(asked)).toBe(asked.length)
    expect(outcome.yours!.text).toBe(from.text)
  })

  it('changes to yours only leave it in', async () => {
    const only = nothingBut({ order: true })
    const { outcome } = await search({ score, from, only })
    expect(outcome.found.length).toBeGreaterThan(0)
    for (const { text } of outcome.found)
      expect(wordsOf(text, 'Neuvillette')).toEqual(['Q', 'E', '8[CA]'])
  })
})

describe('only changes to the rotation written', () => {
  it('nothing else is played or listed', async () => {
    /** Kazuha right before Neuvillette adds 5 %, Furina first 2 % */
    const score: ScoreOf = ({ text }) => {
      const order = rotationWords(text, names).map((s) => s.characterKey)
      const last = order.lastIndexOf('Neuvillette')
      return scoreOf(
        1000 *
          (order[last - 1] === 'KaedeharaKazuha' ? 1.05 : 1) *
          (order[0] === 'Furina' ? 1.02 : 1)
      )
    }
    const from = {
      text: 'KaedeharaKazuha E P -> Furina E Q -> Neuvillette Q E CA CA -> KaedeharaKazuha',
      built: true,
    }
    const { outcome, log, asked } = await search({
      score,
      from,
      only: nothingBut({ order: true }),
    })
    expect(outcome.found.length).toBeGreaterThan(0)
    expect(outcome.ended).toBe('converged')
    for (const text of texts([...log.plays, ...asked, ...outcome.found]))
      for (const { characterKey } of names)
        expect(wordsOf(text, characterKey)).toEqual(
          wordsOf(from.text, characterKey)
        )
  })

  it('its own first rotation is kept', async () => {
    const opener: OpenerPlay = { text: 'KaedeharaKazuha E' }
    // (another one would add a tenth)
    const score: ScoreOf = ({ text, opener }) =>
      scoreOf(dealt(text) * (opener?.text.includes('Furina') ? 1.1 : 1))
    for (const start of [steady, { counted: true, zeroEnergy: true }]) {
      const { outcome, asked, log } = await search({
        score,
        start,
        from: { text: written, opener, built: true },
        only: everything,
        seconds: 15,
      })
      expect(asked.length).toBeGreaterThan(0)
      for (const own of [...asked, ...outcome.found, outcome.yours!])
        expect(own.opener).toEqual(opener)
      // (told none, a player has the tab's own)
      for (const { opener: played } of log.plays)
        expect(played ?? opener).toEqual(opener)
      expect(log.players.some((p) => p.automaticOpeners)).toBe(false)
    }
  })
})

describe('the Energy Recharge a rotation needs', () => {
  const burstOf = (text: string) =>
    wordsOf(text, 'Furina').find((word) => /^Q/.test(word))
  /**
   * Builds with 200% for Furina, whose Burst adds more used every time than when ready and needs
   * `most` %, or half of it; a search takes 250% to be in reach. The KQM tab's come as near as they
   * can.
   */
  const shortBuilds = (most: number, tab: 'kqm' | 'team' = 'team') => {
    const needOf = (text: string) => {
      const burst = burstOf(text)
      return burst ? (burst === 'Q' ? most : most / 2) : 100
    }
    const score: ScoreOf = ({ text }) => {
      const burst = burstOf(text)
      return scoreOf(dealt(text) + (burst ? (burst === 'Q' ? 60 : 30) : 0), {
        er: { Furina: needOf(text) },
      })
    }
    const builds = buildsOf(score, {
      find: (found, { text }) => {
        const needs = needOf(text)
        return needs <= 200
          ? found
          : {
              short: { Furina: { needs, reached: 200 } },
              failure: { type: 'requirements', shortfalls: {} },
              ...(tab === 'kqm' && { nearest: found }),
            }
      },
      source: {
        funded: { Furina: 200 },
        prices: async () => ({
          Furina: { roll: 0, er: 5, floor: 100, cap: 250 },
        }),
      },
    })
    return { score, builds, needOf }
  }

  it('starts with fewer Bursts where no builds have it for all of them', async () => {
    const half = await search({ ...shortBuilds(400), seconds: 15 })
    expect(texts(half.asked).slice(0, 2).map(burstOf)).toEqual(['Q', 'Q?'])
    expect(half.outcome.found.length).toBeGreaterThan(1)
    const never = await search({ ...shortBuilds(1000), seconds: 10 })
    expect(texts(never.asked).slice(0, 3).map(burstOf)).toEqual([
      'Q',
      'Q?',
      undefined,
    ])
    expect(never.outcome.found.length).toBeGreaterThan(0)
  })

  it('nothing any builds are found for: it says so, having tried yours and three others', async () => {
    const builds = buildsOf(plain, { find: () => undefined })
    const { error, asked, started, log } = await search({
      builds,
      from: { text: written },
    })
    expect(error).toBeInstanceOf(NoFirstBuilds)
    expect(asked[0].text).toBe(written)
    expect(loopsOf(asked)).toBe(4)
    expect(started).toBeUndefined()
    expect(log.plays).toEqual([])
  })

  const noStart = async (find: () => Awaited<ReturnType<FindBuilds>>) => {
    const { error, asked } = await search({
      builds: buildsOf(plain, { find }),
      from: { text: written },
    })
    if (!(error instanceof NoFirstBuilds)) expect.fail('it found builds')
    return { failure: error.failure, tried: loopsOf(asked) }
  }

  it('says what stopped its first builds, and looks no further where no rotation changes it', async () => {
    const slots: RunFailure = {
      type: 'slots',
      slots: { Furina: [{ slotKey: 'goblet', levelLow: 20, levelHigh: 20 }] },
    }
    expect(await noStart(() => ({ failure: slots }))).toEqual({
      failure: slots,
      tried: 1,
    })
    const sets: RunFailure = { type: 'sets', characterKeys: ['Furina'] }
    expect(await noStart(() => ({ failure: sets }))).toEqual({
      failure: sets,
      tried: 4,
    })
  })

  it('a run that fails for another reason says that one, not that no builds are found', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const crashed = await noStart(() => {
      throw new Error('Out of memory')
    })
    expect(crashed.failure).toEqual({
      type: 'broken',
      why: 'memory',
      detail: 'Out of memory',
    })
    expect(log).toHaveBeenCalled()
    log.mockClear()
    const locked = await noStart(() => {
      throw new TeamOptSettingsError('Select a weapon for Furina.')
    })
    expect(locked.failure).toEqual({
      type: 'settings',
      message: 'Select a weapon for Furina.',
    })
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('none is listed that needs more than any builds have', async () => {
    for (const tab of ['team', 'kqm'] as const) {
      const { needOf, ...short } = shortBuilds(400, tab)
      const { outcome } = await search({ ...short, seconds: 15 })
      expect(outcome.found.length).toBeGreaterThan(1)
      for (const { text } of outcome.found)
        expect(needOf(text)).toBeLessThanOrEqual(200)
    }
  })

  it('goes on to the next best where no builds have it for the best, and asks for none like it', async () => {
    const { needOf: _, ...short } = shortBuilds(230)
    const { asked, outcome } = await search({
      ...short,
      from: { text: written.replace('Furina E Q', 'Furina E'), built: true },
    })
    expect(texts(asked).filter((text) => burstOf(text) === 'Q')).toHaveLength(1)
    expect(burstOf(outcome.found[0].text)).toBe('Q?')
    for (const { text } of outcome.found) expect(burstOf(text)).not.toBe('Q')
  })

  describe('a rotation written that its builds can’t charge', () => {
    const short = { Furina: { needs: 400, reached: 200 } }
    const needsOf = (rows: readonly { text: string }[]) => {
      const { needOf } = shortBuilds(400)
      return rows.map(({ text }) => needOf(text))
    }

    it.each([
      false,
      true,
    ])('is shown, but is no reason for others like it (with builds before: %s)', async (built) => {
      const { needOf: _, ...tab } = shortBuilds(400, 'kqm')
      const { asked, outcome } = await search({
        ...tab,
        builds: built
          ? {
              ...tab.builds,
              sourceOf: (...args) => ({
                ...tab.builds.sourceOf(...args),
                short,
              }),
            }
          : tab.builds,
        from: { text: written, built },
        seconds: 15,
      })
      const { yours, found } = outcome
      expect(yours).toMatchObject({ text: written })
      expect(texts(asked).filter((text) => text === written)).toHaveLength(
        built ? 0 : 1
      )
      expect(found.length).toBeGreaterThan(1)
      expect(texts(found)).not.toContain(written)
      expect(Math.max(...needsOf(found))).toBeLessThanOrEqual(200)
      if (!built) return
      expect(yours!.short).toEqual(short)
      // (…nor to beat: it deals more, with Bursts nobody has the Energy for)
      expect(yoursToBeat(yours, false)).toBeUndefined()
      expect(listedRotations(found, undefined, 30)).toEqual(found)
      // (none is tried for nothing)
      expect(needsOf(asked).filter((needs) => needs > 200)).toEqual([])
    })

    it('goes on with the builds of the first that can be played', async () => {
      const tab = shortBuilds(400)
      const { log } = await search({
        score: tab.score,
        builds: {
          ...tab.builds,
          sourceOf: (...args) => ({ ...tab.builds.sourceOf(...args), short }),
        },
        from: { text: written, built: true },
      })
      const later = log.players.map((p) => p.for).filter((t) => t !== written)
      expect(later.length).toBeGreaterThan(0)
    })

    it('is what others are measured by where only it is changed', async () => {
      const { needOf: _, ...tab } = shortBuilds(400, 'kqm')
      const { outcome } = await search({
        ...tab,
        from: { text: written },
        only: nothingBut({ attacks: true, order: true }),
        seconds: 15,
      })
      const { yours, found } = outcome
      expect(yours!.text).toBe(written)
      expect(needsOf(found)).toContain(400)
      expect(yoursToBeat({ ...yours!, short }, true)).toBeDefined()
    })

    it.each([
      [180, true],
      [400, false],
    ])('with Energy Recharge typed in: %s%% for builds with 140%', async (most, counts) => {
      const { score, needOf } = shortBuilds(most)
      const builds = buildsOf(score, { source: { funded: { Furina: 140 } } })
      const { outcome } = await search({
        score,
        builds,
        from: { text: written, built: true },
      })
      const { yours, found } = outcome
      expect(yours!.short).toEqual(
        counts ? undefined : { Furina: { needs: most, reached: 140 } }
      )
      expect(found.length).toBeGreaterThan(0)
      const needs = found.map(({ text }) => needOf(text))
      expect(Math.max(...needs)).toBeLessThanOrEqual(counts ? most : 140)
    })
  })

  it('changes to yours only: with fewer Bursts, unless their number stays', async () => {
    const { needOf: _, ...short } = shortBuilds(400)
    const easier = written.replace('Furina E Q', 'Furina E Q?')
    const eased = await search({
      ...short,
      from: { text: written },
      only: nothingBut({ attacks: true, cadence: true }),
      seconds: 15,
    })
    expect(texts(eased.asked).slice(0, 2)).toEqual([written, easier])
    expect(eased.outcome.yours).toBeUndefined()
    expect(eased.outcome.found.length).toBeGreaterThan(1)
    // (…and changes of that one only)
    const orderOf = (text: string) =>
      rotationWords(text, names).map((s) => s.characterKey)
    for (const { text } of eased.outcome.found)
      expect(orderOf(text)).toEqual(orderOf(written))
    const kept = await search({
      ...short,
      builds: shortBuilds(400).builds,
      from: { text: written },
      only: nothingBut({ order: true }),
    })
    expect(kept.error).toBeInstanceOf(NoFirstBuilds)
    expect(texts(kept.asked)).toEqual([written])
  })
})

describe('the first rotation of what it lists', () => {
  const played = (rows: readonly { opener?: OpenerPlay }[]) =>
    rows.map((r) => r.opener?.text ?? '')

  it('a member with no Skill in the rotation has it set up before', async () => {
    const without =
      'Furina E Q -> KaedeharaKazuha P Q -> Neuvillette Q E CA CA -> Furina'
    /** Kazuha's Skill before the rotation adds 5 % */
    const score: ScoreOf = ({ text, opener }) =>
      scoreOf(
        dealt(text) *
          (wordsOf(opener?.text ?? '', 'KaedeharaKazuha').includes('E')
            ? 1.05
            : 1)
      )
    const { outcome, asked } = await search({
      score,
      from: { text: without, built: true },
      only: nothingBut({ attacks: true }),
    })
    // (yours too, though it stays as it is written)
    expect(asked[0]).toMatchObject({
      text: without,
      opener: { text: 'KaedeharaKazuha E', counted: false },
    })
    expect(outcome.yours!.dps).toBeCloseTo(dealt(without) * 1.1, 6)
    expect(outcome.found.length).toBeGreaterThan(1)
    // (alone, or with the plunge it leaps to)
    for (const setup of played(outcome.found))
      expect(setup).toMatch(/^KaedeharaKazuha E( P)?$/)
    const own = outcome.found.find((r) => r.text === without)!
    expect(own.dps).toBeCloseTo(dealt(without) * 1.1 * 1.05, 6)
  })

  it('with no Energy at the start there always is one, without the Bursts that can’t be ready', async () => {
    /** A Burst before the rotation costs 3 % */
    const score: ScoreOf = ({ text, opener }) =>
      scoreOf(
        dealt(text) *
          0.97 ** wordsOf(opener?.text ?? '').filter((w) => /^Q/.test(w)).length
      )
    for (const counted of [false, true]) {
      const { outcome } = await search({
        score,
        start: { counted, zeroEnergy: true },
        seconds: 20,
      })
      expect(outcome.found.length).toBeGreaterThan(1)
      for (const { opener } of outcome.found) {
        expect(opener!.counted).toBe(counted)
        expect(wordsOf(opener!.text).length).toBeGreaterThan(0)
        expect(wordsOf(opener!.text).some((w) => /^Q/.test(w))).toBe(false)
      }
    }
  })

  it('yours gets builds with one it begins better with, not with the one it has', async () => {
    /** What is played before a rotation: Neuvillette's Skill adds 5 %, Kazuha's costs 5 % */
    const score: ScoreOf = ({ text, opener }) => {
      const before = wordsOf(opener?.text ?? '')
      return scoreOf(
        dealt(text) *
          (!before.length
            ? 1
            : wordsOf(opener!.text, 'Neuvillette').length
              ? 1.05
              : 0.95)
      )
    }
    const begun = async (text: string) => {
      const { asked, outcome } = await search({
        score,
        from: { text: written, opener: { text }, built: true },
        seconds: 12,
      })
      for (const { text, opener, dps } of outcome.found)
        if (text === written)
          expect(dps).toBeCloseTo(score({ text, opener })!.dps * 1.1, 6)
      return played(asked.filter((a) => a.text === written))
    }
    expect(await begun('')).toEqual(['Neuvillette E'])
    expect(await begun('KaedeharaKazuha E')).toEqual(['Neuvillette E'])
    // (however it is spaced, and with the way back to its start)
    expect(await begun('Neuvillette  E ->  Neuvillette')).toEqual([])
  })

  it('…or without the one it has, where that costs it', async () => {
    /** Anything played before a rotation costs 5 %, any other rotation 20 % */
    const score: ScoreOf = ({ text, opener }) =>
      scoreOf((text === written ? 1000 : 800) * (opener?.text ? 0.95 : 1))
    const { asked, outcome } = await search({
      score,
      from: {
        text: written,
        opener: { text: 'KaedeharaKazuha E' },
        built: true,
      },
      seconds: 12,
    })
    expect(asked[0]).toMatchObject({ text: written, opener: undefined })
    const own = outcome.found.find((r) => r.text === written)!
    expect(own.opener).toBeUndefined()
    expect(own.dps).toBeGreaterThan(outcome.yours!.dps)
  })

  describe('at a steady pace', () => {
    const setUp = 'Neuvillette E'
    /** Neuvillette's Skill before a rotation adds a third to its first rotations, `pace` after */
    const withPace =
      (pace: number): ScoreOf =>
      ({ text, opener, rotations }) => {
        const isSetUp = opener?.text.includes(setUp)
        const begins = rotations ? (isSetUp ? 1 : 0.75) : isSetUp ? pace : 1
        return scoreOf(dealt(text) * begins)
      }
    /** Searches with builds that come to what `score` does, found in `takes` */
    const searched = async (
      score: ScoreOf,
      takes: number,
      options: Parameters<typeof search>[0] = {}
    ) => {
      const run = await search({
        score: withPace(1),
        builds: buildsOf(score, { takes }),
        seconds: 5,
        playMs: 20,
        ...options,
      })
      // (those too far behind have no builds of their own any more)
      const listed = run.outcome.found.filter((f) => f.run)
      expect(listed.length).toBeGreaterThan(2)
      return { ...run, listed }
    }

    it('those listed get what only their first time round is without', async () => {
      const { listed } = await searched(withPace(1), 50)
      for (const { text, opener, dps } of listed) {
        expect(opener?.text).toContain(setUp)
        expect(dps).toBeCloseTo(dealt(text) * 1.1, 6)
      }
    })

    it('one found from the middle of a visit too is listed once', async () => {
      const rest =
        'Furina E Q -> KaedeharaKazuha E P Q -> Neuvillette N3 CA N3 Q E'
      const both = [
        `${rest} E N1 -> Furina`,
        `Neuvillette E N1 -> ${rest} -> Neuvillette`,
      ]
      // (they come out a little apart, as they do with builds found at other times)
      const score: ScoreOf = (play) =>
        scoreOf(
          withPace(1)(play)!.dps * [1, 1.1, 1.12][both.indexOf(play.text) + 1]
        )
      const own = climbThread()
      const { listed, asked } = await searched(score, 50, {
        score,
        thread: {
          ...own,
          start: (job, line) => {
            if ('rotations' in job) job.rotations.starts.push(...both)
            return own.start(job, line)
          },
        },
      })
      const built = asked.map((a) => a.text)
      expect(built).toEqual(expect.arrayContaining(both))
      expect(listed.filter((f) => both.includes(f.text)).length).toBe(1)
      expect(both).toContain(listed[0].text)
    })

    it('…where their builds come to about as much for it', async () => {
      const slightly = await searched(withPace(0.995), 50)
      for (const { text, opener, dps } of slightly.listed) {
        expect(opener?.text).toContain(setUp)
        expect(dps).toBeCloseTo(dealt(text) * 1.1 * 0.995, 6)
      }
      const less = await searched(withPace(0.97), 50)
      for (const { text, opener, dps } of less.listed) {
        expect(opener?.text ?? '').not.toContain(setUp)
        expect(dps).toBeCloseTo(dealt(text) * 1.1, 6)
      }
    })

    it('…none for another where the first ones came to too little for it', async () => {
      /** Every setup is as good, and lowers what builds come to by 3 % */
      const begun: ScoreOf = ({ text, opener, rotations }) =>
        scoreOf(dealt(text) * (rotations && !opener?.text ? 0.75 : 1))
      const { asked, listed } = await searched(
        ({ text, opener }) => scoreOf(dealt(text) * (opener?.text ? 0.97 : 1)),
        50,
        { score: begun }
      )
      for (const { opener } of listed) expect(opener?.text ?? '').toBe('')
      const tried = asked.filter((a) => a.opener?.text).map((a) => a.text)
      expect(tried.length).toBeGreaterThan(2)
      expect(new Set(tried).size).toBe(tried.length)
    })

    it('…the best first, for a moment after its time', async () => {
      const { listed, asked, started, ended } = await searched(
        withPace(1),
        2_500,
        { seconds: 10 }
      )
      const until = started! + 10_000
      const after = asked.filter((a) => a.began > until)
      const last = asked.findLast((a) => a.began <= until)!
      expect(after.length).toBeGreaterThan(0)
      expect(ended).toBeLessThanOrEqual(Math.max(until, last.ended!) + 10_100)
      expect(listed[0].opener).toEqual({ text: setUp, counted: false })
      expect(listed.at(-1)!.opener?.text ?? '').not.toContain(setUp)
    })

    it('…all of them where quick builds do for the tab’s, which take longer', async () => {
      const { listed } = await searched(withPace(1), 0, {
        builds: buildsOf(withPace(1), { takes: 7_000, quick: 250 }),
        seconds: 14,
      })
      expect(listed.length).toBeGreaterThan(8)
      for (const { opener } of listed) expect(opener?.text).toContain(setUp)
    })

    it('…also where those took much longer beside the search', async () => {
      const { listed } = await searched(withPace(1), 0, {
        builds: buildsOf(withPace(1), {
          takes: 12_000,
          quick: ({ opener }) => (opener?.text.includes(setUp) ? 800 : 3_000),
        }),
        seconds: 40,
      })
      const have = listed.filter((f) => f.opener?.text.includes(setUp))
      expect(have.length).toBeGreaterThan(8)
    })

    it('…told to stop only where builds are quick', async () => {
      for (const takes of [50, 1_500]) {
        const { listed, stopped, ended } = await searched(withPace(1), takes, {
          seconds: 30,
          stop: (log) => log.plays.length > 1_500,
        })
        const has = !!listed[0].opener?.text.includes(setUp)
        expect(has).toBe(takes < 1_000)
        expect(ended - stopped!).toBeLessThan(takes + 1_400)
      }
    })

    it('…also where it is stopped while it looks for the best one’s', async () => {
      const { outcome, stopped, ended } = await search({
        score: withPace(1),
        builds: buildsOf(withPace(1), { takes: 50 }),
        playMs: 20,
        stop: (log) => log.plays.some((p) => p.rotations),
      })
      expect(outcome.found[0].opener?.text).toContain(setUp)
      expect(ended - stopped!).toBeLessThan(1_400)
    })
  })

  it('the best one gets one once nothing it tried is better, others only builds', async () => {
    /** Neuvillette's Skill before a rotation adds 5 %; the likeliest one is the best, or not */
    const first = (others: ScoreOf): ScoreOf => {
      let likeliest: string | undefined
      return ({ text, opener }) => {
        likeliest ??= text
        const { dps } = text === likeliest ? scoreOf(1000) : others({ text })!
        const isBegun = wordsOf(opener?.text ?? '', 'Neuvillette').length > 0
        return scoreOf(dps * (isBegun ? 1.05 : 1))
      }
    }
    const setUp = { text: 'Neuvillette E', counted: false }
    const best = await search({ score: first(() => scoreOf(800)) })
    const [begins, again] = best.asked
    expect(again).toMatchObject({ text: begins.text, opener: setUp })
    expect(again.began).toBeGreaterThanOrEqual(best.started! + 1_000)
    expect(best.outcome.found[0].opener).toEqual(setUp)
    const beaten = await search({
      score: first(({ text }) =>
        scoreOf(wordsOf(text, 'Neuvillette').includes('E') ? 1200 : 900)
      ),
    })
    const [likeliest, lead] = beaten.asked
    expect(lead.text).not.toBe(likeliest.text)
    expect(lead.opener).toBeUndefined()
    const begun = { text: lead.text, opener: setUp }
    expect(beaten.asked.filter((a) => a.opener)).toMatchObject([begun])
    expect(beaten.outcome.found[0]).toMatchObject(begun)
  })

  it('…also where nothing else is left to try with its builds within a moment', async () => {
    /** Furina right before Neuvillette adds 3 %, and Neuvillette's Skill before that rotation 5 % */
    const score: ScoreOf = ({ text, opener }) => {
      const order = rotationWords(text, names).map((s) => s.characterKey)
      const isBest = order[order.indexOf('Neuvillette') - 1] === 'Furina'
      const isBegun = wordsOf(opener?.text ?? '', 'Neuvillette').length > 0
      return scoreOf(isBest ? (isBegun ? 1080 : 1030) : 1000)
    }
    const { outcome } = await search({
      score,
      playMs: 10,
      from: { text: written, built: true },
      only: nothingBut({ order: true }),
    })
    expect(outcome.ended).toBe('converged')
    expect(outcome.found[0].opener).toEqual({
      text: 'Neuvillette E',
      counted: false,
    })
  })

  it('with no Energy only the best one’s is searched at length, others get the likeliest or one like it', async () => {
    /** Neuvillette's Normal Attack before their first Skill adds 5 %: no likely one has it */
    const isBegun = ({ opener }: { opener?: OpenerPlay }) =>
      /Neuvillette N\d E/.test(opener?.text ?? '')
    /** …and yours is the best, then its turn with more of the same, each of a length of its own */
    const isAlike = (text: string) => /Neuvillette Q E \d\[CA\] ->/.test(text)
    const known = new Map<string, number>()
    const score: ScoreOf = ({ text, opener }) => {
      if (!known.has(text)) known.set(text, known.size)
      const dps = text === written ? 1000 : isAlike(text) ? 995 : 990
      return scoreOf(dps * (isBegun({ opener }) ? 1.05 : 1), {
        time: 20 + known.get(text)! / 10,
      })
    }
    const { asked, log } = await search({
      score,
      playMs: 50,
      from: { text: written, built: true },
      only: nothingBut({ attacks: true }),
      start: { counted: true, zeroEnergy: true },
    })
    const openers = (text: string) =>
      new Set(
        log.plays.flatMap((p) =>
          p.text === text && p.opener?.text ? [p.opener.text] : []
        )
      ).size
    const [best, ...others] = asked
    expect(best.text).toBe(written)
    expect(isBegun(best)).toBe(true)
    // (as good as it but for its first rotation, they get builds too)
    expect(others.some(isBegun)).toBe(true)
    for (const { text } of others)
      expect(openers(text)).toBeLessThan(openers(written) / 2)
  })
})

describe('another way to use its Burst', () => {
  const isWithout = ({ text }: { text: string }) =>
    !wordsOf(text, 'Neuvillette').includes('Q')

  it('gets builds of its own, though it is behind with those for a Burst every rotation', async () => {
    const score: ScoreOf = (play) =>
      scoreOf(dealt(play.text) * (isWithout(play) ? 0.97 : 1))
    const builds = buildsOf(score, {
      find: ({ next, run }, rotation) => {
        const dps = next!.dps * (isWithout(rotation) ? 1.2 : 1)
        const shown = { dps, time: 20 }
        return { next: { ...next!, dps, shown }, run }
      },
    })
    const { asked, outcome } = await search({
      score,
      builds,
      from: { text: written, built: true },
    })
    const at = asked.findIndex(isWithout)
    expect(at).toBeGreaterThan(0)
    const [own, ...before] = [asked[at], ...asked.slice(0, at)].map(
      (rotation) => score(rotation)!.dps
    )
    expect(own).toBeLessThan(Math.max(...before) * 0.96)
    expect(isWithout(outcome.found[0])).toBe(true)
  })
})

describe('while builds are found', () => {
  const isDuring = (asked: readonly Asked[], at: number) =>
    asked.some((a) => a.began < at && at < a.ended!)

  it('it plays on with the threads left to it, and with all of them after', async () => {
    const { asked, log } = await search({ from: { text: written } })
    expect(asked.length).toBeGreaterThan(2)
    expect(log.limits).toEqual(
      asked.flatMap((a) => [
        { threads: 2, letGo: undefined, at: a.began },
        { threads: undefined, letGo: undefined, at: a.ended },
      ])
    )
    const edges = new Set(asked.flatMap((a) => [a.began, a.ended]))
    for (const { at, most } of log.plays)
      if (!edges.has(at)) expect(most).toBe(isDuring(asked, at) ? 2 : THREADS)
    expect(log.plays.some(({ at }) => isDuring(asked, at))).toBe(true)
  })

  it('where nothing goes on beside them they have every thread, and it plays as long after', async () => {
    const takes = 6_000
    const builds = buildsOf(plain, { takes })
    const { asked, log, views } = await search({
      builds,
      from: { text: written, built: true },
      beside: { threads: 0, letGo: true },
      seconds: 60,
    })
    expect(asked.length).toBeGreaterThan(2)
    expect(asked.every((a) => a.isAlone)).toBe(true)
    expect(log.limits[0]).toMatchObject({ threads: 0, letGo: true })
    expect(log.plays.filter(({ at }) => isDuring(asked, at))).toEqual([])
    const [first, next] = asked
    const again = views.find((v) => v.checking && v.at > first.ended!)!
    expect(again.at - first.ended!).toBeGreaterThanOrEqual(1.2 * takes)
    expect(again.at).toBeLessThan(next.began)
  })

  it.each([
    ['once: they are found again with nothing beside them, as all after', 1],
    ['again: that rotation is left out, and the search goes on', 2],
  ])('the memory runs out %s', async (_, times) => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const failure = new Error('out of memory')
    let finds = 0
    const builds = buildsOf(plain, {
      find: (found) => {
        finds++
        if (finds > 1 && finds <= 1 + times) throw failure
        return found
      },
    })
    const { asked, log, outcome } = await search({
      builds,
      from: { text: written },
    })
    const [first, cramped, again, ...after] = asked
    expect(after.length).toBeGreaterThan(1)
    expect(again).toMatchObject({ text: cramped.text, from: cramped.from })
    expect(asked.filter((a) => a.text === cramped.text)).toHaveLength(2)
    expect(cramped.isAlone).toBe(false)
    expect([again, ...after].every((a) => a.isAlone)).toBe(true)
    expect(log.limits.filter((l) => l.threads !== undefined)).toEqual([
      { threads: 2, letGo: undefined, at: first.began },
      { threads: 2, letGo: undefined, at: cramped.began },
      ...[again, ...after].map((a) => ({
        threads: 0,
        letGo: true,
        at: a.began,
      })),
    ])
    expect(log.limits.at(-1)?.threads).toBeUndefined()
    expect(log.spared).toEqual([THREADS / 2])
    expect(outcome.found.some((r) => r.text === cramped.text)).toBe(times === 1)
    expect(told.mock.calls).toEqual(times === 1 ? [] : [[failure]])
    expect(warned).toHaveBeenCalledOnce()
  })

  describe('and the memory runs out for what works out the next plays', () => {
    /** A search whose climbs, or searches for a first rotation, fail at these turns */
    const failing = async (
      fails: (turn: number, job: 'rotations' | 'first') => boolean,
      options: Parameters<typeof search>[0] = {}
    ) => {
      const warned = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined)
      const own = climbThread()
      const starts: string[][] = []
      let turns = 0
      const thread: typeof own = {
        ...own,
        start: (job, line) => {
          if ('rotations' in job) starts.push(job.rotations.starts)
          const kind = 'first' in job ? 'first' : 'rotations'
          const climb = own.start(job, line)
          return {
            ...climb,
            turn: async (turn) => {
              if (fails(++turns, kind)) throw new Error('out of memory')
              return climb.turn(turn)
            },
          }
        },
      }
      const run = await search({ from: { text: written }, thread, ...options })
      return { ...run, warned: warned.mock.calls.length, starts }
    }

    it('it begins again at the best so far, with half the threads', async () => {
      const { outcome, log, error, starts, warned, asked } = await failing(
        (turn) => turn === 40
      )
      expect(error).toBeUndefined()
      expect(outcome.ended).not.toBe('cancelled')
      expect(outcome.found.length).toBeGreaterThan(1)
      expect(log.spared).toEqual([THREADS / 2])
      expect(warned).toBe(1)
      expect(starts[1].length).toBeGreaterThan(1)
      expect(starts[1][0]).toBe(starts[0][0])
      expect(asked.at(-1)!.isAlone).toBe(true)
    })

    it('once more for a first rotation it was looking for', async () => {
      let asked = 0
      const { outcome, log, error } = await failing(
        (_, job) => job === 'first' && ++asked === 1,
        { start: { ...steady, zeroEnergy: true }, playMs: 50 }
      )
      expect(error).toBeUndefined()
      expect(asked).toBeGreaterThan(1)
      expect(log.spared).toEqual([THREADS / 2])
      expect(outcome.found.length).toBeGreaterThan(1)
      expect(outcome.found.every((r) => r.opener?.text)).toBe(true)
    })

    it('it ends once a single thread is too much, too', async () => {
      const { error, log } = await failing((turn) => turn > 40)
      expect((error as Error).message).toBe('out of memory')
      expect(log.spared).toEqual([2, 1])
    })
  })

  it('one about as good as the best gets them where nothing leads, and makes way for one that does', async () => {
    const takes = 6_000
    const near = (leads: (asked: readonly Asked[]) => boolean) => {
      // (each takes its own time: what plays out alike is the same rotation)
      const score: ScoreOf = ({ text }) =>
        scoreOf(leads(builds.asked) ? dealt(text) : 1000, {
          time: 20 + wordsOf(text).length,
        })
      const builds = buildsOf(score, { takes })
      return search({
        score,
        builds,
        from: { text: written, built: true },
        only: nothingBut({ attacks: true }),
      })
    }
    const level = await near(() => false)
    expect(texts(level.outcome.found)).toContain(level.asked[0].text)
    // (rotations that deal more turn up once builds are looked for)
    const [other, lead] = (await near((asked) => asked.length > 0)).asked
    expect(other.aborted).toBe(true)
    expect(other.ended! - other.began).toBeLessThan(takes / 2)
    expect(dealt(lead.text)).toBeGreaterThan(1000 * 1.01)
    expect(lead.aborted).toBeUndefined()
  })

  it('that come out low are no reason to find none: after a while the best guess gets some', async () => {
    const low = 2
    let count = 0
    const builds = buildsOf(plain, {
      find: ({ next, run }) => {
        const dps = next!.dps * (++count > low ? 1 : 0.7)
        return { next: { ...next!, dps, shown: { dps, time: 20 } }, run }
      },
    })
    const { asked, outcome } = await search({
      builds,
      playMs: 50,
      from: { text: written, built: true },
    })
    const waits = asked.slice(1).map(({ began }, i) => began - asked[i].ended!)
    expect(Math.max(...waits)).toBeLessThan(5 * BUILD_MS)
    expect(texts(asked.slice(low))).toContain(outcome.found[0].text)
  })

  it('a run that fails is told, and the search goes on without that rotation', async () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failure = new Error('No builds')
    const { findBuilds, ...others } = buildsOf()
    for (const fails of [
      () => Promise.reject(failure),
      () => {
        throw failure
      },
    ]) {
      told.mockClear()
      const texts: string[] = []
      const { outcome } = await search({
        builds: {
          ...others,
          findBuilds: (rotation, options) => {
            texts.push(rotation.text)
            return texts.length === 2 ? fails() : findBuilds(rotation, options)
          },
        },
        from: { text: written },
      })
      expect(told.mock.calls).toEqual([[failure]])
      expect(texts.length).toBeGreaterThan(3)
      expect(texts.filter((text) => text === texts[1])).toHaveLength(1)
      expect(outcome.found.length).toBeGreaterThan(1)
      expect(outcome.found.some((r) => r.text === texts[1])).toBe(false)
    }
  })
})

describe('quick builds, where the tab’s own take much longer', () => {
  const takes = 6_000
  const quick = 500
  /** Changes of yours, which has the tab's builds */
  const yours = {
    from: { text: written, built: true },
    buildSeconds: takes / 1000,
    only: nothingBut({ attacks: true }),
  }
  const those = (asked: readonly Asked[], way?: BuildsWay) =>
    asked.filter((a) => a.way === way)
  const madeFor = ({ from }: Asked) =>
    (from!.setup.overrides as unknown as { text: string }).text

  it('of those too far behind to be listed are let go', async () => {
    // (each longer one is better: there always is another worth its builds)
    const score: ScoreOf = ({ text }) =>
      scoreOf(1000 + 10 * wordsOf(text).length)
    const { outcome, views } = await search({
      score,
      builds: buildsOf(score, { takes: 50 }),
      seconds: 90,
    })
    const { found } = outcome
    expect(found.length).toBeGreaterThan(MOST_LISTED + 5)
    expect(new Set(texts(found)).size).toBe(found.length)
    expect(isFalling(found.map((f) => f.dps))).toBe(true)
    for (const { found } of [...views, outcome])
      found.forEach(({ run }, i) => expect(!!run).toBe(i < MOST_LISTED))
  })

  it('are listed at once, and the best one gets the rest of the tab’s run', async () => {
    const { outcome, views, asked } = await search({
      builds: buildsOf(plain, { takes, quick }),
      ...yours,
      seconds: 120,
    })
    const [soon, rest] = [those(asked, 'quick'), those(asked, 'rest')]
    expect(soon.length).toBeGreaterThan(rest.length)
    expect(soon.length + rest.length).toBe(asked.length)
    for (const { text, ended } of soon)
      expect(views.find((v) => texts(v.found).includes(text))!.at).toBe(ended)
    for (const own of rest) {
      expect(madeFor(own)).toBe(own.text)
      const { found } = views.findLast((v) => v.at < own.began)!
      expect(found[0].text).toBe(own.text)
    }
    const [best, ...others] = outcome.found
    expect(best.dps).toBeCloseTo(dealt(best.text) * 1.1, 6)
    expect(texts(rest)).toContain(best.text)
    for (const { text, dps } of others.filter(
      (f) => !texts(rest).includes(f.text)
    ))
      expect(dps).toBeCloseTo(dealt(text) * 1.1 * 0.99, 6)
    expect(new Set(texts(outcome.found)).size).toBe(outcome.found.length)
  })

  it('…which waits until others had their turn, and is not begun without the time for it', async () => {
    const [long, short] = [120, 20].map((seconds) =>
      search({ builds: buildsOf(plain, { takes, quick }), ...yours, seconds })
    )
    const { asked, started, log } = await long
    const [first] = those(asked, 'rest')
    expect(first.began - started!).toBeGreaterThan(3 * takes)
    expect(asked.some((a) => a.began > first.ended!)).toBe(true)
    // (with nothing left to finish, rotations are tried to the end)
    expect(log.plays.at(-1)!.at - started!).toBeGreaterThan(120_000 - takes / 2)
    const { asked: few, ended, outcome } = await short
    expect(few.length).toBeGreaterThan(0)
    expect(those(few, 'quick')).toEqual(few)
    expect(ended).toBeLessThanOrEqual(few[0].began + 20_000)
    const [{ text, dps }] = outcome.found
    expect(dps).toBeCloseTo(dealt(text) * 1.1 * 0.99, 6)
  })

  it('…and makes way for one that is much better', async () => {
    /** Others deal a tenth more from when the best one gets the rest */
    const score: ScoreOf = ({ text }) => {
      const [rest] = those(builds.asked, 'rest')
      return scoreOf(dealt(text) * (rest && rest.text !== text ? 1.1 : 1))
    }
    const builds = buildsOf(score, { takes, quick })
    const { asked, outcome } = await search({
      score,
      builds,
      ...yours,
      seconds: 120,
    })
    const at = asked.findIndex((a) => a.way === 'rest')
    const [rest, lead] = asked.slice(at)
    expect(rest.aborted).toBe(true)
    expect(rest.ended! - rest.began).toBeLessThan(takes)
    expect(lead.way).toBe('quick')
    expect(lead.aborted).toBeUndefined()
    expect(lead.text).not.toBe(rest.text)
    const last = those(asked, 'rest').at(-1)!
    expect(last.text).toBe(outcome.found[0].text)
    expect(last.aborted).toBeUndefined()
  })

  it('told to stop, nobody waits for that rest: the tab goes on with it', async () => {
    for (const way of ['quick', 'rest'] as const) {
      const builds = buildsOf(plain, { takes, quick })
      const { asked, outcome, stopped, ended } = await search({
        builds,
        ...yours,
        seconds: 120,
        stop: () => those(builds.asked, way).length > 0,
      })
      const last = asked.at(-1)!
      expect(last).toMatchObject({ way, ended })
      // (quick ones of the best to come are still found)
      if (way === 'rest') expect(ended - stopped!).toBeLessThanOrEqual(100)
      else expect(last.text).toBe(outcome.found[0].text)
      const [best] = outcome.found
      expect(best.dps).toBeCloseTo(dealt(best.text) * 1.1 * 0.99, 6)
    }
  })

  it('once the best is worth much more than what they are chosen for, the next gets the tab’s own', async () => {
    const worth = (text: string) => dealt(text) ** 4 / 1e9
    const score: ScoreOf = ({ text }) => scoreOf(worth(text))
    const { asked, started } = await search({
      score,
      builds: buildsOf(score, { takes, quick }),
      ...yours,
      seconds: 60,
    })
    const whole = those(asked)
    expect(whole.length).toBeGreaterThan(0)
    for (const { began } of whole) {
      const before = asked.filter((a) => !a.aborted && a.ended! <= began)
      const last = before.findLast((a) => a.way !== 'quick')?.text ?? written
      const most = Math.max(...before.map(({ text }) => worth(text)))
      expect(most).toBeGreaterThan(worth(last) * 1.1)
      // (never with too little time for it)
      expect(began - started!).toBeLessThan(60_000 - 1.1 * takes)
    }
  })

  it('one that uses its Burst another way gets the tab’s own at once', async () => {
    const isWithout = ({ text }: { text: string }) =>
      !wordsOf(text, 'Neuvillette').includes('Q')
    const score: ScoreOf = (play) =>
      scoreOf(dealt(play.text) * (isWithout(play) ? 0.97 : 1))
    const { asked } = await search({
      score,
      builds: buildsOf(score, { takes, quick }),
      ...yours,
      only: undefined,
      seconds: 60,
    })
    expect(asked.find(isWithout)!.way).toBeUndefined()
    expect(those(asked, 'quick').some((a) => !isWithout(a))).toBe(true)
  })

  it('that lack the Energy Recharge say nothing: with more to choose from there may be some', async () => {
    const builds = buildsOf(plain, {
      takes,
      quick,
      find: (found, { way }) =>
        way === 'quick'
          ? { short: { Neuvillette: { needs: 180, reached: 150 } } }
          : found,
    })
    const { asked, outcome } = await search({ builds, ...yours })
    expect(those(asked, 'quick').length).toBeGreaterThan(1)
    for (const [i, { text, way }] of asked.entries())
      if (way) expect(asked[i + 1]).toMatchObject({ text, way: undefined })
    expect(outcome.found.length).toBeGreaterThan(1)
  })

  it('stay as they are where the rest finds nothing, which is not asked for again', async () => {
    const builds = buildsOf(plain, {
      takes,
      quick,
      find: (found, { way }) =>
        way === 'rest' ? { failure: unknownFailure('It failed') } : found,
    })
    const { asked, outcome } = await search({ builds, ...yours, seconds: 120 })
    const rest = texts(those(asked, 'rest'))
    const [best] = outcome.found
    expect(rest).toContain(best.text)
    expect(new Set(rest).size).toBe(rest.length)
    expect(best.dps).toBeCloseTo(dealt(best.text) * 1.1 * 0.99, 6)
  })

  it('are none where the tab’s own take little', async () => {
    const { asked } = await search({
      builds: buildsOf(plain, { takes: 1_000, quick }),
      ...yours,
      buildSeconds: 1,
    })
    expect(asked.length).toBeGreaterThan(5)
    expect(those(asked)).toEqual(asked)
  })
})

describe('the end of a search', () => {
  const yours = { text: written, built: true }

  it('told to stop, it waits for the builds of the best one', async () => {
    /** Kazuha's Burst adds a tenth, nothing else anything */
    const score: ScoreOf = ({ text }) =>
      scoreOf(wordsOf(text, 'KaedeharaKazuha').includes('Q') ? 1100 : 1000)
    const builds = buildsOf(score)
    const { outcome, asked, log, stopped, ended } = await search({
      score,
      builds,
      from: yours,
      stop: () => builds.asked.length > 0,
    })
    expect(asked).toHaveLength(1)
    expect(asked[0].aborted).toBeUndefined()
    expect(texts(outcome.found)).toEqual(texts(asked))
    expect(outcome.ended).toBe('cancelled')
    expect(ended).toBe(asked[0].ended)
    expect(log.plays.filter((p) => p.asked > stopped! + PLAY_MS)).toEqual([])
  })

  it('…those of another one are let go for the best one’s', async () => {
    const builds = buildsOf(plain, { takes: 9_000 })
    const { asked, outcome, stopped, ended } = await search({
      builds,
      from: yours,
      stop: () => Date.now() > builds.asked[0]?.began + 8_000,
    })
    const [other, best] = asked
    expect(asked).toHaveLength(2)
    expect(other.aborted).toBe(true)
    expect(other.ended! - stopped!).toBeLessThanOrEqual(100)
    expect(dealt(best.text)).toBeGreaterThan(dealt(other.text))
    expect(texts(outcome.found)).toEqual([best.text])
    expect(ended).toBe(best.ended)
  })

  it('…told so before any is checked, or while it goes on from better builds, too', async () => {
    const early = await search({
      from: yours,
      stop: (log) => log.plays.length > 20,
    })
    expect(early.stopped! - early.started!).toBeLessThan(2_000)
    expect(texts(early.outcome.found)).toEqual(texts(early.asked))
    expect(early.asked).toHaveLength(1)
    // (long enough builds for rotations tried beside them to be better)
    const later = await search({
      builds: buildsOf(plain, { takes: 8_000 }),
      from: yours,
      stop: (log) => log.players.length > 1,
    })
    expect(later.asked.filter((a) => a.began > later.stopped!)).toHaveLength(1)
    expect(later.outcome.found[0].text).toBe(later.asked.at(-1)!.text)
  })

  it('cancelled, it ends at once and asks for nothing more', async () => {
    const builds = [0, 1, 2, 3, 4].map(() => buildsOf())
    const moments: ((log: Log) => boolean)[] = [
      // (its first builds, its first play, the climb, a check, going on from better builds)
      () => builds[0].asked.length === 1,
      (log) => log.players.length === 1,
      (log) => log.plays.length > 40,
      () => builds[3].asked.length === 2,
      (log) => log.players.length === 2,
    ]
    for (const [i, cancel] of moments.entries()) {
      const { outcome, asked, log, cancelled, ended } = await search({
        builds: builds[i],
        from: { text: written },
        cancel,
      })
      expect(outcome.ended).toBe('cancelled')
      if (i < 2) expect(outcome).toMatchObject(nothing)
      else expect(outcome.yours!.text).toBe(written)
      expect(ended - cancelled!).toBeLessThanOrEqual(PLAY_MS)
      expect(log.plays.filter((p) => p.asked > cancelled!)).toEqual([])
      expect(asked.filter((a) => a.began > cancelled!)).toEqual([])
    }
  })

  it('it holds its time: the last check begins before it is up, and nothing after but setups', async () => {
    for (const takes of [500, 4_000, 11_000, 40_000]) {
      const { outcome, asked, views, started, ended } = await search({
        builds: buildsOf(plain, { takes }),
        from: yours,
        buildSeconds: takes / 1000,
      })
      const until = started! + 30_000
      const checks = views.filter(
        (v, i) => v.checking && !views[i - 1].checking
      )
      expect(checks.length).toBeGreaterThan(0)
      const last = asked.at(-1)!
      const rest = Math.max(until, last.ended!)
      for (const { at, checking } of checks)
        if (at >= until) {
          expect(checking!.step).toBe('first')
          expect(at).toBeLessThan(rest + 6_000)
        }
      expect(last.began).toBeLessThan(until)
      expect(ended).toBeLessThan(rest + 6_500)
      expect(outcome.found.length).toBeGreaterThan(0)
      expect(outcome.ended).toBe('time')
    }
  })
})

describe('what a search tells as it goes', () => {
  it('the rotations just tried, and how they stand beside the best one', async () => {
    const hits = (text: string, key: CharacterKey) =>
      wordsOf(text, key).some((word) => /^N/.test(word))
    const tires = (text: string) => hits(text, 'Furina')
    const score: ScoreOf = ({ text, least }) => {
      const dps = dealt(text) * (hits(text, 'KaedeharaKazuha') ? 0.7 : 1)
      return least !== undefined && dps < least
        ? scoreOf(dps, { low: true })
        : scoreOf(dps, { warnings: tires(text) ? ['It can’t be done.'] : [] })
    }
    const { tried } = await search({
      score,
      from: { text: written },
      seconds: 60,
    })
    const told = new Set<TriedNow['as']>()
    for (const { recent, view } of tried) {
      expect(recent.length).toBeLessThanOrEqual(5)
      const dpsOf = ({ text }: { text: string }) => score({ text })!.dps
      const best = Math.max(...[view.yours!, ...view.found].map(dpsOf))
      for (const { text, as } of recent) {
        told.add(as)
        const share = dpsOf({ text }) / best
        if (as === 'better') expect(share).toBeGreaterThan(1)
        // (its words count too: one no better by more than those cost is behind)
        if (as === 'behind') expect(share).toBeLessThan(1.01)
        if (as === 'low') expect(share).toBeLessThan(0.95)
        else expect(tires(text)).toBe(as === 'out')
      }
    }
    expect([...told].sort()).toEqual(['behind', 'better', 'low', 'out'])
  })

  it('it searches again once it goes on from better builds after all else is tried', async () => {
    /** Furina right before Neuvillette adds 3 % */
    const score: ScoreOf = ({ text }) => {
      const order = rotationWords(text, names).map((s) => s.characterKey)
      const at = order.indexOf('Neuvillette')
      return scoreOf(order[at - 1] === 'Furina' ? 1030 : 1000)
    }
    const { stages, outcome } = await search({
      score,
      from: { text: written, built: true },
      only: nothingBut({ order: true }),
    })
    expect(stages).toEqual([
      'starting',
      'search',
      'finishing',
      'search',
      ...stages.slice(4),
    ])
    expect(outcome.ended).toBe('converged')
  })
})

describe('how long a rotation may be', () => {
  /** Played twice in a row a loop deals 5% more, as from the fight's start */
  const score: ScoreOf = ({ text }) => {
    const rounds = roundsOf(text)
    return scoreOf(dealt(text) * (rounds > 1 ? 1.05 : 1), { time: 18 * rounds })
  }
  const timesOf = (rows: readonly FoundRotation[]) => [
    ...new Set(rows.map((r) => r.time)),
  ]
  const twice = `${written} E Q -> ${written.split(' -> ').slice(1).join(' -> ')}`

  it('any without a limit; with one none is longer, on the way too', async () => {
    const any = await search({ score })
    expect(Math.max(...timesOf(any.outcome.found))).toBeGreaterThan(25)
    const { outcome, views, asked } = await search({ score, longest: 25 })
    expect(outcome.found.length).toBeGreaterThan(1)
    expect(timesOf(outcome.found)).toEqual([18])
    expect(timesOf(views.flatMap((v) => v.found))).toEqual([18])
    // (none gets builds for nothing, but for the first one: nothing was played yet)
    expect(asked.slice(1).filter(({ text }) => roundsOf(text) > 1)).toEqual([])
  })

  it('one written that is longer is shown, but is not to beat', async () => {
    expect(score({ text: twice })!.time).toBe(36)
    const { outcome } = await search({
      score,
      longest: 25,
      from: { text: twice },
    })
    const { found, yours } = outcome
    expect(yours).toMatchObject({ text: twice, time: 36, isLong: true })
    expect(yoursToBeat(yours, false)).toBeUndefined()
    expect(found.length).toBeGreaterThan(1)
    expect(timesOf(found)).toEqual([18])
    // (it begins with its laps)
    expect(found[0].dps).toBeGreaterThan(dealt(written) * 1.1)
  })

  it('one written that is longer is to beat where others may be as long', async () => {
    const { outcome } = await search({
      score,
      longest: 25,
      asLongAsYours: true,
      from: { text: twice },
    })
    const { found, yours } = outcome
    expect(yours).toMatchObject({ time: 36, isLong: false })
    expect(yoursToBeat(yours, false)).toBe(yours)
    expect(found[0]).toMatchObject({ time: 36 })
    expect(found[0].dps).toBeGreaterThan(yours!.dps)
    expect(Math.max(...timesOf(found))).toBe(36)
  })

  it('has no say where only the one written is changed', async () => {
    const { outcome } = await search({
      score,
      longest: 25,
      from: { text: twice },
      only: nothingBut({ attacks: true }),
    })
    expect(outcome.yours!.isLong).toBeFalsy()
    expect(timesOf(outcome.found)).toEqual([36])
  })

  /** Kazuha's Skill is ready every 25 s: with it a lap takes a little more than that */
  const waits: ScoreOf = ({ text }) => {
    const laps = wordsOf(text, 'KaedeharaKazuha').filter((w) =>
      /^h?E$/.test(w)
    ).length
    const rounds = roundsOf(text)
    return scoreOf(dealt(text) * (rounds > 1 ? 1.05 : 1) + 200 * laps, {
      time: Math.max(18 * rounds, 25.3 * laps),
    })
  }

  it.each([
    25, 20, 10,
  ])('as long as one lap takes where someone’s cooldown makes that longer (%i s)', async (longest) => {
    const { outcome, asked } = await search({ score: waits, longest })
    const { found } = outcome
    expect(found.length).toBeGreaterThan(1)
    expect(found[0].time).toBe(25.3)
    expect(Math.max(...timesOf(found))).toBeLessThan(27)
    expect(asked.slice(1).filter(({ text }) => roundsOf(text) > 1)).toEqual([])
  })

  it('a shorter lap that the search does not keep sets no limit', async () => {
    const own = /^(CA|N\d CA)/
    for (const more of [
      { warnings: ['Neuvillette: charged attack is not modelled'] },
      { profile: { field: { Furina: 9, Neuvillette: 5 }, damage: {} } },
    ] as Partial<RotationScore>[]) {
      const score: ScoreOf = (play) =>
        wordsOf(play.text, 'Neuvillette').some((w) => own.test(w))
          ? scoreOf(dealt(play.text), { time: 15, ...more })
          : waits(play)
      const { outcome } = await search({ score, longest: 25 })
      const { found } = outcome
      expect(found[0].time).toBe(25.3)
      expect(found.filter(({ time }) => time > 25).length).toBeGreaterThan(1)
    }
  })

  it('one written that takes a lap of the team’s is to beat; twice in a row it is not', async () => {
    const own = await search({
      score: waits,
      longest: 25,
      from: { text: written },
    })
    expect(own.outcome.yours).toMatchObject({ time: 25.3, isLong: false })
    expect(own.outcome.found[0].dps).toBeGreaterThan(own.outcome.yours!.dps)
    const { outcome } = await search({
      score: waits,
      longest: 25,
      from: { text: twice },
    })
    expect(outcome.yours).toMatchObject({ time: 50.6, isLong: true })
    expect(outcome.found[0].time).toBe(25.3)
  })
})

describe('how often members use their Bursts', () => {
  const bursts: BurstPaces = { Furina: 'other', Neuvillette: 'every' }
  const keeps = (text: string, paces = bursts) =>
    keepsPaces(rotationWords(text, names), paces)
  /** Furina's Burst every rotation deals a lot more, and so does Neuvillette's left out */
  const score: ScoreOf = ({ text }) =>
    scoreOf(
      dealt(text) +
        (keeps(text, { Furina: 'every' }) ? 400 : 0) +
        (wordsOf(text, 'Neuvillette').some((w) => /Q/.test(w)) ? 0 : 400)
    )

  it('as told in all it finds, builds and shows, whatever deals more', async () => {
    const free = await search({ score })
    expect(keeps(free.outcome.found[0].text)).toBe(false)
    const { outcome, views, asked } = await search({ score, bursts })
    expect(outcome.found.length).toBeGreaterThan(1)
    for (const { text } of [
      ...outcome.found,
      ...asked,
      ...views.flatMap((v) => v.found),
    ])
      expect(keeps(text)).toBe(true)
    // (it is no less of a search: the attacks are as many)
    expect(wordsOf(outcome.found[0].text, 'Neuvillette').length).toBe(12)
  })

  it('one written with others is shown, but is not to beat', async () => {
    const { outcome } = await search({ score, bursts, from: { text: written } })
    const { found, yours } = outcome
    expect(yours).toMatchObject({ text: written, hasOtherBursts: true })
    expect(yoursToBeat(yours, false)).toBeUndefined()
    expect(found.length).toBeGreaterThan(1)
    expect(found[0].dps).toBeLessThan(yours!.dps)
    for (const { text } of found) expect(keeps(text)).toBe(true)
  })

  it('one written with those is to beat', async () => {
    const own = written.replace('Furina E Q', 'Furina E Q?')
    const { outcome } = await search({ score, bursts, from: { text: own } })
    expect(outcome.yours).toMatchObject({ text: own, hasOtherBursts: false })
    expect(yoursToBeat(outcome.yours, false)).toBe(outcome.yours)
    expect(outcome.found[0].dps).toBeGreaterThan(outcome.yours!.dps)
  })

  it('has no say where only the one written is changed', async () => {
    const { outcome } = await search({
      score,
      bursts,
      from: { text: written },
      only: nothingBut({ attacks: true }),
    })
    expect(outcome.yours!.hasOtherBursts).toBe(false)
    expect(outcome.found.length).toBeGreaterThan(0)
    for (const { text } of outcome.found)
      expect(keeps(text, { Furina: 'every' })).toBe(true)
  })

  it('no builds charge it every rotation: begins with those for less, and lists none of them', async () => {
    const every: BurstPaces = { Furina: 'every' }
    const needs = 260
    const builds = buildsOf(score, {
      find: (found, { text }) =>
        keeps(text, every)
          ? { short: { Furina: { needs, reached: 200 } } }
          : found,
    })
    const { outcome, asked } = await search({
      score: (play) => {
        const own = score(play)!
        return keeps(play.text, every) ? { ...own, er: { Furina: needs } } : own
      },
      builds,
      bursts: every,
    })
    expect(asked.some(({ text }) => !keeps(text, every))).toBe(true)
    expect(outcome.found).toEqual([])
  })
})

describe('against the tab’s enemy', () => {
  it('the faster clear is the better rotation, whatever its DPS', async () => {
    /** Each word of Neuvillette's past six adds DPS, and more to the enemy's shield */
    const score: ScoreOf = ({ text }) =>
      scoreOf(dealt(text, 1), {
        time: 20 + Math.max(0, wordsOf(text, 'Neuvillette').length - 6),
      })
    const fight = ({ dps, time }: RotationScore) => {
      const seconds = (100_000 / dps) * (time / 20)
      return { dps: 100_000 / seconds, seconds }
    }
    const { outcome, asked } = await search({ score, fight })
    const { found } = outcome
    expect(asked.length).toBeGreaterThan(2)
    for (const { text, clear } of found)
      expect(clear).toBeCloseTo(fight(score({ text })!).seconds, 6)
    expect(isFalling(found.map((r) => -r.clear!))).toBe(true)
    // (the first one's builds deal more, and take longer)
    const first = found.find((r) => r.text === asked[0].text)!
    expect(first.dps).toBeGreaterThan(found[0].dps)
    expect(first.clear).toBeGreaterThan(found[0].clear!)
  })
})

describe('the rotations a search lists', () => {
  const found = (text: string, dps: number, clear?: number): FoundRotation => ({
    text,
    dps,
    time: 20,
    play: { ...scoreOf(dps), text, estimate: dps },
    clear,
  })
  const listed = (rows: FoundRotation[], yours?: FoundRotation, most = 10) =>
    texts(listedRotations(rows, yours, most))
  it('all of them with nothing written, those that beat it with one of yours', () => {
    const rows = [found('a', 120), found('b', 105), found('c', 100)]
    expect(listed(rows)).toEqual(['a', 'b', 'c'])
    expect(listed(rows, undefined, 2)).toEqual(['a', 'b'])
    expect(listed(rows, found('yours', 100))).toEqual(['a', 'b'])
    expect(listed(rows, found('yours', 130))).toEqual([])
  })
  it('those below yours apart, the best first: none twice, and yours not again', () => {
    const rows = [
      found('a', 120),
      found('b', 100),
      found('c', 90),
      found('d', 80),
    ]
    const below = (yours?: FoundRotation, most = 10) =>
      texts(belowYours(rows, yours, most))
    expect(below(found('yours', 100))).toEqual(['b', 'c', 'd'])
    expect(below(found('yours', 130), 2)).toEqual(['a', 'b'])
    expect(below(found('c', 95))).toEqual(['d'])
    expect(below()).toEqual([])
  })
  it('against the tab’s enemy, those that clear faster than yours', () => {
    const rows = [found('a', 100, 80), found('b', 120, 90), found('c', 130)]
    expect(listed(rows, found('yours', 110, 90))).toEqual(['a'])
    expect(listed(rows, found('yours', 125))).toEqual(['a', 'b', 'c'])
  })
})
