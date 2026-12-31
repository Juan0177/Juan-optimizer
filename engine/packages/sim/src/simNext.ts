import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { createEnergyPlan } from './energyWait'
import { kitFramesInto } from './kits'
import type { RotationAction } from './parse'
import type { createRotationBlocks } from './simBlocks'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { patienceFrames } from './simulationTypes'
import { afterGroup } from './timing'
import type { ActionResult, SimContext } from './types'

type Item = { characterKey: CharacterKey; action: RotationAction }
/** What comes next: a written action, or only the swap back to the loop's first member */
type Next = { characterKey: CharacterKey; action?: RotationAction } | undefined

/**
 * What plays instead of the optional action `list[i]` when it is left out, a group with its first
 * action (null: the list ends; undefined: a block there or a "while" block's next round decides)
 */
export function pastOptional<T extends Item>(
  list: readonly T[],
  i: number
): T | null | undefined {
  const own = list[i].action.blocks ?? []
  if (own.some((b) => b.loop)) return undefined
  const rest = afterGroup(list, i)
  for (const item of rest ? list.slice(list.indexOf(rest)) : []) {
    const refs = item.action.blocks ?? []
    const branch = (id: number) => own.find((b) => b.id === id)?.branch
    if (refs.some((ref) => branch(ref.id) === undefined)) return undefined
    if (refs.every((ref) => branch(ref.id) === ref.branch)) return item
  }
  return null
}

