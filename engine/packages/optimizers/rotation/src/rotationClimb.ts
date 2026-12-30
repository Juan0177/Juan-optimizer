import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { RotationMove, RotationScore } from './rotationCandidate'
import type { Line, Move, Node, PlayedRotation } from './rotationClimbNodes'
import {
  average,
  gainOver,
  LOST,
  newLine,
  worthOf,
} from './rotationClimbNodes'
import type { ClimbRules, ClimbStart } from './rotationClimbRules'
import type { RankedLine } from './rotationClimbTurns'
import { linesInTurn } from './rotationClimbTurns'
import { rotationPlan } from './rotationDiversity'
import { keepsPlayable } from './rotationEdits'
import { CLIMB, expectedGain, Promises, SortGains } from './rotationGains'
import { loopKey, setupFirst } from './rotationLoop'
import { mergeRotations, withVisitOf } from './rotationMerge'
import { withTurnOf } from './rotationPartMoves'
import { mainCombo, oneVisitEach } from './rotationStarts'
import { wrappedVisits } from './rotationWriting'

/*
 * Which rotation a search plays next. It climbs from several starts at once, each play one change
 * away from a rotation it knows, the change that promises most: what a change did to one rotation it
 * does about as well to the ones that come of it, so little is played twice, and what works alone
 * is tried together. A rotation better than the best is played at other swap times too before it
 * counts: one that wins by a frame is luck.
 */

/**
 * The swap times a rotation is checked at, frames off the tab's own: the first `CLIMBED` before it
 * is climbed from, the rest before it is given out
 */
export const CHECKED_OFFSETS: readonly number[] = [0, -4, 4, -2, 2]
const CLIMBED = 3

/** A rotation to play, its swaps `swapOffset` frames longer than the tab's */
export interface ClimbPlay {
  text: string
  swapOffset: number
  /** One played before, at another swap time */
  check?: true
  /** The DPS it is of no use below (`ClimbRules.least`) */
  least?: number
}

/** What a climb found out that holds with other builds too, more or less */
export interface Learned {
  /** What the rotations it played are worth, at most where a play ended early… */
  values: ReadonlyMap<string, number>
  /** …and those not to be kept */
  lost: ReadonlySet<string>
  sorts: SortGains
  promises: Promises
  /** The plays spent on each shape */
  spent: ReadonlyMap<number, number>
}

/** A text's place in an order that has nothing to do with what it says */
function shuffled(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash ^ (hash >>> 15)) >>> 0
}

/** A gain below this share of the DPS is none */
const NONE = 1e-5
/** Changes that gain less than this are not all put together */
const GOOD = 5e-4
/** The best changes put together one after another */
const MOST_TOGETHER = 14
/** A change known elsewhere is tried though no move makes it here, unless it lost more than this */
const WORTH_CARRYING = -0.02
/** …and what was carried over twice is surer by no more than this */
const VAGUE = 0.06
/** Sorts of changes that play a whole visit another way */
const WHOLE = /^(turn|visit|lead|combo)$/
/** Rotations whose changes are kept (each has several hundred) */
const OPEN_KEPT = 48

/**
 * A climb from several starts: `next` gives the rotation to play next (none while it waits for
 * plays given out, or when nothing promises anything any more), `add` takes what came of one: the
 * same plays in the same order lead to the same climb
 */
export class RotationClimb {
  played = 0
  /** The best rotation of all */
  leader: Node | undefined
  private readonly rules: ClimbRules
  private readonly nodes = new Map<string, Node>()
  /** The best of each loop, whichever visit it was played from (`loopKey`) */
  private readonly loops = new Map<string, Node>()
  private readonly pending = new Map<
    string,
    { steps: readonly RotationWordStep[]; line: Line; from?: Node; move?: Move }
  >()
  private readonly lines: Line[] = []
  private readonly checked: Node[] = []
  private readonly open: Node[] = []
  private readonly combined = new Set<string>()
  /** Rotations that can't be kept, and the most those are worth whose plays ended early */
  private readonly lost: Set<string>
  private readonly low = new Map<string, number>()
  private readonly sorts: SortGains
  private readonly promises: Promises
  /** What rotations are worth with the builds of the climb it goes on from */
  private readonly before: Learned['values']
  /** The plays spent on each shape… */
  private readonly spent: Map<number, number>
  /** …and what its best was worth when it was last played in others (`reshape`) */
  private readonly reshaped = new Map<number, number>()
  private least = CLIMB.least
  private given = 0
  /** Plays when the best rotation of all last got better */
  private risen = 0
  /** Checks to play next… */
  private queue: ClimbPlay[] = []
  /** …and the starts not played yet, the likeliest first */
  private readonly starts: ClimbPlay[] = []

