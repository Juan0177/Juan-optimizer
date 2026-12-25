import type {
  ErPrice,
  FightScore,
  RotationCandidate,
  RotationEditKinds,
  RotationScore,
  RotationSearchPlayer,
  RotationSearchResult,
  RotationSearchSetup,
  TriedRotation,
  WrittenRotation,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  CHECKED_OFFSETS,
  energyFits,
  erCaps,
  erCostOf,
  handSetCadence,
  heldWeapons,
  loopKey,
  mainMember,
  plansFirst,
  rotationParts,
  samePlay,
  searchOpeners,
  searchRotations,
  startRotations,
  withFewerBursts,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  FindBuilds,
  FoundBuilds,
  RotationSearchSource,
} from './rotationSearchSource'

/** The best rotations a search finds that get builds of their own at its end */
export const CONFIRMED = 3
/** Builds take about this share of a search's time at most */
const BUILDS_SHARE = 0.45
/** …and some take this much longer than the others did */
const BUILDS_ROOM = 1.2
/** Each part after the first starts from this many of the last one's best, of different plans */
const CARRIED_ON = 12
/** First rotations tried until builds are found for one */
const FIRST_TRIES = 3
/** The share of a search's time its opener search gets, at least so long (ms) */
const OPENER_SHARE = 0.1
const OPENER_MS = 3_000
/** A rotation expected this far behind the best gets no builds: they would not bring it in front */
const BEHIND = 0.03
/** At most this many more rotations are tried after a part, in place of those no builds can fund */
const MORE_TRIES = 3
/** Where no builds had the Energy Recharge a rotation needs, others may need this share of it */
const LESS_ER = 0.9
/** A gain below this share of the DPS is none */
const NO_GAIN = 1e-4
/** What it found is told at most this often while it plays rotations (ms) */
const SHOWN_MS = 100

/** An opener found for a rotation (`text`), better than the one written by `gain` */
export interface FoundOpener {
  text: string
  opener: string
  gain: number
  /** Counted as the first rotation (`openerPlan`) */
  counted: boolean
  /** Counted where the one written is a setup: using it turns the opener counted */
  turnsCounted?: boolean
}

/** An opener search that kept the one written: the openers it played, and whether it is counted */
export interface KeptOpener {
  counted: boolean
  played: number
}

/** A rotation as a search found it */
export interface FoundRotation {
  text: string
  /** Its DPS with builds of its own (`checked`), else about what it would be with them */
  dps: number
  checked: boolean
  /** Its play: its length and Energy needs with its own builds, else with those the search had… */
  play: RotationCandidate
  /** …and the Energy Recharge the search's have (%) */
  funded: Partial<Record<CharacterKey, number>>
}

/** What a search is at */
export interface SearchStage {
  phase: 'firstBuilds' | 'starting' | 'search' | 'check' | 'builds' | 'opener'
  /** Of the builds being found */
  done?: number
  total?: number
}

/** What a search has found, while it runs and at its end */
export interface SearchView {
  /** Those with builds of their own first, best first; without yours */
  found: FoundRotation[]
  /** The rotation written, with its builds: only of a search that started from it */
  yours?: FoundRotation
  played: number
}

export interface SearchOutcome extends SearchView {
  ended: RotationSearchResult['ended']
  opener?: FoundOpener
  openerKept?: KeptOpener
}

/** Those a search lists: with one of yours, only what beats it */
export const listedRotations = (
  { found, yours }: Pick<SearchView, 'found' | 'yours'>,
  most: number
): FoundRotation[] =>
  found
    .filter((r) => !yours || r.dps > yours.dps * (1 + NO_GAIN))
    .slice(0, most)

/** No builds meet the tab's requirements for any first rotation */
export class NoFirstBuilds extends Error {}

/** A part of a search: its share of the time rotations are played for, and the builds after it */
interface SearchPart {
  share: number
  builds: number
}

const PARTS: readonly {
  /** The builds its time has room for, at least, and its length (s) */
  room: number
  seconds: number
  parts: readonly SearchPart[]
}[] = [
  {
    room: 7,
    seconds: 240,
    parts: [
      { share: 0.25, builds: 2 },
      { share: 0.3, builds: 2 },
      { share: 0.45, builds: CONFIRMED },
    ],
  },
  {
    room: 5,
    seconds: 0,
    parts: [
      { share: 0.4, builds: 2 },
      { share: 0.6, builds: CONFIRMED },
    ],
  },
  {
    room: 3,
    seconds: 0,
    parts: [
      { share: 0.4, builds: 1 },
      { share: 0.6, builds: 2 },
    ],
  },
]

