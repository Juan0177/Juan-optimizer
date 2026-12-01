import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import { simulateRotation } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { actionFrameKey } from './simulationTypes'

/** The actions whose frame data players can edit, in display order */
export const FRAME_ACTIONS: RotationAction[] = [
  { kind: 'skill', text: 'E' },
  { kind: 'skill', hold: true, text: 'hE' },
  { kind: 'burst', text: 'Q' },
  ...[1, 2, 3, 4, 5].map(
    (count): RotationAction => ({ kind: 'normal', count, text: `N${count}` })
  ),
  { kind: 'charged', text: 'CA' },
  { kind: 'plunge', text: 'P' },
  { kind: 'dash', text: 'D' },
  { kind: 'jump', text: 'J' },
]

/**
 * A member's own frame data for every editable action (each played alone, from a fresh state), by
 * `actionFrameKey`. Actions the kit cannot do on their own are left out.
 */
export function actionFrameDefaults(
  options: Omit<
    Parameters<typeof simulateRotation>[0],
    'rotation' | 'frameData' | 'frameOverrides' | 'repeats'
  >,
  member: CharacterKey,
  actions: RotationAction[] = FRAME_ACTIONS
): NonNullable<SimulationResult['actionData']>[CharacterKey] {
  const out: NonNullable<SimulationResult['actionData']>[CharacterKey] = {}
  for (const action of actions) {
    const key = actionFrameKey(action)
    if (out![key]) continue
    try {
      const sim = simulateRotation({
        ...options,
        rotation: {
          steps: [{ characterKey: member, actions: [action] }],
          loopsTo: member,
          warnings: [],
        },
        repeats: 1,
        keep: 'all',
      })
      const data = sim.actionData?.[member]?.[key]
      if (data) out![key] = data
    } catch {
      // (an action this kit cannot play alone)
    }
  }
  return out
}
