import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationCandidate, RotationScore } from './rotationCandidate'
import type { ClimbPlay } from './rotationClimb'
import { CHECKED_OFFSETS, RotationClimb } from './rotationClimb'
import type { ClimbRules } from './rotationClimbRules'
import type { ClimbAnswer, ClimbTurn } from './rotationClimbSession'
import {
  allRotationEdits,
  keepsPlayable,
  rotationEdits,
  rotationVocabulary,
} from './rotationEdits'
import type { FightStart } from './rotationFirst'
import {
  firstRotationLike,
  firstRotationStarts,
  isSkillSetup,
  learningCost,
  withoutLoopBack,
} from './rotationFirst'
import { moveSort } from './rotationMoves'
import { partMoves } from './rotationPartMoves'
import type { ErPrice } from './rotationSearchEr'
import { rotationParts } from './rotationStarts'
import { rotationWorth } from './rotationWorth'

/** What a search for a rotation's first round works with: plain data, so a worker gets it as is */
export interface FirstRotationJob {
  members: RotationMember[]
  main: CharacterKey
  /** The rotation it is played before */
  text: string
  start: FightStart
  /** A play of the rotation with the builds `prices` and `funded` are of */
  base: RotationScore
  /** First rotations it starts from too: the player's own, which they know already */
  given?: string[]
  /** With no Energy, another rotation and the first one it begins best with: it tries the like */
  like?: { text: string; opener: string }
  /** It tries what it starts from, alone and put together: enough to tell a rotation from others */
  quick?: boolean
  prices?: Partial<Record<CharacterKey, ErPrice>>
  funded?: Partial<Record<CharacterKey, number>>
  weapons?: Partial<Record<CharacterKey, string>>
  constellations?: Partial<Record<CharacterKey, number>>
}

/** A Burst played with too little Energy, whatever the builds, costs it this share */
const WAITING = 0.1
/** Words it may have beyond the rotation's own */
const MORE_WORDS = 6
/** The best few are played at every swap time at the end (`CHECKED_OFFSETS`), so none wins by a frame */
const FINAL = 3

interface Tried {
  /** What it is worth at each swap time */
  values: Map<number, number>
  score: RotationScore
}

const average = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

const wordsIn = (steps: readonly RotationWordStep[]) =>
  steps.reduce((sum, s) => sum + s.words.length, 0)

/**
 * The search for a rotation's first round, turn by turn like a rotation's own climb: its plays'
 * texts are openers, an empty one the rotation with none
 */
export class FirstRotationSession {
  private readonly climb: RotationClimb
  private readonly members: readonly RotationMember[]
  private readonly loop: RotationWordStep[]
  private readonly value: ClimbRules['value']
  private readonly tried = new Map<string, Tried>()
  private line: number
  private out = 0
  private readonly first: ClimbPlay[]
  /** The best few, and what they still have to play at the end */
  private finals?: { texts: ReadonlySet<string>; plays: ClimbPlay[] }

  constructor(job: FirstRotationJob, line: number) {
    const { members, main, text, start, base, given, like, prices, funded } =
      job
    this.line = line
    this.members = members
    this.loop = rotationWords(text, members)
    const parts = rotationParts(members, main, job.constellations)
    const vocabulary = rotationVocabulary(this.loop, job.constellations, {
      weapons: job.weapons,
      fieldShare: { [main]: 1 },
    })
    const kinds = { ...allRotationEdits, cadence: false }
    const worth = rotationWorth(base, { prices, funded, needs: base.er })
    const known = new Set(base.warnings)
    const most = wordsIn(this.loop) + MORE_WORDS
    // (before a fight with its Energy, counted at its pace: what is set up, nothing more)
    const setupOnly = !start.counted && !start.zeroEnergy
    const learned = new Set(
      given?.map((own) =>
        wordsRotationText(withoutLoopBack(rotationWords(own, members)))
      )
    )
    const cost = (steps: readonly RotationWordStep[]) =>
      learned.has(wordsRotationText(steps)) ? 0 : learningCost(steps, this.loop)
    this.value = (score, steps) =>
      score.warnings.every((w) => known.has(w))
        ? worth.dps(score) *
          (1 - cost(steps)) *
          (1 - WAITING) ** (score.waiting?.length ?? 0)
        : undefined
    const allowed = (steps: readonly RotationWordStep[]) =>
      steps.some((s) => s.words.length) &&
      (setupOnly ? isSkillSetup(steps) : wordsIn(steps) <= most)
    const words = (own: string) => rotationWords(own, members)
    const alike =
      like && firstRotationLike(this.loop, words(like.text), words(like.opener))
    this.climb = new RotationClimb(
      {
        members,
        main,
        allowed,
        value: this.value,
        short: (score) =>
          Object.values(worth.short(score)).reduce((sum, s) => sum + s, 0),
        moves: (steps) =>
          job.quick
            ? []
            : [
                ...rotationEdits(steps, vocabulary, kinds).map((next) => ({
                  steps: next,
                  ...moveSort(steps, next, main),
                })),
                ...partMoves(steps, parts).filter((move) =>
                  keepsPlayable(steps, move.steps)
                ),
              ],
      },
      [
        ...(alike ? [alike] : []),
        ...firstRotationStarts(this.loop, start, members, given),
      ]
        .filter((steps) => !setupOnly || allowed(steps))
        .map((steps) => [steps])
    )
    // (with no Energy the rotation's own Bursts are not there to be played first)
    this.first = start.zeroEnergy ? [] : [{ text: '', swapOffset: 0 }]
  }

  turn({ played, last, best, line }: ClimbTurn): ClimbAnswer {
    if (line !== undefined) this.line = line
    const plays: ClimbPlay[] = []
    const fill = () => {
      while (this.out < this.line) {
        const play =
          this.first.shift() ?? (last ? this.nextFinal() : this.climb.next())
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

  private take(play: ClimbPlay, score: RotationScore | undefined) {
    const { text, swapOffset } = play
    const steps = rotationWords(text, this.members)
    if (text && !this.finals) this.climb.add(play, score)
    const value =
      score && score.dps > 0 ? this.value(score, steps, false) : undefined
    if (!score || value === undefined) return undefined
    const had = this.tried.get(text)
    if (had) had.values.set(swapOffset, value)
    else this.tried.set(text, { values: new Map([[swapOffset, value]]), score })
    return value
  }

  /** The best few by what is known of them so far, best first, and always none at all if it was tried */
  private finalists() {
    return [...this.tried]
      .filter(([text]) => this.finals?.texts.has(text) ?? true)
      .map(([text, own]) => ({
        text,
        own,
        value: average([...own.values.values()]),
      }))
      .sort((a, b) => b.value - a.value)
      .filter(({ text }, i) => i < FINAL || !text)
  }

  private nextFinal(): ClimbPlay | undefined {
    if (!this.finals) {
      if (this.out) return undefined
      const best = this.finalists()
      this.finals = {
        texts: new Set(best.map(({ text }) => text)),
        plays: best.flatMap(({ text, own }) =>
          CHECKED_OFFSETS.filter((offset) => !own.values.has(offset)).map(
            (swapOffset) => ({ text, swapOffset, check: true as const })
          )
        ),
      }
    }
    return this.finals.plays.shift()
  }

  private best(): RotationCandidate[] {
    return this.finalists().map(({ text, own, value }) => ({
      ...own.score,
      text,
      estimate: value,
    }))
  }
}