/**
 * How a search spends its time (s), builds taking it so long (s): in parts, as the builds found for
 * the best rotations of one are better to play the next one's with
 */
export function searchParts(
  seconds: number,
  buildSeconds: number
): readonly SearchPart[] {
  const room = (seconds * BUILDS_SHARE) / Math.max(buildSeconds, 0.01)
  return (
    PARTS.find((p) => room >= p.room && seconds >= p.seconds)?.parts ?? [
      { share: 1, builds: Math.min(CONFIRMED, Math.max(1, Math.floor(room))) },
    ]
  )
}

const average = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

const total = (parts: readonly SearchPart[], key: keyof SearchPart) =>
  parts.reduce((sum, part) => sum + part[key], 0)

/**
 * A tab's rotation search. It needs nothing but the team and its main DPS: with no builds to play
 * rotations with (`source`), it first finds some for the rotation written, or for the likeliest one
 * its kits and templates give, with fewer Bursts where no builds have the Energy Recharge for all
 * of them. It then searches in parts (`searchParts`, `searchRotations`), from
 * the rotation written, where the main DPS plays it, and from those of the kits and templates;
 * after each part the best few of different plans get builds of their own, and the next plays with
 * the best one's. `only`: nothing but such changes of the rotation written.
 */
export async function runRotationSearch({
  playerWith,
  names,
  main,
  written,
  only,
  source,
  buildSeconds = 0,
  findBuilds,
  fight,
  openers,
  seconds,
  pause,
  isCancelled,
  onStage,
  onStarted,
  onView,
  onTried,
  onThreads,
  onOpenerTrying,
}: {
  /** Plays rotations with the builds of a setup (`rotationSearchPlayer`) */
  playerWith: (setup: RotationSearchSetup) => RotationSearchPlayer
  names: RotationMember[]
  main: CharacterKey
  written?: string
  only?: RotationEditKinds
  /** The builds of the tab's last run, found for the rotation written */
  source?: RotationSearchSource
  /** How long that run took */
  buildSeconds?: number
  findBuilds: FindBuilds
  /** The fight against the tab's enemy: rotations are ranked by their clear time */
  fight?: (score: RotationScore) => FightScore | undefined
  /** Its best rotation's opener is searched for too, played so (`openerPlan`) */
  openers?: { counted: boolean; fromLoop: boolean }
  /** How long it may take, from when it has builds to play with */
  seconds: number
  /** Lets the page paint and take input */
  pause: () => Promise<void>
  isCancelled: () => boolean
  onStage?: (stage: SearchStage) => void
  /** It has builds: its time runs from now */
  onStarted?: () => void
  onView?: (view: SearchView) => void
  /** The rotations just played, newest first, with their DPS as `FoundRotation` counts it */
  onTried?: (tried: TriedRotation[]) => void
  onThreads?: (threads: number) => void
  /** Each opener it plays, and its DPS so */
  onOpenerTrying?: (opener: string, dps?: number) => void
}): Promise<SearchOutcome> {
  const own =
    written && mainMember(rotationWords(written, names)) === main
      ? wordsRotationText(rotationWords(written, names))
      : undefined
  const runs = new Map<string, FoundBuilds>()
  const failed = new Set<string>()
  /** Whose Energy Recharge needs no builds met, of those that failed for that… */
  const short = new Map<string, readonly CharacterKey[]>()
  /** …and the most others may need of them (%) */
  const limits = new Map<CharacterKey, number>()
  const checked = new Map<string, FoundRotation>()
  let mine: WrittenRotation | undefined
  let playedWith = source
  let buildMs = buildSeconds * 1000

  /**
   * A tab's builds as a search takes them: with less Energy Recharge than their rotation needs only
   * for the one written, as the KQM tab shows them too, and for others that need no more than it
   */
  const taken = (text: string, found: Awaited<ReturnType<FindBuilds>>) => {
    if (!found || !('short' in found)) return found
    const missed = Object.entries(found.short) as [
      CharacterKey,
      { needs: number; reached: number },
    ][]
    const asWritten = missed.every(
      ([k, { needs }]) => needs <= (mine?.score.er[k] ?? 0) + 1
    )
    if (found.nearest && (text === own || asWritten)) return found.nearest
    short.set(
      text,
      missed.map(([k]) => k)
    )
    for (const [k, { needs, reached }] of missed)
      limits.set(
        k,
        Math.min(
          limits.get(k) ?? Number.POSITIVE_INFINITY,
          Math.max(reached, needs * LESS_ER)
        )
      )
    return undefined
  }
  /** The most Energy Recharge a rotation may need of a member that fell short once */
  const mostEr = (k: CharacterKey) =>
    Math.max(
      limits.get(k) ?? Number.POSITIVE_INFINITY,
      ...[...runs.values()].map((run) => run.next.funded[k] ?? 0)
    )
  /** The members a rotation needs more of than that */
  const outOfReach = ({ er }: RotationScore) =>
    [...limits.keys()].filter((k) => (er[k] ?? 0) > mostEr(k))
  const withinReach = (score: RotationScore) => !outOfReach(score).length
  /** A rotation with fewer Bursts of members short of Energy, if it may have them and has any */
  const eased = (text: string, members: readonly CharacterKey[]) => {
    const steps =
      (!only || only.cadence) &&
      withFewerBursts(rotationWords(text, names), members)
    return steps ? wordsRotationText(steps) : undefined
  }

  /** The tab's builds for a rotation, kept, unless it is `late` first; whether any were found */
  const build = async (text: string, late: () => boolean) => {
    const began = Date.now()
    let abort: (() => void) | undefined
    const timer = setInterval(() => late() && abort?.(), 100)
    const found = await (playedWith?.confirm ?? findBuilds)(
      text,
      late,
      (next) => {
        abort = next
      }
    )
      .catch((error) => {
        if (!late()) console.error(error)
        return undefined
      })
      .finally(() => clearInterval(timer))
    const run = taken(text, found)
    if (!run) {
      if (!late()) failed.add(text)
      return false
    }
    const took = Date.now() - began
    buildMs = buildMs ? (buildMs + took) / 2 : took
    runs.set(text, run)
    return true
  }

  let from: string | undefined
  if (source && own) {
    from = own
    runs.set(own, { dps: source.dps, next: source })
  } else {
    onStage?.({ phase: 'firstBuilds' })
    await pause()
    playedWith = undefined
    const likeliest = only
      ? []
      : startRotations(rotationParts(names, main))
          .slice(0, FIRST_TRIES)
          .map(wordsRotationText)
    for (const first of [...(own ? [own] : []), ...likeliest]) {
      let text: string | undefined = first
      while (text && !from && !isCancelled()) {
        // (nothing can be played without builds: these don't count against its time)
        if (!failed.has(text) && (await build(text, isCancelled))) from = text
        else text = eased(text, short.get(text) ?? [])
      }
    }
  }
  if (!from) {
    if (!isCancelled()) throw new NoFirstBuilds()
    return { found: [], played: 0, ended: 'cancelled' }
  }

  onStarted?.()
  const deadline = Date.now() + seconds * 1000
  const left = () => deadline - Date.now()
  const over = () => isCancelled() || left() <= 0
  const openerMs = openers
    ? Math.max(OPENER_MS, seconds * 1e3 * OPENER_SHARE)
    : 0
  const parts = searchParts(seconds, buildMs / 1000)
  /** The rotation it had builds for first, when it is not yours: listed while none is better */
  let first: FoundRotation | undefined
  let yours: FoundRotation | undefined
  let current: FoundRotation[] = []
  let played = 0
  let ended: RotationSearchResult['ended'] = 'time'
  let opener: FoundOpener | undefined
  let openerKept: KeptOpener | undefined

  const loops = new Map<string, string>()
  /** The loops of rotations: the same one written from another visit is no other rotation */
  const loopsOf = (texts: Iterable<string>) => new Set([...texts].map(loopOf))
  const loopOf = (text: string) => {
    let loop = loops.get(text)
    if (loop === undefined) {
      loop = loopKey(rotationWords(text, names))
      loops.set(text, loop)
    }
    return loop
  }

  const view = (): SearchView => {
    const best = [...checked.values()].sort((a, b) => b.dps - a.dps)
    const had = loopsOf([
      ...(own ? [own] : []),
      ...(first ? [first.text] : []),
      ...checked.keys(),
      ...failed,
    ])
    const others = [
      ...best,
      ...current.filter(
        ({ text, play }) => !had.has(loopOf(text)) && withinReach(play)
      ),
    ]
    const unbeaten = first && others.every(({ dps }) => dps <= first!.dps)
    return { found: unbeaten ? [first!, ...others] : others, yours, played }
  }
  const show = () => onView?.(view())
  /** The best of rotations, of different plans while there are that many */
  const ofPlans = (rotations: readonly FoundRotation[], most: number) =>
    plansFirst(
      rotations.map((r) => r.play),
      most,
      names
    ).map((play) => rotations.find((r) => r.play === play)!)

  /** One found as a next part starts from it: with fewer Bursts where no builds would fund it */
  const within = ({ text, play }: FoundRotation) =>
    eased(text, outOfReach(play)) ?? text

  /** What Energy Recharge costs builds, up to the most a rotation may need */
  const withLimits = (prices: Partial<Record<CharacterKey, ErPrice>>) =>
    Object.fromEntries(
      Object.entries(prices).map(([k, price]) => [
        k,
        limits.has(k as CharacterKey)
          ? {
              ...price,
              cap: Math.min(
                price.cap ?? Number.POSITIVE_INFINITY,
                mostEr(k as CharacterKey)
              ),
            }
          : price,
      ])
    )

  /** The player of `from`'s builds, and that rotation as they play it */
  const playerOf = async (text: string) => {
    const { next: builds, dps } = runs.get(text)!
    playedWith = builds
    onStage?.({ phase: 'starting' })
    const prices = await builds.prices(pause).catch(() => ({}))
    const player = playerWith(
      fight ? { ...builds.setup, fight: true } : builds.setup
    )
    onThreads?.(player.threads())
    const reference = await playedAt(player, text, fight)
    played += CHECKED_OFFSETS.length
    return {
      player,
      prices,
      reference,
      builds,
      /** A play's DPS with builds of its own, about: `text`'s, and what the play gains over it */
      expected: (estimate: number) =>
        reference ? (dps * estimate) / reference.play.estimate : 0,
      release: () => {
        player.release()
        onThreads?.(0)
      },
    }
  }

  for (const [index, { share, builds: wanted }] of parts.entries()) {
    if (over()) break
    const rest = parts.slice(index)
    const with_ = await playerOf(from)
    const { player, prices, reference, builds, expected } = with_
    let search: RotationSearchResult
    try {
      if (!reference) throw new Error('The rotation could not be played.')
      const known: FoundRotation = {
        text: from,
        dps: runs.get(from)!.dps,
        checked: true,
        play: reference.play,
        funded: builds.funded,
      }
      if (from === own) {
        mine ??= { text: own, ...reference }
        yours ??= known
      } else if (!index) first = known
      show()
      onStage?.({ phase: 'search' })
      const forBuilds = Math.min(
        BUILDS_SHARE * left(),
        BUILDS_ROOM * buildMs * total(rest, 'builds')
      )
      const before = played
      /**
       * Those it found, the same objects while nothing about them changes; without those that play
       * out as the one it plays from does
       */
      const foundOf = (plays: readonly RotationCandidate[]) => {
        const had = new Map(current.map((c) => [c.text, c]))
        return plays.flatMap((play): FoundRotation[] => {
          if (play.text !== known.text && samePlay(play, known.play)) return []
          const dps = expected(play.estimate)
          const own = had.get(play.text)
          return own?.dps === dps
            ? [own]
            : [
                {
                  text: play.text,
                  dps,
                  checked: false,
                  play,
                  funded: builds.funded,
                },
              ]
        })
      }
      let shownAt = 0
      let listed: readonly RotationCandidate[] | undefined
      let checking = false
      search = await searchRotations({
        job: {
          members: names,
          main,
          starts: index ? [...new Set([from, ...current.map(within)])] : [from],
          fromKits: !index && !only,
          base: reference.score,
          written: mine,
          only,
          prices: withLimits(prices),
          funded: builds.funded,
          fixedCadence: handSetCadence(builds.setup),
          weapons: heldWeapons(builds.setup),
          constellations: builds.setup.constellations,
        },
        player,
        deadline:
          Date.now() +
          ((left() - forBuilds - openerMs) * share) / total(rest, 'share'),
        objective: fight && ((score) => fight(score)?.dps),
        isCancelled,
        onProgress: (p) => {
          played = before + p.played
          if (p.stage === 'check' && !checking) onStage?.({ phase: 'check' })
          checking = p.stage === 'check'
          const now = Date.now()
          if (now - shownAt < SHOWN_MS) return
          shownAt = now
          if (listed !== p.top) current = foundOf(p.top)
          listed = p.top
          show()
          onTried?.(
            p.recent.map(({ estimate, ...tried }) => ({
              ...tried,
              estimate: estimate && expected(estimate),
            }))
          )
          onThreads?.(player.threads())
        },
      })
      played = before + search.played
      ended = search.ended
      current = foundOf(search.best)
    } finally {
      with_.release()
    }
    const playedFrom = from
    const estimates = current
    /** The estimates as far off as those that have builds of their own by now turned out to be */
    const corrected = () => {
      const became = estimates.flatMap(({ text, dps }) => {
        const run = text !== playedFrom && runs.get(text)
        return run ? [run.dps / dps] : []
      })
      return became.length
        ? estimates.map((r) => ({ ...r, dps: r.dps * average(became) }))
        : estimates
    }
    current = corrected()
    show()
    const isLast = index === parts.length - 1
    const most = Math.max(
      1,
      Math.min(wanted, Math.floor(left() / Math.max(1, buildMs)))
    )
    // (the best few of different plans that builds may fund, as many as there is time for)
    const built: FoundRotation[] = []
    for (let i = 0; built.length < most && i < most + MORE_TRIES; i++) {
      const had = loopsOf([...runs.keys(), ...failed])
      const open = current.filter(
        ({ text, play }) => !had.has(loopOf(text)) && withinReach(play)
      )
      const best = Math.max(
        ...[...runs.values()].map((run) => run.dps),
        open[0]?.dps ?? 0
      )
      const near = open.filter(({ dps }) => dps > best * (1 - BEHIND))
      const rotation = ofPlans([...built, ...near], built.length + 1)[
        built.length
      ]
      // (the best one's at the end are waited for: without them it is only an estimate)
      const late =
        isLast && !built.length && rotation?.dps >= best ? isCancelled : over
      if (!rotation || late()) break
      const { text } = rotation
      onStage?.({
        phase: 'builds',
        done: built.length,
        total: Math.min(most, built.length + near.length),
      })
      if (await build(text, late)) {
        const { dps, time, er } = runs.get(text)!
        built.push(rotation)
        checked.set(text, {
          ...rotation,
          dps,
          checked: true,
          play: {
            ...rotation.play,
            ...(time && { time }),
            er: { ...rotation.play.er, ...er },
          },
        })
        current = corrected()
      }
      show()
    }
    const [top] = [...runs].sort(([, a], [, b]) => b.dps - a.dps)
    from = top[0]
    // (the next part's starts: of different plans, not thirty of one)
    if (!isLast) current = ofPlans(current, CARRIED_ON)
  }

  if (openers && !over()) {
    const with_ = await playerOf(from)
    const { player, prices, reference, builds, expected } = with_
    try {
      if (reference) {
        onStage?.({ phase: 'opener' })
        const cost = erCostOf(prices)
        const worth = (score: RotationScore) =>
          (fight?.(score)?.dps ?? score.dps) - cost(score, reference.score)
        const opened = await searchOpeners({
          text: from,
          opener: builds.setup.opener,
          ...openers,
          members: names,
          score: player.score,
          estimate: worth,
          fits: energyFits(reference.score, 20, builds.funded, erCaps(prices)),
          kinds: only ?? allRotationEdits,
          constellations: builds.setup.constellations,
          deadline: Math.min(deadline, Date.now() + openerMs),
          isCancelled,
          onTrying: (text, score) =>
            onOpenerTrying?.(
              text,
              score && score.dps > 0 ? expected(worth(score)) : undefined
            ),
        }).catch(() => undefined)
        played += opened?.played ?? 0
        if (opened && opened.gain > NO_GAIN)
          opener = {
            text: from,
            opener: opened.best,
            gain: opened.gain,
            counted: opened.bestCounted,
            turnsCounted: opened.bestCounted && !openers.counted,
          }
        else if (opened)
          openerKept = { counted: openers.counted, played: opened.played }
      }
    } finally {
      with_.release()
    }
  }
  return {
    ...view(),
    ended: isCancelled() ? 'cancelled' : ended,
    ...(opener && { opener }),
    ...(openerKept && { openerKept }),
  }
}

/** A rotation played at every swap time a search checks: its average, and all it warns of */
async function playedAt(
  player: RotationSearchPlayer,
  text: string,
  fight: ((score: RotationScore) => FightScore | undefined) | undefined
) {
  const plays = await Promise.all(
    CHECKED_OFFSETS.map((swapOffset) =>
      player.play({ text, swapOffset, samples: 1 })
    )
  )
  const [score] = plays
  if (!score || !(score.dps > 0)) return undefined
  const good = plays.flatMap((s) => (s && s.dps > 0 ? [s] : []))
  const worth = (s: RotationScore) => fight?.(s)?.dps ?? s.dps
  return {
    score: fight ? { ...score, objective: fight(score)?.dps } : score,
    warnings: [...new Set(good.flatMap((s) => s.warnings))],
    play: { ...score, text, estimate: average(good.map(worth)) },
  }
}
