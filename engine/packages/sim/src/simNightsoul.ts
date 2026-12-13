import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'

/**
 * The members' Nightsoul, polled every frame while a Natlan member is in the team: its spans,
 * points used and gained told to the kits, Obsidian Codex's blessing state
 */
export function createNightsoulPoll(
  timeline: SimTimeline,
  core: SimCore,
  {
    kits,
    members,
  }: {
    kits: NonNullable<SimulationRequest['kits']>
    members: SimulationRequest['members']
  }
) {
  const { codexConsumed, live, push, setState, states } = timeline
  const { ctxAt, natlan, nightsoulCtx, reportedConsumption } = core
  const previousNightsoul = new Map<
    CharacterKey,
    { active: boolean; points: number }
  >()
  const nightsoulSpans: NonNullable<SimulationResult['nightsoulSpans']> = []
  const openNightsoul = new Map<CharacterKey, (typeof nightsoulSpans)[number]>()
  const lastBlessing = new Map<CharacterKey, boolean>()
  const pollNightsoul = (frame: number) => {
    if (!live.resourcePolling) return
    for (const m of members) {
      const kit = kits[m]
      if (!kit?.nightsoul) continue
      const next = kit.nightsoul(nightsoulCtx(frame, m), states.get(m))
      const previous = previousNightsoul.get(m)
      if (
        previous?.active &&
        next.active &&
        next.points < previous.points - 1e-7
      ) {
        const amount = Math.max(
          0,
          previous.points - next.points - (reportedConsumption.get(m) ?? 0)
        )
        // (a draining blessing consumes points every frame: its hooks get a light context)
        if (amount > 0 && m === live.onField) codexConsumed(m, frame)
        for (const recipient of amount > 0 ? members : [])
          kits[recipient]?.onNightsoulConsume?.(
            nightsoulCtx(frame, recipient),
            states.get(recipient),
            m,
            amount
          )
      }
      if (previous !== undefined && next.points > previous.points + 1e-7) {
        const gain = next.points - previous.points
        for (const recipient of members)
          kits[recipient]?.onNightsoulGain?.(
            nightsoulCtx(frame, recipient),
            states.get(recipient),
            m,
            gain
          )
      }
      // Swapping can change Codex even while the same blessing stays active.
      const blessing = next.active && m === live.onField
      if (lastBlessing.get(m) !== blessing) {
        lastBlessing.set(m, blessing)
        setState(
          frame,
          m,
          ['ObsidianCodex', '2NightsoulBlessing'],
          blessing ? 'on' : ''
        )
      }
      if (next.active && !previous?.active) {
        const span = {
          characterKey: m,
          start: frame,
          end: Number.MAX_SAFE_INTEGER,
        }
        nightsoulSpans.push(span)
        openNightsoul.set(m, span)
      } else if (!next.active && previous?.active) {
        const open = openNightsoul.get(m)
        if (open) open.end = frame
        openNightsoul.delete(m)
      }
      reportedConsumption.delete(m)
      previousNightsoul.set(m, next)
    }
    push(frame + 1, () => pollNightsoul(frame + 1))
  }
  if (natlan) {
    for (const m of members)
      ctxAt(0, m).buff(m, ['ObsidianCodex', '4NightsoulConsume'], '', 0, 0)
    push(0, () => pollNightsoul(0))
  }
  return nightsoulSpans
}