  constructor(
    rules: ClimbRules,
    starts: readonly ClimbStart[],
    /** Of the climb it goes on from */
    learned?: Learned
  ) {
    this.rules = rules
    this.before = learned?.values ?? new Map()
    this.lost = new Set(learned?.lost)
    this.sorts = learned?.sorts ?? new SortGains()
    this.promises = learned?.promises ?? new Promises()
    this.spent = new Map(
      [...(learned?.spent ?? [])].map(([shape, plays]) => [
        shape,
        plays * CLIMB.shapeKept,
      ])
    )
    const [first, ...others] = starts
    if (!first) return
    this.start(first)
    for (const steps of this.inOtherShapes(first[0])) this.start([steps])
    for (const ways of others) this.start(ways)
  }

  /** What a climb that goes on from this one with other builds may know */
  learned(): Learned {
    const { nodes, before, low, sorts, promises, spent } = this
    const more = [...nodes.values()].flatMap(({ text, value }) => {
      const was = before.get(text)
      return was ? [value / was] : []
    })
    // (what it has not played again is worth more by as much as what it has)
    const values = new Map(
      more.length
        ? [...before].map(([text, was]) => [text, was * average(more)])
        : []
    )
    for (const { text, value } of nodes.values()) values.set(text, value)
    // (too far behind with these builds, one may lead with others)
    for (const [text, most] of low) values.set(text, most)
    const lost = new Set([...this.lost].filter((text) => !low.has(text)))
    return { values, lost, sorts, promises, spent }
  }

  private start(ways: ClimbStart) {
    const line = newLine()
    for (const steps of ways) {
      const text = wordsRotationText(steps)
      if (this.pending.has(text)) continue
      this.pending.set(text, {
        steps: rotationWords(text, this.rules.members),
        line,
      })
      this.starts.push({ text, swapOffset: 0 })
    }
    this.lines.push(line)
  }

  /** The best rotations so far, best first */
  best(count = Number.POSITIVE_INFINITY): PlayedRotation[] {
    const climbed = this.lines.flatMap(({ best }) => best ?? [])
    return [...new Set([...this.checked, ...climbed])]
      .filter((node) => node.kept)
      .sort((a, b) => b.value - a.value)
      .slice(0, count)
  }

  /** The plays that check rotations at every swap time, before they are given out */
  checksOf(rotations: readonly PlayedRotation[]): ClimbPlay[] {
    return rotations.flatMap(({ text }) => {
      const values = this.nodes.get(text)?.values
      return CHECKED_OFFSETS.filter(
        (offset) => values && !values.has(offset)
      ).map((swapOffset) => ({ text, swapOffset, check: true }))
    })
  }

  /** The rotation to play next */
  next(): ClimbPlay | undefined {
    for (;;) {
      const play =
        this.queue.shift() ??
        (this.startIsDue() ? this.starts.shift() : undefined) ??
        this.nextChange() ??
        this.starts.shift()
      if (play) {
        this.given++
        return play
      }
      // (what is out may still open something up)
      const least = this.given > this.played ? undefined : this.lowered()
      if (least === undefined) return undefined
      this.least = least
      for (const node of this.nodes.values()) node.spent = undefined
    }
  }

  /** Whether a start comes before the next change: the best one is seldom among the last */
  private startIsDue(): boolean {
    const { startsFirst, startEvery } = CLIMB
    return this.given < startsFirst || this.given % startEvery === 0
  }

  /** What a change has to promise once none promises that much any more; undefined: it is over */
  private lowered(): number | undefined {
    if (this.least > CLIMB.least / 32) return this.least / 2
    return this.least && this.rules.exhaustive ? 0 : undefined
  }

  private nextChange(): ClimbPlay | undefined {
    const { played, risen, spent } = this
    for (const line of linesInTurn(this.ranked(), { played, risen, spent })) {
      const { shape = 0 } = line.best ?? {}
      const play = this.nextOf(line)
      if (!play) continue
      line.plays++
      spent.set(shape, (spent.get(shape) ?? 0) + 1)
      return play
    }
    return undefined
  }

