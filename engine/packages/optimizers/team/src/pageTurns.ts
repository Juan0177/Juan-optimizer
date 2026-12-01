import { yieldTask } from '@genshin-optimizer/gi/solver'

/** Let other tasks run between heavy steps on the page thread (workers are already off-thread). */
let lastTurn = 0

export async function yieldBetweenSteps() {
  if (typeof document === 'undefined') return
  if (performance.now() - lastTurn < 40) return
  await yieldTask()
  lastTurn = performance.now()
}
