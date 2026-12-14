import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { createEnergyPlan } from './energyWait'
import { holdsGcsim } from './gcsimEval'
import type { RotationAction, RotationBlockRef } from './parse'
import { gcsimLookup } from './simConditions'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'

type Item = { characterKey: CharacterKey; action: RotationAction }

/** A "while" block plays at most this many rounds in a row (gcsim scripts that never end) */
export const MOST_ROUNDS = 100

/**
 * Blocks ("{Xiangling Q? -> Bennett E | Bennett N1}", "{if .airborne: …}", "{while …: …}") as the
 * rotation plays: each one decided once per pass (a "while" once per round), the first time one of
 * its actions comes up, by its gate's readiness (`ready`) or its condition (`holds`), as gcsim's
 * `if` before any swap; the decision is forgotten once the play leaves the block
 */
export function createBlockPlay<C>(
  ready: (lead: Item, t: number, context: C) => boolean,
  holds: (ref: RotationBlockRef, t: number, context: C) => boolean,
  /** A "while" block cut at `MOST_ROUNDS` */
  capped: (ref: RotationBlockRef) => void = () => undefined
) {
  const decided = new Map<number, RotationBlockRef['branch']>()
  const rounds = new Map<number, number>()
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
  const inBlock = (item: Item | undefined, id: number) =>
    !!item?.action.blocks?.some((b) => b.id === id)
  /** Whether the item at `i` plays: each of its blocks decided (at `t`) as its part */
  const plays = (list: readonly Item[], i: number, t: number, context: C) => {
    for (const ref of list[i].action.blocks ?? []) {
      let d = decided.get(ref.id)
      if (d === undefined) {
        const lead = ref.cond ? undefined : leadOf(list, i, ref.id)
        d = (
          ref.cond
            ? holds(ref, t, context)
            : !!lead && ready(lead, t, context)
        )
          ? 'then'
          : 'else'
        decided.set(ref.id, d)
      }
      if (d !== ref.branch) return false
    }
    return true
  }
  return {
    plays,
    /**
     * The play reaches the item at `i` of `list` (not an alternative's; `round`: a "while" block's
     * next round, its decision kept): the blocks it left are forgotten
     */
    enter(list: readonly Item[], i: number, round = false) {
      if (list !== lastList || (i === 0 && !round)) {
        decided.clear()
        rounds.clear()
        lastList = list
      }
      const inside = new Set(list[i].action.blocks?.map((b) => b.id))
      for (const id of [...decided.keys()])
        if (!inside.has(id)) {
          decided.delete(id)
          rounds.delete(id)
        }
    },
    /** The first item from `from` that plays, its blocks decided at `t` (none: past the list's end) */
    next(list: readonly Item[], from: number, t: number, context: C) {
      for (let j = from; j < list.length; j++)
        if (plays(list, j, t, context)) return list[j]
      return undefined
    },
    /**
     * After the item at `i`: where a "while" block it ends starts again, its condition holding at
     * `t` (the innermost one that does; none: on to what follows)
     */
    again(list: readonly Item[], i: number, t: number, context: C) {
      const refs = list[i].action.blocks ?? []
      for (let k = refs.length - 1; k >= 0; k--) {
        const ref = refs[k]
        if (!ref.loop || inBlock(list[i + 1], ref.id)) continue
        if (decided.get(ref.id) !== 'then') continue
        const n = (rounds.get(ref.id) ?? 0) + 1
        if (n >= MOST_ROUNDS) {
          capped(ref)
          continue
        }
        if (!holds(ref, t, context)) continue
        rounds.set(ref.id, n)
        let start = i
        while (start > 0 && inBlock(list[start - 1], ref.id)) start--
        // (a new round: the blocks inside it decided again)
        const kept = new Set(refs.slice(0, k + 1).map((r) => r.id))
        for (const id of [...decided.keys()])
          if (!kept.has(id)) decided.delete(id)
        return start
      }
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

/** A block's gcsim condition, read in the fight at `t`: fields it can't read count as 0, noted */
export function blockCondition(
  deps: Parameters<typeof gcsimLookup>[1] & {
    notes: SimTimeline['notes']
    noted: (r: number) => boolean
  }
) {
  return (ref: RotationBlockRef, t: number, { r }: { r: number }) => {
    if (!ref.cond) return false
    const unknown = new Set<string>()
    const holds = holdsGcsim(ref.cond, gcsimLookup(t, deps), unknown)
    if (unknown.size && deps.noted(r))
      deps.notes.add(
        `"${ref.condText}": ${[...unknown].join(', ')} not read in the simulation (taken as 0).`
      )
    return holds
  }
}

type Context = { opener: boolean; r: number }

/**
 * The rotation's blocks for a play: their gates and conditions as the fight has them, and a "while"
 * block's rounds (`wrap`: the play of one action, then where it goes on)
 */
export function createRotationBlocks(
  deps: Parameters<typeof blockGate>[0] &
    Parameters<typeof blockCondition>[0] & { warnings: string[] }
) {
  const blocks = createBlockPlay<Context>(
    blockGate(deps),
    blockCondition(deps),
    (ref) =>
      deps.warnings.push(
        `"while ${ref.condText}": played ${MOST_ROUNDS} rounds in a row, then left (its condition never stopped holding).`
      )
  )
  /** Where the play goes after this item, as its earliest cancel decided (null: not decided) */
  let round: number | undefined | null = null
  /** A "while" block's next round starts here: its decision kept */
  let roundStart: number | undefined
  return {
    plays: blocks.plays,
    enter(list: readonly Item[], i: number) {
      blocks.enter(list, i, i === roundStart)
      roundStart = undefined
    },
    /**
     * At the item's earliest cancel (`t`): a "while" block's next round, or a block after it,
     * decided, and what plays next (`after`: past the list's end; none: as written)
     */
    lookahead<I extends Item, A>(
      list: readonly I[],
      i: number,
      t: number,
      context: Context,
      after: A
    ): { item: I | A } | undefined {
      round = blocks.again(list, i, t, context)
      if (round !== undefined)
        return {
          item: (blocks.next(list, round, t, context) as I) ?? list[round],
        }
      if (list[i + 1]?.action.blocks)
        return { item: (blocks.next(list, i + 1, t, context) as I) ?? after }
      return undefined
    },
    wrap<L extends readonly Item[]>(
      playAction: (
        list: L,
        i: number,
        r: number,
        opener: boolean,
        alternative?: { next: L[number] | undefined }
      ) => void
    ) {
      return (
        list: L,
        i: number,
        r: number,
        opener: boolean,
        alternative?: { next: L[number] | undefined }
      ): number | undefined => {
        round = null
        playAction(list, i, r, opener, alternative)
        if (alternative) return undefined
        const back =
          round !== null
            ? round
            : blocks.again(list, i, deps.live.now, { opener, r })
        round = null
        roundStart = back
        return back
      }
    },
  }
}
