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
import { isShardDash } from './gear/crystallizeShards'
import { kitFramesInto } from './kits'
import { ascendantGleam } from './moonsignGleam'
import { playedText, type RotationAction } from './parse'
import { createPlayer, type LatePress } from './playerSkill'
import { createCooldownsAhead } from './simAhead'
import { createRotationBlocks } from './simBlocks'
import type { SimCore } from './simCore'
import { createCancels } from './simNext'
import { createNightsoulPoll } from './simNightsoul'
import type { SimTimeline } from './simTimeline'
import type { OnTime, StringPresses } from './simTooLate'
import { createTooLate, firstHits, noteString } from './simTooLate'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { actionFrameKey, patienceFrames } from './simulationTypes'
import { createWaits } from './simWaits'
import { afterGroup, flatActions, openerActions } from './timing'
import type { ActionResult } from './types'
import { FPS } from './types'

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
    onTime,
    repeats,
    rotation,
    skipOptionalBursts,
    strings,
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
    /** The same rotation played frame by frame */
    onTime: () => OnTime
    /** Where that play notes its strings */
    strings: StringPresses | undefined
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
    later,
    live,
    moonsign,
    notes,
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
  const player = createPlayer(playerSkill, swapFrames)
  const tooLate = player && createTooLate(timeline, core, { kits, onTime })
  /** A swap done: the member out, `to` on the field, and `to`'s entry action if it has one */
  const completeSwap = (to: CharacterKey, written = false) => {
    const from = live.onField
    tooLate?.swap()
    kits[from]?.onSwapOut?.(ctxAt(live.now, from), states.get(from))
    gearFx.onSwap(live.now, from, to, ctxAt(live.now, from))
    live.onField = to
    core.dashLock.swap(from, to, live.now)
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
  const { waits, wait } = createWaits(timeline, core, {
    frameOverrides,
    kits,
    player,
  })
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
  const cancels = createCancels(timeline, core, {
    actionReadyAt: ahead.readyAt,
    actions,
    blocks,
    energy,
    flat,
    kits,
    loopNext: loopNext || undefined,
    openerFlat,
    skipOptionalBursts,
  })
  let swapReadyAt = 0
  /** The action before a written wait: the action after the wait respects its cancels */
  let animationLock:
    | { start: number; result: ActionResult; actor: CharacterKey }
    | undefined
  let played: typeof animationLock
  // one written action: the opener's (played once before the loops) or the loop's
  const playAction = (
    list: typeof flat,
    i: number,
    r: number,
    opener: boolean,
    /** An optional action's alternative: what comes after it (the action after the optional) */
    alternative?: { next: (typeof flat)[number] | undefined }
  ) => {
    const { characterKey } = list[i]
    let { action } = list[i]
    // (a block's actions: only its part as decided, nothing of the other, not even a swap)
    if (!alternative && !cancels.passed.has(action)) blocks.enter(list, i)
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
    /** Whether a Burst played now is the member's short one */
    const isShort = () =>
      !!kit?.shortBurstVariant &&
      kit.variant?.(
        ctxAt(live.now, characterKey),
        states.get(characterKey),
        action
      )?.key === kit.shortBurstVariant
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
      const { actor, result, start } = animationLock
      const into = characterKey !== actor ? 'swap' : action.kind
      const until = () =>
        start +
        (live.currentAction?.paused ?? 0) +
        Math.max(kitFramesInto(result, into), result.duration?.(into) ?? 0)
      // (what plays instead of one left out waits for its own cancel)
      if (
        into === 'swap' ||
        !cancels.isLeftOut(characterKey, action, until(), opener)
      )
        while (until() > live.now) {
          live.now = until()
          runUntil(live.now, true)
        }
    }
    if (action.offTurn) return playOtherwise(action.otherwise ?? [])
    // A Burst every Nth rotation, not in this copy: only the member's short Burst plays (Varesa's
    // Volcano Kablam, Flins' Thunderous Symphony, which spend part of the Energy); the full one is
    // left out, before any swap to it
    if (action.kind === 'burst' && action.onlyShort && !isShort()) {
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
    const swappedIn = characterKey !== live.onField
    if (swappedIn) {
      const leaving = live.onField
      const fetch = gearFx
        .fetchShard(ctxAt(live.now, leaving), leaving)
        .map((a) => ({ characterKey: leaving, action: a }))
      if (fetch.length) {
        animationLock = played
        notes.add(
          `${leaving} dashes to a Crystallize shard before leaving the field.`
        )
      }
      for (const j of fetch.keys())
        play(fetch, j, r, opener, { next: fetch[j + 1] ?? list[i] })
      animationLock = undefined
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
        live.now = Math.min(until, events.nextAt())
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
      const ready = Math.max(live.now, swapReadyAt)
      const press = player?.swap(live.onField, ready, {
        waited: live.now > swapWaitStart,
        cooling: ready > live.now,
      })
      const swapStart = ready + (press?.late ?? 0)
      swaps.push({
        from: live.onField,
        to: characterKey,
        start: swapStart,
        frames: swapFrames,
        cooldown: ready - live.now,
        ...press,
      })
      if (live.currentAction) live.currentAction.waitFrom ??= swapStart
      live.now = swapStart + swapFrames
      live.doing = undefined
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
    const place = alternative ? undefined : { list, i, opener, rotation: r }
    if (action.kind === 'wait') {
      if (place && tooLate?.ready(place)) return
      return wait(characterKey, action, {
        index: own ? i : undefined,
        ...(opener && !alternative && { openerIndex: i }),
      })
    }
    // Cooldowns and resource gates both wait, as native ActionReady does. A queued
    // reaction can fill a resource, expire a mode, or change the cooldown being checked.
    const waitStart = live.now
    /** Until when an optional action is waited for ("Q?1") */
    const deadline = waitStart + patienceFrames(action)
    const notReady =
      cancels.leftOut.delete(action) ||
      (skipOptionalBursts(opener) && action.kind === 'burst' && action.optional)
    // (only a Burst that would play takes the replay's skip: its attempts count only those)
    const short =
      !notReady &&
      actionReadyAt(characterKey, action, live.now) <= deadline &&
      energy.skips(characterKey, action, actions, !!alternative)
    const override = own ? frameOverrides[i] : undefined
    const edited =
      override !== undefined && Number.isFinite(override)
        ? Math.max(1, Math.round(override))
        : undefined
    const told = edited !== undefined
    let decided = notReady || short
    let forStamina = false
    let press: LatePress | undefined
    for (;;) {
      const readyAt = decided
        ? Number.POSITIVE_INFINITY
        : actionReadyAt(characterKey, action, live.now)
      if (core.leavesOut(characterKey, action)) break
      if (readyAt <= live.now) {
        if (place && tooLate?.ready(place)) {
          animationLock = played
          if (press) player?.goesOn()
          return
        }
        if (!player || press) break
        press = player.press(
          characterKey,
          kit,
          states.get(characterKey),
          action,
          live.now,
          { waited: live.now > waitStart, told }
        )
        if (!press) break
        runUntil((live.now += press.late), true)
        continue
      }
      // (it ended while the press came: what follows waits for the action before it)
      if (press) {
        animationLock = played
        player?.goesOn()
        press = undefined
      }
      if (place && tooLate?.notReady(place, readyAt)) {
        animationLock = played
        return
      }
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
        (action.optional && readyAt > deadline) ||
        short ||
        (alternative && action.kind === 'burst')
      ) {
        recordOptionalSkill(false)
        // (waited for in vain: what follows waits for the action before it)
        if (action.patience && live.now > waitStart) {
          animationLock = played
          stalled.push({
            label: `${characterKey} ${action.text}`,
            t: waitStart,
            frames: live.now - waitStart,
          })
        }
        if (action.kind === 'burst' && !isShort())
          skippedOptionalBursts.push({
            characterKey,
            t: live.now,
            ...(opener && { opener: true }),
          })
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
      if (!action.patience && live.now - waitStart >= 30 * FPS) {
        warnings.push(
          `${characterKey}: ${action.text} could not become ready within 30 seconds.`
        )
        return
      }
      forStamina =
        core.stamina.readyAt(characterKey, action, live.now) >= readyAt
      live.now = Math.min(readyAt, events.nextAt())
      runUntil(live.now, true)
    }
    const waited = live.now - waitStart - (press?.late ?? 0)
    if (waited > 0) {
      stalled.push({
        label: `${characterKey} ${action.text}`,
        t: waitStart,
        frames: waited,
        ...(forStamina && { stamina: true }),
      })
      if (r === Math.min(1, repeats - 1))
        notes.add(
          `Waited ${(waited / FPS).toFixed(1)} s for ${characterKey}'s ${action.text}${forStamina ? ' (not enough Stamina)' : action.kind === 'dash' ? ' (no third dash in a row)' : ''}.`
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
    const again = energy.skillsBefore(characterKey, action, actions, list, i)
    if (again.length)
      notes.add(
        `${characterKey} used E again while ${action.text} waited for Energy.`
      )
    for (const j of again.keys())
      play(again, j, r, opener, { next: again[j + 1] ?? list[i] })
    energy.waitFor(timeline, characterKey, action, actions, stalled)
    const hits = place && !told && tooLate?.hits(place)
    if (hits) action = firstHits(action, hits)
    const actCtx = ctxAt(live.now, characterKey)
    // a mode or stance's version of the action has its own frame data and edits
    const variant = kit.variant?.(actCtx, states.get(characterKey), action)
    live.late = press?.late ?? 0
    const { doing } = live
    const previous =
      doing && (action.kind === 'plunge' || live.now - live.late <= doing.until)
        ? doing.action
        : undefined
    const frameKey = actionFrameKey(action, variant)
    const saved = frameData[characterKey]
    const inspect = recordFrames || saved
    const timingVariant = inspect
      ? kit.timingVariant?.(actCtx, states.get(characterKey), action, previous)
      : undefined
    const profileKey = inspect
      ? actionFrameKey(action, timingVariant ?? variant) +
        frameSuffix(
          action,
          characterKey,
          previous,
          (variant && live.stanceCounter) || live.normalCounter,
          actCtx
        )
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
      live.normalCounter = live.stanceCounter = action.from - 1
    const state = states.get(characterKey)
    const unled = unledCharge(kit, actCtx, state, action, live, { opener, r })
    // (the kit's string says which, `normalSequence`; one hit that isn't of it is a special attack)
    if (action.kind === 'normal')
      live.normalBefore = (action.count ?? 1) > 1 ? 'open' : 'closed'
    const staminaCost = core.stamina.costOf(characterKey, action, live.now)
    if (core.limitedDash(characterKey, action, live.now))
      core.dashLock.dash(characterKey, live.now)
    const context = actionContext(
      actCtx,
      characterKey,
      action,
      variant?.key,
      profileKey,
      edit,
      recordFrames
    )
    later.length = 0
    const kitResult =
      unled && kit.dropsUnledCharge
        ? { frames: 0, failed: unled.warning }
        : kit.act(context, state, action, previous)
    live.queueDelay = 0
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
    const ctxNow = ctxAt(live.now, characterKey)
    gearFx.onAction(ctxNow, characterKey, action, result.normalStarts)
    const earliestCancel = Math.min(
      result.frames,
      ...Object.values(result.framesInto ?? {}).filter((n) => n !== undefined)
    )
    grandAccord.onCast(ctxNow, characterKey, action.kind, earliestCancel)
    const cancel = cancels.decide({
      action,
      alternative,
      characterKey,
      earliestCancel,
      edited,
      i,
      list,
      notifyParty: (f, sf) => {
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
      },
      opener,
      r,
      result,
      trace,
    })
    const { frames: defaultFrames, next } = cancel
    const frames = edited ?? defaultFrames
    player?.pressed(characterKey, action, result, live.now, told)
    if (strings && place && action.kind === 'normal')
      noteString(strings, place, result)
    tooLate?.plays(characterKey, variant?.mode)
    played = { start: live.now, result, actor: characterKey }
    animationLock = cancel.waits ? played : undefined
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
      ...(action.every && { every: action.every }),
      ...(action.patience && {
        patience: Math.max(0, deadline - waitStart - waited),
      }),
      ...(alternative && action.kind === 'burst' && { fallback: true }),
      ...(isSkillAgain(action) && { energySkill: true }),
      ...(isShardDash(action) && { shardDash: true }),
      ...press,
    })
    recordOptionalSkill(true)
    live.currentAction = {
      actor: characterKey,
      start: live.now,
      paused: cancel.pause,
      trace,
    }
    if (trace && cancel.pause)
      trace.extension = (trace.extension ?? 0) + cancel.pause
    live.doing = {
      action,
      until:
        live.now +
        cancel.pause +
        Math.max(frames, result.stateFrames ?? result.frames),
    }
    live.now += frames + cancel.pause
    if (result.forcedSwap && result.forcedSwap !== live.onField) {
      swaps.push({
        from: live.onField,
        to: result.forcedSwap,
        start: live.now,
        frames: swapFrames,
        cooldown: 0,
        forced: true,
      })
      live.currentAction.waitFrom = live.now
      live.now += swapFrames
      live.doing = undefined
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
    leftOut: tooLate?.leftOut ?? [],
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
