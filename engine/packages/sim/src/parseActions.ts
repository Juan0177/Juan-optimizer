import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import { stepSyntax } from './rotationSyntax'

export { actionVariants, skillSetsForesight } from './rotationTokens'

/**
 * One step's actions: "EQ", "E N1 E N4", "tE CA", "N1E", "W1.5" (seconds), "W90f" (frames), groups,
 * repeats and alternatives (`stepSyntax`); what is wrong, said in `warnings` as `who: …`. `ids`: the
 * rotation's group ids so far (one rotation's groups each their own).
 */
export function parseActions(
  text: string,
  warnings: string[],
  who: string,
  characterKey?: CharacterKey,
  ids?: { next: number }
): RotationAction[] {
  const { actions, problems } = stepSyntax(text, characterKey, ids)
  for (const p of problems) warnings.push(`${who}: ${p.message}`)
  return actions
}
