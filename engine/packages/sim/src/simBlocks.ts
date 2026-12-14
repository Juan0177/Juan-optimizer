import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { createEnergyPlan } from './energyWait'
import type { RotationAction, RotationBlockRef } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'

type Item = { characterKey: CharacterKey; action: RotationAction }

/**
 * Blocks ("{Xiangling Q? -> Bennett E | Bennett N1}") as the rotation plays: each one decided once
 * per pass, the first time one of its actions comes up, by whether its gate is ready then
 * (gcsim's `if`, before any swap); the decision is forgotten once the play leaves the block
 */
export function createBlockPlay<C>(
  ready: (lead: Item, t: number, context: C) => boolean
) {
  const decided = new Map<number, RotationBlockRef['branch']>()
  let lastList: unknown
  /** The block's gate among its actions from `from` (none: left out of this copy, as not ready) */
  const leadOf = (list: readonly Item[], from: number, id: number) => {
    for (let j = from; j < list.length; j++) {
      const a = list[j].action
      if (!a.blocks?.some((b) => b.id === id)) break
      if (a.blockLead === id) return list[j]
    }
    return undefined
  }
  /** Whether the item at `i` plays: each of its blocks decided (at `t`) as its part */
  const plays = (list: readonly Item[], i: number, t: number, context: C) => {
    for (const { id, branch } of list[i].action.blocks ?? []) {
      let d = decided.get(id)
      if (d === undefined) {
        const lead = leadOf(list, i, id)
        d = lead && ready(lead, t, context) ? 'then' : 'else'
        decided.set(id, d)
      }
      if (d !== branch) return false
    }
    return true
  }
  return {
    plays,
    /** The play reaches the item at `i` of `list` (not an alternative's): the blocks it left are forgotten */
    enter(list: readonly Item[], i: number) {
      if (list !== lastList || i === 0) {
        decided.clear()
        lastList = list
      }
      const inside = new Set(list[i].action.blocks?.map((b) => b.id))
      for (const id of [...decided.keys()])
        if (!inside.has(id)) decided.delete(id)
    },
    /** The first item from `from` that plays, its blocks decided at `t` (none: past the list's end) */
    next(list: readonly Item[], from: number, t: number, context: C) {
      for (let j = from; j < list.length; j++)
        if (plays(list, j, t, context)) return list[j]
      return undefined
    },
  }
}

/**
 * A block's gate: ready as an optional Skill or Burst would be ("Q?": the opener's skipped Bursts,
 * a copy's short-only Burst and the Energy plan's skips too); not ready, recorded and noted as one
 */
export function blockGate(deps: {
  actionReadyAt: SimCore['actionReadyAt']
  actions: SimulationResult['actions']
  bounds: number[]
  energy: ReturnType<typeof createEnergyPlan>
  kits: NonNullable<SimulationRequest['kits']>
  notes: SimTimeline['notes']
  noted: (r: number) => boolean
  optionalSkills: NonNullable<SimulationResult['optionalSkills']>
  skipOptionalBursts: (opener: boolean) => boolean
  skippedOptionalBursts: NonNullable<SimulationResult['skippedOptionalBursts']>
}) {
  return (
    { characterKey: ck, action: lead }: Item,
    t: number,
    { opener, r }: { opener: boolean; r: number }
  ) => {
    const ready =
      !(
        lead.kind === 'burst' &&
        (deps.skipOptionalBursts(opener) ||
          (lead.onlyShort && !deps.kits[ck]?.shortBurstVariant))
      ) &&
      deps.actionReadyAt(ck, lead, t) <= t &&
      !deps.energy.skips(ck, lead, deps.actions, false)
    if (ready) return true
    if (lead.kind === 'skill')
      deps.optionalSkills.push({
        characterKey: ck,
        text: lead.text,
        t,
        rotationStart: deps.bounds[r] ?? -1,
        played: false,
      })
    else if (lead.kind === 'burst')
      deps.skippedOptionalBursts.push({
        characterKey: ck,
        t,
        ...(opener && { opener: true }),
      })
    if (deps.noted(r))
      deps.notes.add(
        `${ck}'s ${lead.text} was not ready: its block's part after "|" was played.`
      )
    return false
  }
}
