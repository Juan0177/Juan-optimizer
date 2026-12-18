import type { SimBuffWindow } from './types'
import { FPS } from './types'

/**
 * Moonsign: Ascendant Gleam. With two or more Moonsign members, a member who is not one gives the
 * party Lunar reaction DMG (from its own stats) for 20 s after its Skill or Burst; one at a time,
 * the latest one's (kqmsim: the newest replaces it)
 */
export function ascendantGleam(
  windows: readonly SimBuffWindow[],
  addWindow: (w: SimBuffWindow) => void,
  owner: SimBuffWindow['owner'],
  now: number
) {
  for (const w of windows)
    if (
      w.path[1] === 'moonsignAfterSkillBurst' &&
      w.owner !== owner &&
      w.start <= now &&
      now < w.end
    )
      w.end = now
  addWindow({
    owner,
    path: [owner, 'moonsignAfterSkillBurst'],
    value: 'on',
    start: now,
    end: now + 20 * FPS,
  })
}
