import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate, RotationScore } from './rotationCandidate'
import { samePlay } from './rotationCandidate'
import type { ClimbPlay, Learned } from './rotationClimb'
import { RotationClimb } from './rotationClimb'
import type { PlayedRotation } from './rotationClimbNodes'
import { burstModeOf, planKey } from './rotationDiversity'
import { loopKey } from './rotationLoop'
import type { RotationSearchJob } from './rotationRules'
import { searchRules } from './rotationRules'
import { SetupFirst } from './rotationSetupFirst'
import type { RotationWorth } from './rotationWorth'

/** The best rotations a search reports, at most so many of one plan (who plays when, Bursts) */
const SHOWN = 30
const OF_ONE_PLAN = 3
/** …and those of them it checks at every swap time before it ends */
const CHECKED = 8

/** What a climb is told: which of the plays it gave out are back, and what they came to */
export interface ClimbTurn {
  played: { play: ClimbPlay; score?: RotationScore }[]
  /** No more changes: only the plays that check its best rotations */
  last?: boolean
  /** The best rotations are wanted */
  best?: boolean
  /** How many plays to keep out at once from now on */
  line?: number
}

/** What it answers */
export interface ClimbAnswer {
  /** What to play next: as many as keep `line` plays out at once, fewer when nothing promises more */
  plays: ClimbPlay[]
  /** What each play told is worth; undefined: not to be kept */
  values: (number | undefined)[]
  best?: RotationCandidate[]
}

/** A climb as its search talks to it, turn by turn: plain data both ways, so it can be a worker's */
export class ClimbSession {
  private readonly climb: RotationClimb
  private readonly worth: RotationWorth
  private line: number
  private readonly main: CharacterKey
  /** Only the rotation written is changed: its plan mostly stays the same */
  private readonly onePlan: boolean
  private readonly keys = new WeakMap<
    PlayedRotation['steps'],
    { loop: string; plan: string; bursts: string }
  >()
  /** Its best rotations written from their setup; a rotation written before keeps its start */
  private readonly setupFirst?: SetupFirst
  private out = 0
  private checks: ClimbPlay[] = []
  /** The best were checked: what is played now is them written from their setup */
  private ending = false

  constructor(job: RotationSearchJob, line: number, learned?: Learned) {
    const { rules, worth, starts } = searchRules(job)
    this.climb = new RotationClimb(rules, starts, learned)
    this.worth = worth
    this.line = line
    this.main = job.main
    this.onePlan = !!job.only
    if (!job.written) this.setupFirst = new SetupFirst(rules)
  }

  turn({ played, last, best, line }: ClimbTurn): ClimbAnswer {
    if (line !== undefined) this.line = line
    const plays: ClimbPlay[] = []
    const fill = () => {
      while (this.out < this.line) {
        const play = last ? this.nextCheck() : this.climb.next()
        if (!play) return
        this.out++
        plays.push(play)
      }
    }
    const values = played.map(({ play, score }) => {
      this.out--
      const value = this.take(play, score)
      fill()
      return value
    })
    fill()
    return { plays, values, ...(best && { best: this.best() }) }
  }

  /** What a climb that goes on from it may know (`RotationClimb.learned`) */
  learned() {
    return this.climb.learned()
  }

  private take(play: ClimbPlay, score: RotationScore | undefined) {
    if (!this.ending) return this.climb.add(play, score)
    this.setupFirst?.add(play, score)
    return undefined
  }

  /** The next play that checks one of the best, once the ones before are back */
  private nextCheck(): ClimbPlay | undefined {
    if (!this.checks.length && !this.out && !this.ending) {
      this.checks = this.climb.checksOf(this.picked(CHECKED))
      if (!this.checks.length) {
        this.ending = true
        this.checks = this.setupFirst?.plays(this.picked(CHECKED)) ?? []
      }
    }
    return this.checks.shift()
  }

  private readonly funded = ({ score }: PlayedRotation) =>
    !Object.keys(this.worth.short(score)).length

  /**
   * The best rotations that builds can fund, best first: each loop once, and of those that play out
   * the same the one with the fewest words; of different plans
   */
  private picked(most: number): PlayedRotation[] {
    const loops = new Set<string>()
    const plans = new Map<string, number>()
    const plays: Pick<RotationCandidate, 'time' | 'estimate'>[] = []
    const picked: PlayedRotation[] = []
    for (const rotation of this.climb.best()) {
      if (picked.length >= most) break
      if (!this.funded(rotation)) continue
      const { loop, plan } = this.keysOf(rotation)
      const count = plans.get(plan) ?? 0
      if (loops.has(loop) || (!this.onePlan && count >= OF_ONE_PLAN)) continue
      loops.add(loop)
      const play = {
        time: rotation.score.time,
        estimate: this.estimateOf(rotation),
      }
      if (plays.some((other) => samePlay(other, play))) continue
      plays.push(play)
      plans.set(plan, count + 1)
      const own = this.setupFirst?.of(rotation)
      picked.push(own && this.funded(own) ? own : rotation)
    }
    return picked.sort((a, b) => b.value - a.value)
  }

  /** Its loop and its plan, whichever visit it is written from */
  private keysOf({ steps }: PlayedRotation) {
    let own = this.keys.get(steps)
    if (!own) {
      own = {
        loop: loopKey(steps),
        plan: planKey(steps, this.main),
        bursts: burstModeOf(steps, this.main),
      }
      this.keys.set(steps, own)
    }
    return own
  }

  /** …and the best of each way the main DPS may use its Burst, however far behind */
  private best(): RotationCandidate[] {
    const picked = this.picked(SHOWN)
    const seen = new Set(picked.map((own) => this.keysOf(own).bursts))
    for (const own of this.climb.best()) {
      if (seen.has(this.keysOf(own).bursts) || !this.funded(own)) continue
      seen.add(this.keysOf(own).bursts)
      picked.push(own)
    }
    return picked.map((rotation) => ({
      ...rotation.score,
      text: rotation.text,
      estimate: this.estimateOf(rotation),
    }))
  }

  /** Its DPS over its swap times, without what its visits and words cost */
  private estimateOf({ value, score, steps }: PlayedRotation) {
    const own = this.worth.of(score, steps)
    return own > 0 ? (value * this.worth.dps(score)) / own : 0
  }
}
