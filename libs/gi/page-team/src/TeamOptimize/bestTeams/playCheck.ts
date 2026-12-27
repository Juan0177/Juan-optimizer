// juanlab: find the best teams, whether a rotation plays clean
import {
  parseRotation,
  simulateRotation,
  templateProblems,
} from '@genshin-optimizer/engine/sim'
import { getCharEle } from '@genshin-optimizer/gi/stats'

/** A long wait, as `templateProblems` counts it, frames */
const LONG_WAIT = 60

type Calculate = NonNullable<
  Parameters<typeof simulateRotation>[0]['calculate']
>

/**
 * Every stat 1 and every hit 1: enough for Lohen, whose Skill does nothing without a damage
 * calculation to read. Only which actions can be played is asked of this play, never a figure.
 */
const plain: Calculate = Object.assign(() => 1, {
  damage: () => [{ damage: 1, probability: 1 }],
})

/**
 * `templateProblems`, for any team: it plays without a damage calculation, so that by itself every
 * rotation with Lohen in it would be refused
 */
export const playProblems: typeof templateProblems = (t) => {
  if (!t.members.includes('Lohen')) return templateProblems(t)
  const names = t.members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const rotation = parseRotation(t.text, names)
  const problems = [...rotation.warnings]
  if (t.opener) {
    const opener = parseRotation(t.opener, names)
    problems.push(...opener.warnings)
    rotation.opener = opener.steps
  }
  const sim = simulateRotation({
    rotation,
    members: t.members,
    elements: Object.fromEntries(t.members.map((k) => [k, getCharEle(k)])),
    constellations: t.checked?.constellations ?? {},
    calculate: plain,
  })
  problems.push(
    ...sim.unsupported.map((k) => `unsupported: ${k}`),
    ...sim.warnings,
    ...(sim.stallSpans ?? [])
      .filter((s) => s.frames >= LONG_WAIT)
      .map((s) => `long wait: ${s.label}`)
  )
  const moves = [...sim.actions, ...(sim.waits ?? [])].sort(
    (a, b) => a.start - b.start
  )
  const fieldFrames: ReturnType<typeof templateProblems>['fieldFrames'] = {}
  moves.forEach((move, i) => {
    const next = moves[i + 1]?.start ?? sim.start + sim.frames
    fieldFrames[move.characterKey] =
      (fieldFrames[move.characterKey] ?? 0) + next - move.start
  })
  return { problems, seconds: sim.frames / 60, fieldFrames }
}