  /** The starts by what came of them, best first: what one lacks Energy for is soon mended */
  private ranked(): RankedLine[] {
    return this.lines
      .flatMap((line) => {
        if (!line.best) return []
        const short = this.rules.short?.(line.best.score) ?? 0
        const mended = Math.exp(
          (CLIMB.mended * short) / (1 + line.best.tries / CLIMB.settled)
        )
        return [{ line, value: line.best.value * mended }]
      })
      .sort((a, b) => b.value - a.value)
  }

  /** The best start of a shape */
  private lineOf(shape: number): Line | undefined {
    return this.ranked().find(({ line }) => line.best!.shape === shape)?.line
  }

  /**
   * The line a rotation is climbed from in: that of its shape where it is the best of that but not of
   * its own line, which has another (a new one for a shape without)
   */
  private homeOf({ shape, value }: Node, line: Line): Line {
    const { best } = line
    if (!best || best.shape === shape || value > best.value) return line
    const own = this.lineOf(shape)
    if (own) return value > own.best!.value ? own : line
    if (value < this.ranked()[0].value * (1 - CLIMB.reach)) return line
    const next = newLine()
    this.lines.push(next)
    return next
  }

  private shapeOf(steps: readonly RotationWordStep[]) {
    return this.rules.shapes?.of(steps) ?? 0
  }

  private inOtherShapes(
    steps: readonly RotationWordStep[],
    score?: RotationScore
  ) {
    const { shapes, allowed } = this.rules
    return shapes?.others(steps, score).filter((own) => allowed(own)) ?? []
  }

  /** Plays the best of a shape in the others: what it gained they may too */
  private reshape({ steps, shape, value, offset, score }: Node) {
    const last = this.reshaped.get(shape) ?? 0
    if (value < last * (1 + CLIMB.sure)) return
    this.reshaped.set(shape, value)
    for (const next of this.inOtherShapes(steps, score)) {
      const text = wordsRotationText(next)
      if (this.isKnown(text)) continue
      const line = this.lineOf(this.shapeOf(next))
      if (!line) this.start([next])
      else {
        const own = rotationWords(text, this.rules.members)
        this.pending.set(text, { steps: own, line })
        this.queue.push({ text, swapOffset: offset })
      }
    }
  }

  private isKnown(text: string) {
    return this.nodes.has(text) || this.pending.has(text) || this.lost.has(text)
  }

  /** Takes a play; what it is worth, if it can be kept */
  add(
    { text, swapOffset }: ClimbPlay,
    score: RotationScore | undefined
  ): number | undefined {
    this.played++
    const had = this.nodes.get(text)
    if (had) return this.addCheck(had, swapOffset, score)
    const asked = this.pending.get(text)
    if (!asked) return undefined
    this.pending.delete(text)
    const { steps, line, from, move } = asked
    const value =
      score && score.dps > 0 && !score.low
        ? this.rules.value(score, steps, false)
        : undefined
    if (!score || value === undefined) {
      if (move && from) this.learn(move, LOST)
      this.lost.add(text)
      if (score?.low && from) this.low.set(text, from.value * (1 - CLIMB.reach))
      return undefined
    }
    const { main } = this.rules
    const node: Node = {
      text,
      steps,
      value,
      checked: false,
      score,
      plan: `${rotationPlan(setupFirst(steps, main))}|${mainCombo(steps, main)}`,
      shape: this.shapeOf(steps),
      line,
      from,
      move,
      kept: true,
      values: new Map([[swapOffset, value]]),
      scores: new Map([[swapOffset, score]]),
      offset: swapOffset,
      asked: [],
      tries: 0,
    }
    this.nodes.set(text, node)
    node.value = worthOf(node)
    const loop = loopKey(steps)
    if (node.value > (this.loops.get(loop)?.value ?? 0))
      this.loops.set(loop, node)
    if (move && from) this.learn(move, gainOver(node, from))
    const home = this.homeOf(node, line)
    node.line = home
    this.keepPlan(node)
    if (!home.best || node.value > home.best.value * (1 + CLIMB.sure))
      this.climbFrom(node)
    else if (node.value > home.best.value * (1 + CLIMB.check))
      home.found.push(node)
    if (from && (from === line.best || from === line.best?.from))
      this.combine(from)
    return node.value
  }

