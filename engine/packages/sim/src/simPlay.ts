import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { endString, type UnledCharge, unledCharge } from './chargedAttacks'
import { type createEnergyPlan, isSkillAgain } from './energyWait'
import { createGrandAccord } from './enlightened'
import {
  actionContext,
  frameResult,
  frameSuffix,
  recordResult,
} from './frameTrace'
import { kitFramesInto } from './kits'
import { ascendantGleam } from './moonsignGleam'
import { playedText, type RotationAction } from './parse'
import { actionLateness, swapLateness } from './playerSkill'
import { createCooldownsAhead } from './simAhead'
import { createRotationBlocks } from './simBlocks'
import type { SimCore } from './simCore'
import { createNightsoulPoll } from './simNightsoul'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { actionFrameKey } from './simulationTypes'
import { afterGroup, flatActions, openerActions } from './timing'
import type { ActionResult } from './types'
import { FPS } from './types'

/** A frame count to use: a non-number (NaN, Infinity) would never end a wait or an action */
const finiteFrames = (frames: number) => (Number.isFinite(frames) ? frames : 0)

/**
 * Plays the written rotation's actions in order, each when the previous one can be cancelled into
 * it, and polls the members' Nightsoul
 */
export function createSimPlay(
  timeline: SimTimeline,
  core: SimCore,
  {
    energy,
    recordFrames,
    frameData,
    frameOverrides,
    keep,
    keepLast,
    kits,
    members,
    repeats,
    rotation,
    skipOptionalBursts,
    swapFrames,
    playerSkill,
  }: {
    energy: ReturnType<typeof createEnergyPlan>
    recordFrames: boolean
    frameData: NonNullable<SimulationRequest['frameData']>
    frameOverrides: NonNullable<SimulationRequest['frameOverrides']>
    keep: NonNullable<SimulationRequest['keep']>
    keepLast: number
    kits: NonNullable<SimulationRequest['kits']>
    members: SimulationRequest['members']
    repeats: number
    rotation: SimulationRequest['rotation']
    skipOptionalBursts: (opener: boolean) => boolean
    swapFrames: NonNullable<SimulationRequest['swapFrames']>
    playerSkill: SimulationRequest['playerSkill']
  }
) {
  const {
    addWindow,
    cooldownFrames,
    cooldowns,
    events,
    live,
    moonsign,
    notes,
    pendingSkillSpends,
    push,
    reactions,
    runUntil,
    states,
    warnings,
    failedAt,
    windows,
  } = timeline
  const { actionReadyAt, ctxAt, gearFx, geoTeam, refreshGeoResonance } = core
  const grandAccord = createGrandAccord(members, kits, states)
  // (a player's input after its earliest frame: `playerSkill`)
  const pressLate = (frames: number) => {
    if (frames > 0) runUntil((live.now += frames), true)
    return frames
  }
  /** A swap done: the member out, `to` on the field, and `to`'s entry action if it has one */
  const completeSwap = (to: CharacterKey, written = false) => {
    const from = live.onField
    kits[from]?.onSwapOut?.(ctxAt(live.now, from), states.get(from))
    gearFx.onSwap(live.now, from, to, ctxAt(live.now, from))
    live.onField = to
    refreshGeoResonance(live.now)
    for (const member of members)
      kits[member]?.onPartySwap?.(
        ctxAt(live.now, member),
        states.get(member),
        from,
        to
      )
    endString(live)
    if (written) live.lastNormalActor = undefined
    swapReadyAt = live.now + FPS
    return kits[to]?.onSwapIn?.(ctxAt(live.now, to), states.get(to))
  }

  const flat = flatActions(rotation)
  const loopTo = rotation.loopsTo ?? rotation.steps[0]?.characterKey
  // (after the last action: the swap back, with the first action only when it is that member's)
  const loopNext = loopTo && {
    characterKey: loopTo,
    action: loopTo === flat[0]?.characterKey ? flat[0].action : undefined,
  }
  const openerFlat = openerActions(rotation)

  const bounds: number[] = []
  const nightsoulSpans = createNightsoulPoll(timeline, core, { kits, members })
  if (geoTeam) refreshGeoResonance(0)
  const actions: SimulationResult['actions'] = []
  const skillUses: NonNullable<SimulationResult['skillUses']> = []
  const optionalSkills: NonNullable<SimulationResult['optionalSkills']> = []
  const skippedOptionalBursts: NonNullable<
    SimulationResult['skippedOptionalBursts']
  > = []
  const waits: SimulationResult['actions'] = []
  const swaps: NonNullable<SimulationResult['swaps']> = []
  /** Waits for readiness: what waited, when it began, how long */
  const stalled: NonNullable<SimulationResult['stallSpans']> = []
  const actionData: NonNullable<SimulationResult['actionData']> = {}
  const unledCharges: UnledCharge[] = []
  /** Groups ("[Q EEE]?"): whether each one's first action played this time */
  const groupsPlayed = new Map<number, boolean>()
  /** Blocks ("{A Q? -> B E | B N1}", "{if …}", "{while …}") as they play */
  const ahead = createCooldownsAhead({
    actionReadyAt,
    cooldownFrames,
    cooldowns,
    kits,
    pendingSkillSpends,
    push,
    states,
  })
  const blocks = createRotationBlocks({
    actionReadyAt: ahead.readyAt,
    actions,
    bounds,
    ctxAt,
    energy,
    kits,
    live,
    members,
    notes,
    noted: (r) => r === Math.min(1, repeats - 1) || keep !== 'middle',
    optionalSkills,
    reactions,
    skipOptionalBursts,
    skippedOptionalBursts,
    states,
    warnings,
  })
  /** An optional action already found not ready when the action before it was cancelled */
  let decidedNotReady: RotationAction | undefined
  let swapReadyAt = 0
  /** The action before a written wait: the action after the wait respects its cancels */
  let animationLock:
    | { start: number; result: ActionResult; actor: CharacterKey }
    | undefined
  // one written action: the opener's (played once before the loops) or the loop's
  const playAction = (
    list: typeof flat,
    i: number,
    r: number,
    opener: boolean,
    /** An optional action's alternative: what comes after it (the action after the optional) */
    alternative?: { next: (typeof flat)[number] | undefined }
  ) => {
    const { characterKey, action } = list[i]
    // (a block's actions: only its part as decided, nothing of the other, not even a swap)
    if (!alternative) blocks.enter(list, i)
    if (!blocks.plays(list, i, live.now, { opener, r })) return
    // (a group's first action is not played until it is; an inner group's, left out with the
    // group around it, leaves its own out too)
    if (action.group !== undefined) groupsPlayed.set(action.group, false)
    // (the rest of a group, "[Q EEE]?": only when its first action played)
    if (action.inGroup !== undefined && !groupsPlayed.get(action.inGroup))
      return
    // (an alternative's own frames and timeline place: none of the written list's)
    const own = !opener && !alternative
    const kit = kits[characterKey]
    const recordOptionalSkill = (played: boolean) => {
      if (action.optional && action.kind === 'skill')
        optionalSkills.push({
          characterKey,
          text: action.text,
          t: live.now,
          rotationStart: bounds[r] ?? -1,
          played,
        })
    }
    // an action's alternative ("Q/N3": N3 when Q is not played), then on to what follows it
    const playOtherwise = (otherwise: RotationAction[]) => {
      // (a group's alternative is followed by what comes after the whole group)
      const after =
        afterGroup(list, i) ??
        (alternative
          ? alternative.next
          : opener
            ? flat[0]
            : loopNext || undefined)
      const alt = otherwise.map((a) => ({ characterKey, action: a }))
      for (const j of alt.keys())
        play(alt, j, r, opener, { next: alt[j + 1] ?? after })
    }
    // (a triggered hitlag on the acting character can lengthen the previous action: settle it)
    for (let settled = -1; settled !== live.now; ) {
      settled = live.now
      runUntil(live.now, true)
    }
    // after a wait, the next action still waits for the action before the wait to allow it
    if (animationLock && action.kind !== 'wait') {
      const lock = animationLock
      animationLock = undefined
      const until =
        lock.start +
        kitFramesInto(
          lock.result,
          characterKey !== lock.actor ? 'swap' : action.kind
        )
      if (until > live.now) {
        live.now = until
        runUntil(live.now, true)
      }
    }
    // A Burst every Nth rotation, not in this copy: only the member's short Burst plays (Varesa's
    // Volcanic Kablam, Flins' Thunderous Symphony, which spend part of the Energy); the full one is
    // left out, before any swap to it
    if (action.kind === 'burst' && action.onlyShort) {
      const short = kit?.shortBurstVariant
      const variant = short
        ? kit?.variant?.(
            ctxAt(live.now, characterKey),
            states.get(characterKey),
            action
          )
        : undefined
      if (!short || variant?.key !== short) {
        if (action.optional)
          skippedOptionalBursts.push({
            characterKey,
            t: live.now,
            cadence: true,
          })
        // (its alternative, "Q/N1", instead: the Burst is not used in this rotation)
        if (action.otherwise?.length) {
          if (r === Math.min(1, repeats - 1) || keep !== 'middle')
            notes.add(
              `${characterKey}'s ${action.text}: ${action.otherwise
                .filter((a) => a.inGroup === undefined)
                .map((a) => a.text)
                .join(' ')} was played in the rotations without the Burst.`
            )
          playOtherwise(action.otherwise)
        }
        return
      }
    }
    const swappedIn = characterKey !== live.onField
    if (swappedIn) {
      const last = live.currentAction
      const late = pressLate(
        swapLateness(
          playerSkill,
          last?.actor === live.onField ? last.kind : undefined
        )
      )
      const swapWaitStart = live.now
      for (;;) {
        const inReady =
          kit?.swapReadyAt?.(states.get(characterKey), live.now) ?? live.now
        const outReady =
          kits[live.onField]?.swapOutReadyAt?.(
            ctxAt(live.now, live.onField),
            states.get(live.onField)
          ) ?? live.now
        const until = Math.max(inReady, outReady)
        if (until <= live.now || live.now - swapWaitStart >= 30 * FPS) break
        live.now = Math.min(until, ...events.map((e) => e.t))
        runUntil(live.now, true)
      }
      if (live.now > swapWaitStart) {
        stalled.push({
          label: `swap ${characterKey}`,
          t: swapWaitStart,
          frames: live.now - swapWaitStart,
        })
        if (r === Math.min(1, repeats - 1))
          notes.add(
            `Waited ${((live.now - swapWaitStart) / FPS).toFixed(1)} s before swapping from ${live.onField} to ${characterKey}.`
          )
      }
      // Swapping has a 1 s cooldown. The old member stays active until the swap completes.
      const swapStart = Math.max(live.now, swapReadyAt)
      swaps.push({
        from: live.onField,
        to: characterKey,
        start: swapStart,
        frames: swapFrames,
        cooldown: swapStart - live.now,
        ...(late && { late }),
      })
      live.now = swapStart + swapFrames
      runUntil(live.now, true)
      const entry = completeSwap(characterKey, true)
      if (entry) {
        const frames = kitFramesInto(
          entry,
          action.kind === 'swap' ? 'swap' : action.kind
        )
        actions.push({ characterKey, text: 'Entry', start: live.now, frames })
        live.now += frames
        runUntil(live.now, true)
      } else if (
        (action.kind === 'swap' || action.kind === 'wait') &&
        r === Math.min(1, repeats - 1)
      ) {
        const why = kit?.noEntryReason?.(states.get(characterKey), live.now)
        if (why)
          notes.add(`${characterKey}: no entry action on this swap-in: ${why}.`)
      }
      // Zero-delay swap/entry tasks resolve before the new member's first
      // action. Otherwise a queued passive can observe a buff that the
      // following action creates and retroactively enable itself.
      runUntil(live.now, true)
    }
    if (!kit) return
    // a swap-only step: the swap (and any swap-in effect) was all of it
    if (action.kind === 'swap') {
      live.lastNormalActor = undefined
      return
    }
    if (action.kind === 'wait') {
      live.lastNormalActor = undefined
      // a walk ends the Normal Attack string (as any action but an attack); idle time does not
      if (action.walk) endString(live)
      const defaultFrames = finiteFrames(Math.round((action.count ?? 0) * FPS))
      // (a length that is not a number would never end the wait: 0 instead)
      const frames = finiteFrames(
        Math.max(0, (own ? frameOverrides[i] : undefined) ?? defaultFrames)
      )
      waits.push({
        characterKey,
        text: action.text,
        start: live.now,
        frames,
        index: own ? i : undefined,
        ...(opener && !alternative && { openerIndex: i }),
        ...(action.outOfRange && { outOfRange: true }),
        defaultFrames,
      })
      const during = kit.waitDuring?.(states.get(characterKey), live.now)
      if (during) waits[waits.length - 1].during = during
      kit.onWait?.(
        ctxAt(live.now, characterKey),
        states.get(characterKey),
        frames,
        action
      )
      // "PU": a Crystallize shard picked up by the member on the field (gcsim's pick_up_crystallize)
      if (action.shard)
        gearFx.pickShard(
          ctxAt(live.now, live.onField),
          live.onField,
          action.shard === 'any' ? undefined : action.shard
        )
      live.now += frames
      return
    }
    // Cooldowns and resource gates both wait, as native ActionReady does. A queued
    // reaction can fill a resource, expire a mode, or change the cooldown being checked.
    const waitStart = live.now
    const notReady =
      decidedNotReady === action ||
      (skipOptionalBursts(opener) && action.kind === 'burst' && action.optional)
    // (only a Burst that would play takes the replay's skip: its attempts count only those)
    const short =
      !notReady &&
      actionReadyAt(characterKey, action, live.now) <= live.now &&
      energy.skips(characterKey, action, actions, !!alternative)
    let decided = notReady || short
    let forStamina = false
    decidedNotReady = undefined
    for (;;) {
      const readyAt = decided
        ? Number.POSITIVE_INFINITY
        : actionReadyAt(characterKey, action, live.now)
      if (readyAt <= live.now || core.leavesOut(characterKey, action)) break
      // "E!": its Sacrificial weapon is taken to have reset the Skill (when it could have)
      if (action.assumeReset && action.kind === 'skill') {
        const reset = gearFx.assumeSacrificialReset(
          ctxAt(live.now, characterKey),
          characterKey
        )
        if (reset === 'reset' && !(decided = false)) continue
        if (r === Math.min(1, repeats - 1) || keep !== 'middle')
          notes.add(
            reset === 'none'
              ? `${characterKey}'s ${action.text}: no Sacrificial weapon to reset the Skill, so it plays as E?.`
              : `${characterKey}'s ${action.text}: the Sacrificial weapon's own cooldown was not over, so it plays as E?.`
          )
      }
      // an optional action ("E?"), or a Burst short of Energy (`energySkips`): used when ready,
      // else left out (as a sim's "if .skill.ready")
      if (
        action.optional ||
        short ||
        (alternative && action.kind === 'burst')
      ) {
        recordOptionalSkill(false)
        if (action.kind === 'burst') {
          const short = kit.shortBurstVariant
          const variant = short
            ? kit.variant?.(
                ctxAt(live.now, characterKey),
                states.get(characterKey),
                action
              )
            : undefined
          if (!short || variant?.key !== short)
            skippedOptionalBursts.push({
              characterKey,
              t: live.now,
              ...(opener && { opener: true }),
            })
        }
        if (action.otherwise?.length) {
          // its alternative instead ("Q?/N3"), then on to what follows it
          if (r === Math.min(1, repeats - 1) || keep !== 'middle')
            notes.add(
              `${characterKey}'s ${action.text}: ${action.otherwise
                .filter((a) => a.inGroup === undefined)
                .map((a) => a.text)
                .join(' ')} was played when it was not ready.`
            )
          playOtherwise(action.otherwise)
          return
        }
        if (r === Math.min(1, repeats - 1) || keep !== 'middle')
          notes.add(
            `${characterKey}'s ${action.text} was left out when it was not ready.`
          )
        return
      }
      if (live.now - waitStart >= 30 * FPS) {
        warnings.push(
          `${characterKey}: ${action.text} could not become ready within 30 seconds.`
        )
        return
      }
      forStamina =
        core.stamina.readyAt(characterKey, action, live.now) >= readyAt
      live.now = Math.min(readyAt, ...events.map((e) => e.t))
      runUntil(live.now, true)
    }
    if (live.now > waitStart) {
      stalled.push({
        label: `${characterKey} ${action.text}`,
        t: waitStart,
        frames: live.now - waitStart,
        ...(forStamina && { stamina: true }),
      })
      if (r === Math.min(1, repeats - 1))
        notes.add(
          `Waited ${((live.now - waitStart) / FPS).toFixed(1)} s for ${characterKey}'s ${action.text}${forStamina ? ' (not enough Stamina)' : ''}.`
        )
      // (a charge spent in the first rotations runs out later: Steady DPS waits from the 3rd)
      if (r === Math.min(1, repeats - 1) || keep !== 'middle') {
        const why = kit.waitNote?.(
          states.get(characterKey),
          action,
          waitStart,
          list
            .slice(0, i)
            .some(
              (x) =>
                x.characterKey === characterKey && x.action.kind === action.kind
            )
        )
        if (why) notes.add(why)
      }
    }
    const last = live.currentAction
    const late = pressLate(
      actionLateness(
        playerSkill,
        action,
        last?.actor === characterKey ? last : undefined,
        {
          swappedIn,
          waited: live.now > waitStart,
          cue: () =>
            !!kit.variant?.(
              ctxAt(live.now, characterKey),
              states.get(characterKey),
              action
            ),
        }
      )
    )
    const again = energy.skillsBefore(characterKey, action, actions, list, i)
    if (again.length)
      notes.add(
        `${characterKey} used E again while ${action.text} waited for Energy.`
      )
    for (const j of again.keys())
      play(again, j, r, opener, { next: again[j + 1] ?? list[i] })
    energy.waitFor(timeline, characterKey, action, actions, stalled)
    const actCtx = ctxAt(live.now, characterKey)
    // a mode or stance's version of the action has its own frame data and edits
    const variant = kit.variant?.(actCtx, states.get(characterKey), action)
    const prior = list[i - 1]
    const previous =
      prior?.characterKey === characterKey ? prior.action : undefined
    const frameKey = actionFrameKey(action, variant)
    const saved = frameData[characterKey]
    const inspect = recordFrames || saved
    const timingVariant = inspect
      ? kit.timingVariant?.(actCtx, states.get(characterKey), action)
      : undefined
    const profileKey = inspect
      ? actionFrameKey(action, timingVariant ?? variant) +
        frameSuffix(action, characterKey, previous, live.normalCounter, actCtx)
      : frameKey
    const edit = saved?.[profileKey] ?? saved?.[frameKey]
    gearFx.beforeAction(actCtx, characterKey, action)
    if (
      action.kind === 'plunge' &&
      (action.height || action.collision) &&
      !kit.plungeHeights
    )
      notes.add(
        `${characterKey}: high and low plunges and the collision hit are not modelled for this character; "${action.text}" played as the kit's usual plunge.`
      )
    // "N3-4": the string carries on from its 3rd hit, whatever came before
    if (action.kind === 'normal' && action.from)
      live.normalCounter = action.from - 1
    const state = states.get(characterKey)
    const unled = unledCharge(kit, actCtx, state, action, live, { opener, r })
    // (the kit's string says which, `normalSequence`; one hit that isn't of it is a special attack)
    if (action.kind === 'normal')
      live.normalBefore = (action.count ?? 1) > 1 ? 'open' : 'closed'
    const staminaCost = core.stamina.costOf(characterKey, action, live.now)
    const context = actionContext(
      actCtx,
      characterKey,
      action,
      variant?.key,
      profileKey,
      edit,
      recordFrames
    )
    const kitResult =
      unled && kit.dropsUnledCharge
        ? { frames: 0, failed: unled.warning }
        : kit.act(context, state, action, list[i - 1]?.action)
    if (!kitResult.failed) {
      const data = (actionData[characterKey] ??= {})
      data[frameKey] ??= {
        frames: kitResult.frames,
        framesInto: { ...kitResult.framesInto },
        action: {
          kind: action.kind,
          count: action.count,
          hold: action.hold,
          text: action.text,
        },
        ...(variant && { variant }),
      }
    }
    const result = frameResult(kitResult, edit)
    const trace = context.frameTrace
    if (trace) recordResult(trace, kitResult, timingVariant)
    if (action.kind !== 'normal') endString(live)
    const warning = result.failed ?? unled?.warning
    if (warning) {
      if (
        keep === 'all' ||
        keep === 'play' ||
        (keep === 'last2'
          ? r >= repeats - keepLast
          : r === Math.min(1, repeats - 1))
      ) {
        failedAt.push({ warning: warnings.length, rotation: r })
        warnings.push(warning)
        if (unled && warning === unled.warning) unledCharges.push(unled)
      }
      if (result.failed) return
    }
    core.stamina.pay(action, staminaCost, live.now, result.frames)
    if (action.group !== undefined) groupsPlayed.set(action.group, true)
    if (
      moonsign >= 2 &&
      !kits[characterKey]?.moonsign &&
      (action.kind === 'skill' || action.kind === 'burst')
    )
      ascendantGleam(windows, addWindow, characterKey, live.now)
    live.lastNormalActor = action.kind === 'normal' ? characterKey : undefined
    if (result.cooldown) {
      const { key, delay = 0, use } = result.cooldown
      // (the Skill's cooldown: 'skill', or 'skill<n>' for a kit whose Burst resets it, Kazuha's and
      // Arlecchino's; not Cyno's 'skillB' or Xilonen's 'skillRecast', which kits set themselves)
      if (/^skill\d*$/.test(key) && use !== false)
        skillUses.push({
          characterKey,
          t: live.now + delay,
          hold: !!action.hold,
        })
      ahead.start(characterKey, result.cooldown, live.now)
    }
    const after = opener ? flat[0] : loopNext || undefined
    let next: (typeof flat)[number] | typeof loopNext | undefined =
      list[i + 1] ?? (alternative ? alternative.next : after)
    const ctxNow = ctxAt(live.now, characterKey)
    gearFx.onAction(ctxNow, characterKey, action, result.normalStarts)
    const notifyParty = (f: number, sf: number) => {
      for (const m of members)
        kits[m]?.onPartyAction?.(
          ctxAt(live.now, m),
          states.get(m),
          characterKey,
          action,
          f,
          result.normalStarts,
          sf
        )
    }
    const earliestCancel = Math.min(
      result.frames,
      ...Object.values(result.framesInto ?? {}).filter((n) => n !== undefined)
    )
    grandAccord.onCast(ctxNow, characterKey, action.kind, earliestCancel)
    const minCancel = Math.min(
      earliestCancel,
      result.walkFrames ?? Number.POSITIVE_INFINITY
    )
    // (a block next, or a "while" block's next round: settle events up to earliest cancel first)
    const lookedAhead =
      !alternative && !result.duration && blocks.needsLookahead(list, i)
    if (lookedAhead) {
      notifyParty(result.frames, result.frames + 1)
      const at = live.now + minCancel
      runUntil(at, true)
      next = blocks.lookahead(list, i, at, { opener, r }, after)?.item ?? next
    }
    const nextKind =
      next && next.characterKey !== characterKey ? 'swap' : next?.action?.kind
    if (trace) trace.next = nextKind
    let frames = kitFramesInto(result, nextKind)
    let stateFrames = frames
    if (
      nextKind === 'wait' &&
      (next?.action?.walk ||
        (result.walkFrames !== undefined && !next?.action?.shard))
    ) {
      if (trace) trace.walk = true
      frames = result.walkFrames ?? result.frames
      stateFrames = frames
    } else if (nextKind === 'wait' && !result.duration) {
      frames = earliestCancel
      animationLock = { start: live.now, result, actor: characterKey }
      stateFrames = Math.max(frames, result.frames) + 1
    }
    if (!lookedAhead) notifyParty(frames, stateFrames)
    if (result.duration) {
      for (;;) {
        runUntil(live.now + frames, true)
        const updated = result.duration(nextKind)
        if (updated <= frames) break
        frames = updated
      }
    }
    // the next action is optional and has an alternative ("N2 D?/CA"): gcsim decides it when this
    // one can be cancelled, then cancels into what is played (the Charged Attack's frames)
    const alt = next?.action?.otherwise?.[0]
    if (
      next?.action?.optional &&
      alt &&
      nextKind === next.action.kind &&
      !result.duration
    ) {
      // (no event past where the fallback would start: it may start earlier)
      runUntil(
        live.now + Math.min(frames, kitFramesInto(result, alt.kind)),
        true
      )
      // ("E E!/N2": a Skill its Sacrificial weapon is taken to reset is played, after this one's
      // own cancel into it)
      const resets =
        !!next.action.assumeReset &&
        next.action.kind === 'skill' &&
        gearFx.canAssumeSacrificialReset(
          ctxAt(live.now + frames, characterKey),
          characterKey
        )
      if (
        !resets &&
        actionReadyAt(characterKey, next.action, live.now + frames) >
          live.now + frames
      ) {
        if (trace) trace.next = alt.kind
        frames = kitFramesInto(result, alt.kind)
        decidedNotReady = next.action
      }
    }
    const defaultFrames = frames
    const edited = own ? frameOverrides[i] : undefined
    if (edited !== undefined && Number.isFinite(edited))
      frames = Math.max(1, Math.round(edited))
    actions.push({
      characterKey,
      text: playedText(action),
      start: live.now,
      frames,
      index: own ? i : undefined,
      ...(opener && !alternative && { openerIndex: i }),
      defaultFrames,
      frameKey,
      ...(trace && { trace }),
      ...(variant && { variant }),
      ...(action.optional && { optional: true }),
      ...(alternative && action.kind === 'burst' && { fallback: true }),
      ...(isSkillAgain(action) && { energySkill: true }),
      ...(late && { late }),
    })
    recordOptionalSkill(true)
    live.currentAction = {
      actor: characterKey,
      kind: action.kind,
      before: last?.actor === characterKey ? last.kind : undefined,
      start: live.now,
      trace,
    }
    live.now += frames
    if (result.forcedSwap && result.forcedSwap !== live.onField) {
      swaps.push({
        from: live.onField,
        to: result.forcedSwap,
        start: live.now,
        frames: swapFrames,
        cooldown: 0,
        forced: true,
      })
      live.now += swapFrames
      runUntil(live.now, true)
      const to = result.forcedSwap
      const entry = completeSwap(to)
      if (entry) {
        const entryNext =
          next?.characterKey === to && next.action ? next.action.kind : 'swap'
        live.now += kitFramesInto(entry, entryNext)
        runUntil(live.now, true)
      }
    }
  }
  /** One written action, then where the play goes on: a "while" block's next round (none: the next) */
  const play = blocks.wrap(playAction)
  const recordOmittedBursts = (omitted = rotation.omittedOptionalBursts) => {
    for (const ck of Object.keys(omitted ?? {}) as CharacterKey[])
      for (let k = 0; k < (omitted?.[ck] ?? 0); k++)
        skippedOptionalBursts.push({
          characterKey: ck,
          t: live.now,
          cadence: true,
        })
  }

  return {
    actionData,
    actions,
    bounds,
    flat,
    nightsoulSpans,
    openerFlat,
    optionalSkills,
    play,
    recordOmittedBursts,
    skillUses,
    skippedOptionalBursts,
    stalled,
    swaps,
    unledCharges,
    waits,
  }
}

export type SimPlay = ReturnType<typeof createSimPlay>
