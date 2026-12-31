import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { createEnergyPlan } from './energyWait'
import { holdsGcsim } from './gcsimEval'
import type {
  RotationAction,
  RotationActionKind,
  RotationBlockRef,
} from './parse'
import { gcsimLookup } from './simConditions'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { patienceFrames } from './simulationTypes'

type Item = { characterKey: CharacterKey; action: RotationAction }

/** A "while" block plays at most this many rounds in a row (gcsim scripts that never end) */
export const MOST_ROUNDS = 1000
/** …or at most this long in a row (frames): gcsim's own loops end with the fight */
export const MOST_LOOP_FRAMES = 60 * 60

/**
 * Blocks ("{Xiangling Q? -> Bennett E | Bennett N1}", "{if .airborne: …}", "{while …: …}") as the
 * rotation plays: each one decided once per pass (a "while" once per round), the first time one of
 * its actions comes up, by its gate's readiness (`ready`) or its condition (`holds`), as gcsim's
 * `if` before any swap; the decision is forgotten once the play leaves the block
 */
export function createBlockPlay<C>(
  ready: (lead: Item, t: number, context: C) => boolean,
  holds: (ref: RotationBlockRef, t: number, context: C) => boolean,
  /** A "while" block cut at `MOST_ROUNDS` or `MOST_LOOP_FRAMES`, or after a round that took no time */
  capped: (ref: RotationBlockRef, still: boolean) => void = () => undefined
) {
  const decided = new Map<number, RotationBlockRef['branch']>()
  const rounds = new Map<number, number>()
  /** When each "while" block's first round went round again, and its latest */
  const since = new Map<number, number>()
  const latest = new Map<number, number>()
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
  const clearOutside = (keep: Set<number>) => {
    for (const id of new Set([
      ...decided.keys(),
      ...rounds.keys(),
      ...since.keys(),
      ...latest.keys(),
    ]))
      if (!keep.has(id)) {
        decided.delete(id)
        rounds.delete(id)
        since.delete(id)
        latest.delete(id)
      }
  }
  /** Whether any item after `i` inside `id` can still play in this round (not already rejected) */
  const hasRemaining = (list: readonly Item[], i: number, id: number) => {
    for (let j = i + 1; j < list.length; j++) {
      const refs = list[j].action.blocks
      if (!refs?.some((b) => b.id === id)) return false
      if (
        refs.every((b) => {
          const d = decided.get(b.id)
          return d === undefined || d === b.branch
        })
      )
        return true
    }
    return false
  }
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
    isThen: (id: number) => decided.get(id) === 'then',
    /**
     * The play reaches the item at `i` of `list` (not an alternative's; `round`: a "while" block's
     * next round, its decision kept): the blocks it left are forgotten
     */
    enter(list: readonly Item[], i: number, round = false) {
      if (list !== lastList || (i === 0 && !round)) {
        decided.clear()
        rounds.clear()
        since.clear()
        latest.clear()
        lastList = list
      }
      clearOutside(new Set(list[i].action.blocks?.map((b) => b.id)))
    },
    /** The first item from `from` that plays, its blocks decided at `t` (bounded to `within` if set) */
    next(
      list: readonly Item[],
      from: number,
      t: number,
      context: C,
      within?: number
    ) {
      for (let j = from; j < list.length; j++) {
        if (within !== undefined && !inBlock(list[j], within)) return undefined
        if (plays(list, j, t, context)) return list[j]
      }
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
        if (!ref.loop || hasRemaining(list, i, ref.id)) continue
        if (decided.get(ref.id) !== 'then') continue
        const n = (rounds.get(ref.id) ?? 0) + 1
        if (n === 1) since.set(ref.id, t)
        // (a round that took no time, its actions failing: gcsim's never does, each takes a frame)
        const still = n > 1 && t <= (latest.get(ref.id) ?? -1)
        if (
          still ||
          n >= MOST_ROUNDS ||
          t - (since.get(ref.id) ?? t) > MOST_LOOP_FRAMES
        ) {
          capped(ref, still)
          decided.set(ref.id, 'else')
          continue
        }
        latest.set(ref.id, t)
        if (!holds(ref, t, context)) {
          decided.set(ref.id, 'else')
          continue
        }
        rounds.set(ref.id, n)
        let start = i
        while (start > 0 && inBlock(list[start - 1], ref.id)) start--
        // (a new round: inner blocks' decisions and loop counters reset)
        clearOutside(new Set(refs.slice(0, k + 1).map((r) => r.id)))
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
  current?: () =>
    | { characterKey: CharacterKey; kind?: RotationActionKind; text: string }
    | undefined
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
    const cur = deps.current?.()
    const extra = cur?.characterKey === ck && cur.kind === 'burst' ? 1 : 0
    const ready =
      !lead.offTurn &&
      !(
        lead.kind === 'burst' &&
        (deps.skipOptionalBursts(opener) ||
          (lead.onlyShort && !deps.kits[ck]?.shortBurstVariant))
      ) &&
      deps.actionReadyAt(ck, lead, t) <= t + patienceFrames(lead) &&
      !deps.energy.skips(ck, lead, deps.actions, false, extra)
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
        ...(lead.onlyShort &&
          !deps.kits[ck]?.shortBurstVariant && { cadence: true }),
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
  deps: Omit<Parameters<typeof gcsimLookup>[1], 'opener'> & {
    notes: SimTimeline['notes']
    noted: (r: number) => boolean
  }
) {
  return (
    ref: RotationBlockRef,
    t: number,
    { opener, r }: { opener: boolean; r: number }
  ) => {
    if (!ref.cond) return false
    const unknown = new Set<string>()
    const holds = holdsGcsim(
      ref.cond,
      gcsimLookup(t, { ...deps, opener }),
      unknown
    )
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
  deps: Omit<Parameters<typeof blockGate>[0], 'current'> &
    Omit<Parameters<typeof blockCondition>[0], 'current'> & {
      warnings: string[]
    }
) {
  /** The action playing while its earliest cancel decides what follows */
  let current: Item | undefined
  const currentInfo = () =>
    current && {
      characterKey: current.characterKey,
      kind: current.action.kind,
      text: current.action.text,
    }
  const blocks = createBlockPlay<Context>(
    blockGate({ ...deps, current: currentInfo }),
    blockCondition({ ...deps, current: currentInfo }),
    (ref, still) =>
      deps.warnings.push(
        still
          ? `"while ${ref.condText}": a round took no time (its actions could not be played), so it was left.`
          : `"while ${ref.condText}": played ${MOST_ROUNDS} rounds or ${MOST_LOOP_FRAMES / 60} s in a row, then left (its condition never stopped holding).`
      )
  )
  /** Where the play goes after this item, as its earliest cancel decided (null: not decided) */
  let round: number | undefined | null = null
  /** A "while" block's next round starts here: its decision kept */
  let roundStart: number | undefined
  return {
    plays: blocks.plays,
    needsLookahead: (list: readonly Item[], i: number) =>
      !!list[i].action.blocks?.some((b) => b.loop) ||
      !!list[i + 1]?.action.blocks,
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
      current = list[i]
      round = blocks.again(list, i, t, context)
      if (round !== undefined)
        return {
          item: (blocks.next(list, round, t, context) as I) ?? list[round],
        }
      const loops = (list[i].action.blocks ?? []).filter(
        (b) => b.loop && blocks.isThen(b.id)
      )
      for (let k = loops.length - 1; k >= 0; k--) {
        const inner = blocks.next(list, i + 1, t, context, loops[k].id)
        if (inner) return { item: inner as I }
        round = blocks.again(list, i, t, context)
        if (round !== undefined)
          return {
            item: (blocks.next(list, round, t, context) as I) ?? list[round],
          }
      }
      if (list[i + 1]?.action.blocks)
        return { item: (blocks.next(list, i + 1, t, context) as I) ?? after }
      return undefined
    },
    /**
     * What plays past the item at `i`, left out as the one at `now` can be cancelled (`t`): the
     * blocks up to it are decided then, and stay so if `enter` is not told of what was left out
     */
    past<I extends Item>(
      list: readonly I[],
      i: number,
      t: number,
      context: Context,
      now: number
    ) {
      current = list[now]
      return blocks.next(list, i + 1, t, context) as I | undefined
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
        current = undefined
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
