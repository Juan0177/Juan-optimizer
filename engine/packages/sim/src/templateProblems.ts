// juanlab: the checks a listed rotation passes, for the templates and the site's rotation library
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { parseRotation } from './parse'
import { simulateRotation } from './simulate'
import type { RotationTemplate } from './templates'

/** Why a rotation may not be listed: parser warnings, unsupported parts, simulator warnings, waits of 60 frames or more; [] when it plays clean */
export function templateProblems(
  t: Pick<RotationTemplate, 'members' | 'text' | 'opener' | 'checked'>
): {
  problems: string[]
  seconds: number
  /** Each member's time on the field, frames: from each of their actions to the next one */
  fieldFrames: Partial<Record<CharacterKey, number>>
} {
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
    gear: t.checked?.gear as never,
  })
  problems.push(
    ...sim.unsupported.map((k) => `unsupported: ${k}`),
    ...sim.warnings,
    ...(sim.stallSpans ?? [])
      .filter((s) => s.frames >= 60)
      .map((s) => `long wait: ${s.label}`)
  )
  const moves = [...sim.actions, ...(sim.waits ?? [])].sort(
    (a, b) => a.start - b.start
  )
  const fieldFrames: Partial<Record<CharacterKey, number>> = {}
  moves.forEach((move, i) => {
    const next = moves[i + 1]?.start ?? sim.start + sim.frames
    fieldFrames[move.characterKey] =
      (fieldFrames[move.characterKey] ?? 0) + next - move.start
  })
  return { problems, seconds: sim.frames / 60, fieldFrames }
}
