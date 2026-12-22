import type { TeamOptStep } from '@genshin-optimizer/engine/optimizers/team'

/**
 * How far the first draft of the team is, 0 to 1. Its rounds repeat until nothing changes, so how
 * many there are isn't known: each one covers less of what is left.
 */
export function draftProgress({
  round,
  step,
  steps,
  weapon = 1,
  weapons = 1,
}: Pick<TeamOptStep, 'round' | 'step' | 'steps' | 'weapon' | 'weapons'>) {
  const member = Math.max(0, step - 1) + Math.max(0, weapon - 1) / weapons
  return (round - 1 + Math.min(1, member / Math.max(1, steps))) / (round + 1)
}
