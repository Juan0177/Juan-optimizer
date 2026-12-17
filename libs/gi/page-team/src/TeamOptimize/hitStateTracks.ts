import type { SimHit } from '@genshin-optimizer/engine/sim'
import type { TimelineTrack } from './timelineModel'
import { refKey, trackGroup } from './timelineModel'

/**
 * The conditionals a kit sets on `hit` alone (its states with no track in `tracks`), as tracks up
 * on the hit's frame: what that hit takes beyond the timed buffs
 */
export function hitStateTracks(
  hit: Pick<SimHit, 't' | 'states'> | undefined,
  tracks: readonly TimelineTrack[]
): TimelineTrack[] {
  if (!hit?.states?.length) return []
  const timed = new Set(tracks.map((x) => x.key))
  const found = new Map<string, TimelineTrack>()
  for (const { owner, path, value } of hit.states) {
    if (!value || path.some((part) => part.startsWith('_'))) continue
    const key = refKey({ owner, path })
    if (timed.has(key)) continue
    found.set(key, {
      key,
      owner,
      path,
      kind: 'ribbon',
      group: trackGroup(owner, path),
      segments: [{ start: hit.t, end: hit.t + 1, value }],
      max: 1,
      hitOnly: true,
    })
  }
  return [...found.values()]
}