/** Decides what each action is cancelled into, and after how many frames */
export function createCancels(
  { live, runUntil }: SimTimeline,
  { ctxAt, gearFx }: SimCore,
  {
    actionReadyAt,
    actions,
    blocks,
    energy,
    flat,
    kits,
    loopNext,
    openerFlat,
    skipOptionalBursts,
  }: {
    actionReadyAt: SimCore['actionReadyAt']
    actions: SimulationResult['actions']
    blocks: ReturnType<typeof createRotationBlocks>
    energy: ReturnType<typeof createEnergyPlan>
    flat: readonly Item[]
    kits: NonNullable<SimulationRequest['kits']>
    loopNext: Next
    openerFlat: readonly Item[]
    skipOptionalBursts: (opener: boolean) => boolean
  }
) {
  /** Optional actions found not ready as the action before them could be cancelled */
  const leftOut = new Set<RotationAction>()
  /** Those and the Bursts `playAction` leaves out: what follows them is decided already */
  const passed = new Set<RotationAction>()

  const notReady = (
    characterKey: CharacterKey,
    asked: RotationAction,
    at: number,
    setup: boolean
  ) =>
    (asked.kind === 'burst' && skipOptionalBursts(setup)) ||
    (actionReadyAt(characterKey, asked, at) > at + patienceFrames(asked) &&
      // ("E!": a Skill its Sacrificial weapon is taken to reset is played)
      !(
        asked.assumeReset &&
        asked.kind === 'skill' &&
        gearFx.canAssumeSacrificialReset(ctxAt(at, characterKey), characterKey)
      ))
  /** An action of another rotation, or a Burst short of Energy: `playAction` leaves it out itself */
  const elsewhere = (
    characterKey: CharacterKey,
    asked: RotationAction | undefined,
    kind: RotationAction['kind']
  ) =>
    !!asked?.offTurn ||
    (asked?.kind === 'burst' &&
      ((!!asked.onlyShort && !kits[characterKey]?.shortBurstVariant) ||
        energy.wouldSkip(
          characterKey,
          asked,
          actions,
          false,
          kind === 'burst' ? 1 : 0
        )))
  /** Whether an action after a written wait is left out, the one before the wait allowing it at `at` */
  const isLeftOut = (
    characterKey: CharacterKey,
    asked: RotationAction,
    at: number,
    setup: boolean
  ) =>
    elsewhere(characterKey, asked, asked.kind) ||
    (!!asked.optional && notReady(characterKey, asked, at, setup))

  const decide = ({
    action,
    alternative,
    characterKey,
    earliestCancel,
    edited,
    i,
    list,
    notifyParty,
    opener,
    r,
    result,
    trace,
  }: {
    action: RotationAction
    alternative: { next: Next } | undefined
    characterKey: CharacterKey
    earliestCancel: number
    /** The frames the user gave it, whatever follows it */
    edited: number | undefined
    i: number
    list: readonly Item[]
    notifyParty: (frames: number, stateFrames: number) => void
    opener: boolean
    r: number
    result: ActionResult
    trace: SimContext['frameTrace']
  }) => {
    const start = live.now
    const after: Next = opener ? flat[0] : loopNext
    leftOut.clear()
    passed.clear()
    let told = false
    /** How many frames of the action have been played ahead */
    let ran = -1
    /** Events up to `f` frames into the action, later by what its own pauses add */
    const settle = (f: number) => {
      if (!told) notifyParty(result.frames, result.frames)
      told = true
      ran = f
      const ahead = (live.ahead ??= { actor: characterKey, start, pause: 0 })
      for (let t = -1; t !== start + f + ahead.pause; ) {
        t = start + f + ahead.pause
        runUntil(t, true)
      }
      return start + f + ahead.pause
    }
    const kindOf = (item: Next) =>
      item && item.characterKey !== characterKey ? 'swap' : item?.action?.kind
    const walks = (item: Next) =>
      kindOf(item) === 'wait' &&
      (!!item?.action?.walk ||
        (result.walkFrames !== undefined && !item?.action?.shard))
    /** The frames this one takes into `item`, one that can still grow as far as is known by then */
    const takes = (item: Next) => {
      const kind = kindOf(item)
      const least = walks(item)
        ? (result.framesInto?.walk ?? result.walkFrames ?? result.frames)
        : kind === 'wait' && !result.duration
          ? earliestCancel
          : kitFramesInto(result, kind)
      return result.duration && ran >= least
        ? Math.max(least, result.duration(walks(item) ? 'walk' : kind))
        : least
    }
    const cancel = (item: Next) => edited ?? takes(item)

    let next: Next = list[i + 1] ?? (alternative ? alternative.next : after)
    // (a block next, or a "while" block's next round: decided at the earliest cancel)
    if (!alternative && blocks.needsLookahead(list, i)) {
      const at = settle(
        edited ??
          Math.min(
            earliestCancel,
            result.walkFrames ?? Number.POSITIVE_INFINITY
          )
      )
      next = blocks.lookahead(list, i, at, { opener, r }, after)?.item ?? next
    }

    /** The list `item` is written in: an alternative's, the loop's or the setup's */
    const listOf = (item: Next) =>
      [list, flat, openerFlat].find((l) => l.includes(item as Item)) ??
      (item === loopNext ? flat : undefined)
    /** What plays when `item` is left out: its alternative ("D?/CA"), or what follows it */
    const instead = (item: Next): { next: Next } | undefined => {
      const { otherwise } = item?.action ?? {}
      if (otherwise?.length)
        return { next: { characterKey, action: otherwise[0] } }
      const from = listOf(item)
      if (!from) return undefined
      const at = Math.max(0, from.indexOf(item as Item))
      let past = pastOptional(from, at)
      if (past === undefined) {
        if (
          from !== list ||
          alternative ||
          at <= i ||
          list[at].action.blocks?.some((b) => b.loop)
        )
          return undefined
        const rest = afterGroup(list, at)
        past =
          blocks.past(
            list,
            rest ? list.indexOf(rest) - 1 : list.length - 1,
            ran < 0
              ? settle(Math.min(cancel(item), earliestCancel))
              : start + ran + (live.ahead?.pause ?? 0),
            { opener, r },
            i
          ) ?? null
      }
      if (past) return { next: past }
      return {
        next:
          from === list && alternative
            ? alternative.next
            : from === openerFlat
              ? flat[0]
              : loopNext,
      }
    }
    // an optional action that isn't ready as this one can be cancelled into it is left out: this one
    // is cancelled into what plays instead (gcsim's "if .burst.ready")
    /** Until then it isn't known whether a Sacrificial weapon resets the Skill */
    let unsure = 0
    while (next?.characterKey === characterKey) {
      const asked: RotationAction | undefined = next.action
      const skipped = elsewhere(characterKey, asked, action.kind)
      if (!asked || passed.has(asked) || !(asked.optional || skipped)) break
      const setup = opener && listOf(next) !== flat
      const left = () =>
        notReady(
          characterKey,
          asked,
          start + cancel(next) + (live.ahead?.pause ?? 0),
          setup
        )
      const first = Math.min(cancel(next), earliestCancel)
      if (left() && first > ran) settle(first)
      if (!left() && !skipped) break
      const then = instead(next)
      if (!then) break
      if (
        action.kind === 'skill' &&
        asked.kind === 'skill' &&
        gearFx.canAssumeSacrificialReset(
          ctxAt(start, characterKey),
          characterKey
        )
      )
        unsure = cancel(next)
      // (no event past where what follows would start: it may start earlier)
      const soonest = () =>
        Math.min(cancel(next), Math.max(unsure, cancel(then.next)))
      while (left() && soonest() > ran) settle(soonest())
      if (left()) leftOut.add(asked)
      else if (!skipped) break
      passed.add(asked)
      next = then.next
    }

    const nextKind = kindOf(next)
    if (trace) {
      trace.next = nextKind
      if (walks(next)) trace.walk = true
    }
    const waits = nextKind === 'wait' && !walks(next)
    if (!told) {
      const frames = takes(next)
      notifyParty(
        frames,
        waits && !result.duration
          ? Math.max(frames, result.stateFrames ?? result.frames)
          : frames
      )
      told = true
    }
    if (result.duration) while (takes(next) > ran) settle(takes(next))
    const pause = live.ahead?.pause ?? 0
    live.ahead = undefined
    return { frames: Math.max(unsure, takes(next)), next, pause, waits }
  }
  return { decide, isLeftOut, leftOut, passed }
}