  private nextOf(line: Line): ClimbPlay | undefined {
    const { best } = line
    if (!best) return undefined
    if (best.tries >= CLIMB.settled) {
      const better = this.betterOf(line)
      const next = better ?? (best.checked ? undefined : best)
      if (next && !next.asked.length) {
        this.check(next)
        return this.queue.shift()
      }
    }
    const move = this.promising(best, this.least / CLIMB.own)
    const looks = line.turn++ % CLIMB.others === CLIMB.others - 1
    return (
      ((looks || !move) && this.lookElsewhere(line)) ||
      (move && this.take(best, move))
    )
  }

  /** The best of what a line found since its best, if it is better */
  private betterOf(line: Line): Node | undefined {
    const least = line.best!.value * (1 + CLIMB.check)
    line.found = line.found
      .filter((node) => node.kept && !node.checked && node.value > least)
      .sort((a, b) => b.value - a.value)
    return line.found[0]
  }

  /** A line goes on from a better rotation */
  private climbFrom(node: Node) {
    const { line } = node
    line.best = node
    if (this.lineOf(node.shape) === line) this.reshape(node)
    const best = this.ranked()
      .map(({ line }) => line)
      .filter(({ best }) => best!.shape === node.shape)
      .slice(0, CLIMB.crossed)
    if (!best.includes(line)) return
    for (const other of best)
      if (other !== line) {
        this.cross(node, other.best!)
        this.cross(other.best!, node)
      }
  }

  /** A rotation with the main DPS's turn of another start's, as a change of it */
  private cross(node: Node, other: Node) {
    const moves = this.movesOf(node)
    for (const turned of withTurnOf(node.steps, other.steps, this.rules.main)) {
      const steps = wrappedVisits(oneVisitEach(turned), node.steps)
      const text = wordsRotationText(steps)
      const key = `${node.text}|${text}`
      if (text === node.text || this.combined.has(key)) continue
      this.combined.add(key)
      if (this.isAllowed(steps, node))
        moves.push({ steps, sort: 'crossed', text, known: false })
    }
  }

  /** Whether a rotation put together of others' changes may be played as a change of `from` */
  private isAllowed(steps: readonly RotationWordStep[], from: Node): boolean {
    return this.rules.allowed(steps) && keepsPlayable(from.steps, steps)
  }

  /** A play from another plan of the line's: the best one's may be at its end, or lead less far */
  private lookElsewhere(line: Line): ClimbPlay | undefined {
    const best = line.best!
    for (;;) {
      let chosen: Node | undefined
      let most = Number.NEGATIVE_INFINITY
      for (const node of line.plans.values()) {
        if (
          node === best ||
          node.spent ||
          node.asked.length ||
          node.value < best.value * (1 - CLIMB.reach)
        )
          continue
        const looked = line.looked.get(node.plan) ?? 0
        const standing = node.value / best.value - CLIMB.tired * looked
        if (standing > most) {
          most = standing
          chosen = node
        }
      }
      if (!chosen) return undefined
      if (!chosen.checked) {
        this.check(chosen)
        return this.queue.shift()
      }
      const move = this.promising(chosen)
      if (move) {
        line.looked.set(chosen.plan, (line.looked.get(chosen.plan) ?? 0) + 1)
        return this.take(chosen, move)
      }
      chosen.spent = true
    }
  }

  private take(from: Node, move: Move): ClimbPlay {
    const { steps, text } = move
    this.pending.set(text, { steps, line: from.line, from, move })
    from.tries++
    const least = this.rules.least?.(from.value)
    return {
      text,
      swapOffset: from.offset,
      ...(least !== undefined && { least }),
    }
  }

  /** The change of a rotation that promises most, if any promises more than `least` */
  private promising(node: Node, least = this.least): Move | undefined {
    for (;;) {
      const move = this.mostPromising(node, least)
      if (!move || !this.isTwin(node, move)) return move
    }
  }

  /** Whether a change makes a loop played before, found just now: it gains about what that did */
  private isTwin(node: Node, move: Move): boolean {
    if (move.how === 'twin') return false
    const twin = this.loops.get(loopKey(move.steps))
    if (!twin?.kept) return false
    move.how = 'twin'
    move.gain = gainOver(twin, node)
    move.spread = CLIMB.twin
    return true
  }

