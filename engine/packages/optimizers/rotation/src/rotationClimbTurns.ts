import type { Line } from './rotationClimbNodes'
import { CLIMB } from './rotationGains'

/*
 * Whose turn it is to be climbed from. The shape a rotation has (`ClimbRules.shapes`) is seldom left
 * change by change, and one worked out by a player or for a while is far ahead of what others only
 * start with: each shape has turns of its own, and its starts share them.
 */

/** A start with a rotation to climb from, and what that is worth once its Energy needs are met */
export interface RankedLine {
  line: Line
  value: number
}

/** How far a climb is */
interface Progress {
  played: number
  /** Plays when the best rotation of all last got better */
  risen: number
  /** The plays spent on each shape */
  spent: ReadonlyMap<number, number>
}

const byValue = (a: { value: number }, b: { value: number }) =>
  b.value - a.value

/**
 * Starts, best first, in the order they are climbed from: those of the shape whose best one and hope
 * are the most. Little is hoped of a long loop: it takes longer to play, and a change is less of it.
 */
export function linesInTurn(
  ranked: readonly RankedLine[],
  progress: Progress
): Line[] {
  const { shapeHope, shapePlays, shapeFades } = CLIMB
  const shapes = new Map<number, RankedLine[]>()
  for (const own of ranked) {
    const { shape } = own.line.best!
    shapes.set(shape, [...(shapes.get(shape) ?? []), own])
  }
  const timeOf = ([{ line }]: readonly RankedLine[]) => line.best!.score.time
  const shortest = Math.min(...[...shapes.values()].map(timeOf))
  return [...shapes]
    .map(([shape, lines]) => {
      const spent = (progress.spent.get(shape) ?? 0) / shapePlays
      const hope =
        (shapeHope * (shortest / timeOf(lines)) ** 2) /
        (1 + spent) ** shapeFades
      return { lines, value: lines[0].value * (1 + hope) }
    })
    .sort(byValue)
    .flatMap(({ lines }) => ofOneShape(lines, progress))
}

/**
 * …of one shape: the best with the hope a start little climbed from still has, of fewer and fewer
 * of them; of more again while nothing better is found
 */
function ofOneShape(
  ranked: readonly RankedLine[],
  { played, risen }: Progress
): Line[] {
  const { startPlays, fewest, stuck, hope, hopePlays, fades } = CLIMB
  const count =
    Math.max(
      fewest,
      Math.ceil((ranked.length * startPlays) / (startPlays + played))
    ) + Math.floor((played - risen) / stuck)
  const hoped = (lines: readonly RankedLine[]) =>
    lines
      .map(({ line, value }) => ({
        line,
        value: value * (1 + hope / (1 + line.plays / hopePlays) ** fades),
      }))
      .sort(byValue)
      .map(({ line }) => line)
  return [...hoped(ranked.slice(0, count)), ...hoped(ranked.slice(count))]
}