  private mostPromising(node: Node, least: number): Move | undefined {
    let top: Move | undefined
    let most = least
    const kept = {
      carried: this.promises.kept('carried'),
      before: this.promises.kept('before'),
      together: this.promises.kept('together'),
      twin: this.promises.kept('twin'),
    }
    for (const move of this.movesOf(node)) {
      if (move.known || this.pending.has(move.text)) continue
      if (this.lost.has(move.text)) {
        move.known = true
        move.gain = LOST
        continue
      }
      const seen = this.nodes.get(move.text)
      if (seen) {
        move.known = true
        move.gain = gainOver(seen, node)
        continue
      }
      const worth = move.how
        ? this.promiseOf(move) * kept[move.how]
        : this.sorts.of(move)
      if (worth > most) {
        most = worth
        top = move
      }
    }
    return top
  }

  /** What a change known from elsewhere promises, losses counted as 0 */
  private promiseOf({ gain = 0, spread = VAGUE, how }: Move) {
    // (how far off changes put together are, the team tells: one hit may move everything after it)
    const off = how === 'together' ? this.promises.off(how) : 0
    return expectedGain(gain, Math.max(spread, off))
  }

  private learn(move: Move, gain: number) {
    // (a change carried over or put together was not picked for its sort)
    if (move.how)
      this.promises.add(move.how, this.promiseOf(move), move.gain ?? 0, gain)
    else this.sorts.add(move, gain)
    move.known = true
    move.gain = gain
  }

  /** A rotation's changes, with what is known of them from the rotations it comes of */
  private movesOf(node: Node): Move[] {
    if (node.moves) return node.moves
    const carried = new Map<
      string,
      RotationMove & { gain: number; spread: number }
    >()
    for (const source of new Set([
      node.line.best,
      node.from,
      this.leader,
      this.rules.shapes && this.lineOf(node.shape)?.best,
    ])) {
      if (!source?.moves || source === node) continue
      const far = source.line === node.line ? 1 : CLIMB.far
      for (const move of source.moves) {
        if (move.gain === undefined) continue
        let gain = move.gain
        let steps = mergeRotations(source.steps, node.steps, move.steps)
        if (!steps && WHOLE.test(move.sort)) {
          // (another visit in place of one changed since: what that gained is lost again)
          steps = withVisitOf(source.steps, node.steps, move.steps)
          gain = (1 + gain) / Math.max(1, node.value / source.value) - 1
        }
        if (!steps) continue
        steps = wrappedVisits(oneVisitEach(steps), node.steps)
        const text = wordsRotationText(steps)
        if (carried.has(text) || !keepsPlayable(node.steps, steps)) continue
        carried.set(text, {
          steps,
          sort: move.sort,
          place: move.place,
          gain,
          spread: move.known
            ? far * (CLIMB.carriedSpread + CLIMB.carriedShare * Math.abs(gain))
            : Math.min(VAGUE, far * (move.spread ?? VAGUE) * 1.15),
        })
      }
    }
    const moves = new Map<string, Move>()
    const add = (move: RotationMove, text: string) => {
      if (text === node.text || moves.has(text)) return
      const known = carried.get(text)
      moves.set(text, {
        ...move,
        text,
        known: false,
        ...(known && {
          gain: known.gain,
          spread: known.spread,
          how: 'carried',
        }),
        ...this.gainedBefore(node.text, text),
      })
    }
    for (const move of this.rules.moves(node.steps, node.score)) {
      const once = oneVisitEach(move.steps)
      if (
        !this.rules.allowed(once) ||
        !(once === move.steps || keepsPlayable(node.steps, once))
      )
        continue
      const steps = wrappedVisits(once, node.steps)
      add({ ...move, steps }, wordsRotationText(steps))
    }
    for (const [text, { steps, sort, place, gain }] of carried)
      if (gain > WORTH_CARRYING && this.rules.allowed(steps))
        add({ steps, sort, place }, text)
    // (in no order of its own: a sort's first few plays stand for all of it)
    const all = [...moves.values()]
      .map((move) => ({ move, at: shuffled(move.text) }))
      .sort((a, b) => a.at - b.at)
      .map(({ move }) => move)
    if (this.open.length >= OPEN_KEPT) {
      const at = this.open.findIndex(
        (own) => own !== own.line.best && own !== own.line.best?.from
      )
      if (at >= 0) this.open.splice(at, 1)[0].moves = undefined
    }
    this.open.push(node)
    node.moves = all
    return all
  }

  /** What a change did with the builds of the climb it goes on from */
  private gainedBefore(
    from: string,
    to: string
  ): Pick<Move, 'gain' | 'spread' | 'how'> | undefined {
    const [was, came] = [from, to].map((text) => this.before.get(text))
    if (!was || !came) return undefined
    const gain = came / was - 1
    const spread = CLIMB.carriedSpread + CLIMB.carriedShare * Math.abs(gain)
    return { gain, spread, how: 'before' }
  }

  /** A rotation's known good changes put together one after another, as changes of it */
  private combine(node: Node) {
    if (!node.moves) return
    const [best, ...good] = node.moves
      .filter((move) => (move.gain ?? LOST) > GOOD)
      .sort((a, b) => b.gain! - a.gain!)
      .slice(0, MOST_TOGETHER)
    if (!best) return
    let all: readonly RotationWordStep[] = best.steps
    let alone = best.gain!
    let count = 1
    for (const move of good) {
      const merged = mergeRotations(node.steps, all, move.steps)
      const steps = merged && wrappedVisits(oneVisitEach(merged), node.steps)
      if (!steps || !this.isAllowed(steps, node)) continue
      all = steps
      alone += move.gain!
      count++
      const text = wordsRotationText(steps)
      const key = `${node.text}|${text}`
      if (this.combined.has(key)) continue
      this.combined.add(key)
      if (this.isKnown(text)) continue
      node.moves.push({
        steps,
        sort: 'together',
        text,
        known: false,
        gain: alone * CLIMB.together,
        spread: CLIMB.carriedSpread * Math.sqrt(count) + 0.3 * alone,
        how: 'together',
      })
    }
  }

  /** Has a rotation played at the swap times it has to be before it is climbed from */
  private check(node: Node) {
    node.asked = CHECKED_OFFSETS.slice(0, CLIMBED).filter(
      (offset) => !node.values.has(offset)
    )
    for (const swapOffset of node.asked)
      this.queue.push({ text: node.text, swapOffset, check: true })
  }

  private addCheck(
    node: Node,
    offset: number,
    score: RotationScore | undefined
  ): number | undefined {
    if (!node.kept) return undefined
    const { line } = node
    node.asked = node.asked.filter((o) => o !== offset)
    const value =
      score && score.dps > 0
        ? this.rules.value(score, node.steps, true)
        : undefined
    if (!score || value === undefined) {
      this.drop(node)
      return undefined
    }
    node.values.set(offset, value)
    node.scores.set(offset, score)
    node.value = worthOf(node)
    if (node.asked.length || node.values.size < CLIMBED) return node.value
    if (!node.checked) this.checked.push(node)
    node.checked = true
    node.value = average([...node.values.values()])
    // (its changes are played where it plays closest to its average)
    node.offset = [...node.values.keys()].sort(
      (a, b) =>
        Math.abs(node.values.get(a)! - node.value) -
        Math.abs(node.values.get(b)! - node.value)
    )[0]
    node.score = node.scores.get(node.offset)!
    if (node.move && node.from) node.move.gain = gainOver(node, node.from)
    this.pickPlan(node)
    if (line.best === node) line.best = this.bestOf(line)
    else if (!line.best || node.value > line.best.value * (1 + NONE))
      this.climbFrom(node)
    if (node.value > (this.leader?.value ?? 0) * (1 + CLIMB.rise))
      this.risen = this.played
    if (!this.leader?.kept || node.value > this.leader.value * (1 + NONE))
      this.leader = node
    return node.value
  }

  /** The best of a line's rotations that were checked, or climbed from without */
  private bestOf(line: Line): Node | undefined {
    let best: Node | undefined
    for (const node of this.nodes.values())
      if (
        node.line === line &&
        (node.checked || node.tries) &&
        (!best || node.value > best.value)
      )
        best = node
    return best
  }

  /** A rotation that fails at another swap time: not to be kept after all */
  private drop(node: Node) {
    node.kept = false
    node.asked = []
    this.nodes.delete(node.text)
    this.lost.add(node.text)
    this.queue = this.queue.filter((play) => play.text !== node.text)
    if (node.move) node.move.gain = LOST
    this.pickPlan(node)
    if (node.line.best === node) node.line.best = this.bestOf(node.line)
  }

  private keepPlan(node: Node) {
    const { plans } = node.line
    const own = plans.get(node.plan)
    if (!own || own.value < node.value) plans.set(node.plan, node)
  }

  /** The best of a rotation's plan again, once its own value has changed */
  private pickPlan({ line, plan }: Node) {
    line.plans.delete(plan)
    for (const other of this.nodes.values())
      if (other.line === line && other.plan === plan) this.keepPlan(other)
  }
}
