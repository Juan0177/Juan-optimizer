import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { isSkillAgain, skillsBeforeBurst, waitForEnergy } from './energyWait'
import { kitFramesInto } from './kits'
import type { RotationAction } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { actionFrameKey } from './simulationTypes'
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
    energySkills,
    energyWaits,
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
  }: {
    energySkills: SimulationRequest['energySkills']
    energyWaits: SimulationRequest['energyWaits']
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
  }
) {
  const {
    addWindow,
    codexConsumed,
    cooldownFrames,
    cooldowns,
    events,
    live,
    moonsign,
    notes,
    pendingSkillSpends,
    push,
    runUntil,
    setState,
    states,
    warnings,
    failedAt,
    windows,
  } = timeline
  const {
    actionReadyAt,
    ctxAt,
    gearFx,
    geoTeam,
    natlan,
    nightsoulCtx,
    refreshGeoResonance,
    reportedConsumption,
  } = core

  const flat: { characterKey: CharacterKey; action: RotationAction }[] = []
  for (const step of rotation.steps)
    for (const action of step.actions)
      flat.push({ characterKey: step.characterKey, action })
  const loopTo = rotation.loopsTo ?? rotation.steps[0]?.characterKey
  const openerFlat: typeof flat = (rotation.opener ?? []).flatMap((step) =>
    step.actions.map((action) => ({ characterKey: step.characterKey, action }))
  )

  const bounds: number[] = []
  const previousNightsoul = new Map<
    CharacterKey,
    { active: boolean; points: number }
  >()
  const nightsoulSpans: NonNullable<SimulationResult['nightsoulSpans']> = []
  const openNightsoul = new Map<CharacterKey, (typeof nightsoulSpans)[number]>()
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
      setState(
        frame,
        m,
        ['ObsidianCodex', '2NightsoulBlessing'],
        next.active && m === live.onField ? 'on' : ''
      )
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
  /** Groups ("[Q EEE]?"): whether each one's first action played this time */
  const groupsPlayed = new Map<number, boolean>()
  /** An optional action already found not ready when the action before it was cancelled */
  let decidedNotReady: RotationAction | undefined
  let swapReadyAt = 0
  /** The action before a written wait: the action after the wait respects its cancels */
  let animationLock:
    | { start: number; result: ActionResult; actor: CharacterKey }
    | undefined
  // one written action: the opener's (played once before the loops) or the loop's
  const play = (
    list: typeof flat,
    i: number,
    r: number,
    opener: boolean,
    /** An optional action's alternative: what comes after it (the action after the optional) */
    alternative?: { next: (typeof flat)[number] | undefined }
  ) => {
    const { characterKey, action } = list[i]
    // (the rest of a group, "[Q EEE]?": only when its first action played)
    if (action.inGroup !== undefined && !groupsPlayed.get(action.inGroup))
      return
    if (action.group !== undefined) groupsPlayed.set(action.group, false)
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
        list
          .slice(i + 1)
          .find(
            (x) =>
              action.group === undefined || x.action.inGroup !== action.group
          ) ??
        (alternative
          ? alternative.next
          : opener
            ? flat[0]
            : loopTo
              ? { characterKey: loopTo, action: flat[0]?.action }
              : undefined)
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
    if (characterKey !== live.onField) {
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
      })
      live.now = swapStart + swapFrames
      runUntil(live.now, true)
      const prev = kits[live.onField]
      prev?.onSwapOut?.(ctxAt(live.now, live.onField), states.get(live.onField))
      gearFx.onSwap(
        live.now,
        live.onField,
        characterKey,
        ctxAt(live.now, live.onField)
      )
      const from = live.onField
      live.onField = characterKey
      refreshGeoResonance(live.now)
      for (const member of members)
        kits[member]?.onPartySwap?.(
          ctxAt(live.now, member),
          states.get(member),
          from,
          live.onField
        )
      live.normalCounter = 0
      live.lastNormalActor = undefined
      swapReadyAt = live.now + FPS
      const entry = kit?.onSwapIn?.(
        ctxAt(live.now, characterKey),
        states.get(characterKey)
      )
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
      // a walk ends the Normal Attack string (gcsim resets it on any action but an attack); idle
      // time does not
      if (action.walk) live.normalCounter = 0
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
      live.now += frames
      return
    }
    // A Burst every Nth rotation, not in this copy: only the member's short Burst plays (Varesa's
    // Volcanic Kablam, Flins' Thunderous Symphony, which spend part of the Energy); the full one is
    // left out
    if (action.kind === 'burst' && action.onlyShort) {
      const short = kit.shortBurstVariant
      const variant = short
        ? kit.variant?.(
            ctxAt(live.now, characterKey),
            states.get(characterKey),
            action
          )
        : undefined
      if (!short || variant?.key !== short) {
        if (action.optional)
          skippedOptionalBursts.push({ characterKey, t: live.now })
        // (its alternative, "Q/N1", instead: the Burst is not used in this rotation)
        if (action.otherwise?.length) {
          if (r === Math.min(1, repeats - 1) || keep !== 'middle')
            notes.add(
              `${characterKey}'s ${action.text}: ${action.otherwise.map((a) => a.text).join(' ')} was played in the rotations without the Burst.`
            )
          playOtherwise(action.otherwise)
        }
        return
      }
    }
    // Cooldowns and resource gates both wait, as native ActionReady does. A queued
    // reaction can fill a resource, expire a mode, or change the cooldown being checked.
    const waitStart = live.now
    const decided =
      decidedNotReady === action ||
      (skipOptionalBursts(opener) && action.kind === 'burst' && action.optional)
    decidedNotReady = undefined
    for (;;) {
      const readyAt = decided
        ? Number.POSITIVE_INFINITY
        : actionReadyAt(characterKey, action, live.now)
      if (readyAt <= live.now) break
      // "E!": its Sacrificial weapon is taken to have reset the Skill (when it could have)
      if (action.assumeReset && action.kind === 'skill') {
        const reset = gearFx.assumeSacrificialReset(
          ctxAt(live.now, characterKey),
          characterKey
        )
        if (reset === 'reset') continue
        if (r === Math.min(1, repeats - 1) || keep !== 'middle')
          notes.add(
            reset === 'none'
              ? `${characterKey}'s ${action.text}: no Sacrificial weapon to reset the Skill, so it plays as E?.`
              : `${characterKey}'s ${action.text}: the Sacrificial weapon's own cooldown was not over, so it plays as E?.`
          )
      }
      // an optional action ("E?"): used when ready, else left out (as a sim's "if .skill.ready")
      if (action.optional) {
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
            skippedOptionalBursts.push({ characterKey, t: live.now })
        }
        if (action.otherwise?.length) {
          // its alternative instead ("Q?/N3"), then on to what follows it
          if (r === Math.min(1, repeats - 1) || keep !== 'middle')
            notes.add(
              `${characterKey}'s ${action.text}: ${action.otherwise.map((a) => a.text).join(' ')} was played when it was not ready.`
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
      live.now = Math.min(readyAt, ...events.map((e) => e.t))
      runUntil(live.now, true)
    }
    if (live.now > waitStart) {
      stalled.push({
        label: `${characterKey} ${action.text}`,
        t: waitStart,
        frames: live.now - waitStart,
      })
      if (r === Math.min(1, repeats - 1))
        notes.add(
          `Waited ${((live.now - waitStart) / FPS).toFixed(1)} s for ${characterKey}'s ${action.text}.`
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
    const again = skillsBeforeBurst(energySkills, characterKey, action, actions)
    if (again.length)
      notes.add(
        `${characterKey} used E again while ${action.text} waited for Energy.`
      )
    for (const j of again.keys())
      play(again, j, r, opener, { next: again[j + 1] ?? list[i] })
    waitForEnergy(timeline, energyWaits, characterKey, action, actions, stalled)
    if (action.group !== undefined) groupsPlayed.set(action.group, true)
    const actCtx = ctxAt(live.now, characterKey)
    // a mode or stance's version of the action has its own frame data and edits
    const variant = kit.variant?.(actCtx, states.get(characterKey), action)
    const frameKey = actionFrameKey(action, variant)
    const edit = frameData[characterKey]?.[frameKey]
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
    const kitResult = kit.act(
      edit?.hitDelay
        ? {
            ...actCtx,
            hit: (d, h) => actCtx.hit(d + edit.hitDelay!, h),
          }
        : actCtx,
      states.get(characterKey),
      action,
      list[i - 1]?.action
    )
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
    // An edited length shifts the action's own cancels by as much (unless a cancel is edited)
    const shift =
      edit?.frames !== undefined ? edit.frames - kitResult.frames : 0
    const result: ActionResult = edit
      ? {
          ...kitResult,
          frames: edit.frames ?? kitResult.frames,
          ...(kitResult.walkFrames !== undefined && {
            walkFrames: Math.max(0, kitResult.walkFrames + shift),
          }),
          framesInto: {
            ...Object.fromEntries(
              Object.entries(kitResult.framesInto ?? {}).map(([k, v]) => [
                k,
                Math.max(0, (v ?? 0) + shift),
              ])
            ),
            ...edit.framesInto,
          },
        }
      : kitResult
    if (action.kind !== 'normal') live.normalCounter = 0
    if (result.failed) {
      if (
        keep === 'all' ||
        keep === 'play' ||
        (keep === 'last2'
          ? r >= repeats - keepLast
          : r === Math.min(1, repeats - 1))
      ) {
        failedAt.push({ warning: warnings.length, rotation: r })
        warnings.push(result.failed)
      }
      return
    }
    // Moonsign: Ascendant Gleam. With two or more Moonsign members, a member who is not one
    // gives the party Lunar reaction DMG (from its own stats) for 20 s after its Skill or Burst;
    // one at a time, the latest one's (kqmsim: the newest replaces it)
    if (
      moonsign >= 2 &&
      !kits[characterKey]?.moonsign &&
      (action.kind === 'skill' || action.kind === 'burst')
    ) {
      for (const w of windows)
        if (
          w.path[1] === 'moonsignAfterSkillBurst' &&
          w.owner !== characterKey &&
          w.start <= live.now &&
          live.now < w.end
        )
          w.end = live.now
      addWindow({
        owner: characterKey,
        path: [characterKey, 'moonsignAfterSkillBurst'],
        value: 'on',
        start: live.now,
        end: live.now + 20 * FPS,
      })
    }
    live.lastNormalActor = action.kind === 'normal' ? characterKey : undefined
    if (result.cooldown) {
      const { key, frames, delay = 0, use } = result.cooldown
      const at = live.now + delay
      // (the Skill's cooldown: 'skill', or 'skill<n>' for a kit whose Burst resets it, Kazuha's and
      // Arlecchino's; not Cyno's 'skillB' or Xilonen's 'skillRecast', which kits set themselves)
      const skill = /^skill\d*$/.test(key)
      if (skill && use !== false)
        skillUses.push({ characterKey, t: at, hold: !!action.hold })
      const spend = () =>
        cooldowns.spend(
          `${characterKey}.${key}`,
          at,
          cooldownFrames(key, frames, characterKey, at)
        )
      if (delay && skill) {
        const pending = { cancelled: false }
        pendingSkillSpends.set(characterKey, pending)
        push(at, () => {
          if (pendingSkillSpends.get(characterKey) === pending)
            pendingSkillSpends.delete(characterKey)
          if (!pending.cancelled) spend()
        })
      } else if (delay) push(at, spend)
      else spend()
    }
    const next =
      list[i + 1] ??
      (alternative
        ? alternative.next
        : opener
          ? flat[0]
          : loopTo
            ? { characterKey: loopTo, action: flat[0]?.action }
            : undefined)
    const nextKind =
      next && next.characterKey !== characterKey ? 'swap' : next?.action?.kind
    gearFx.onAction(
      ctxAt(live.now, characterKey),
      characterKey,
      action,
      result.normalStarts
    )
    let frames = kitFramesInto(result, nextKind)
    let stateFrames = frames
    // gcsim queues the next item once the action reaches its earliest cancel (CanQueueAfter):
    // a written wait starts there, and the action after it is held until this one allows it
    if (
      nextKind === 'wait' &&
      (next?.action?.walk || result.walkFrames !== undefined)
    ) {
      // (a wait that is a walk: it starts at the action's walk cancel and ends it there, as an
      // action of its own)
      frames = result.walkFrames ?? result.frames
      stateFrames = frames
    } else if (nextKind === 'wait' && !result.duration) {
      frames = Math.min(
        result.frames,
        ...Object.values(result.framesInto ?? {}).filter(
          (n): n is number => n !== undefined
        )
      )
      animationLock = { start: live.now, result, actor: characterKey }
      // its state (e.g. a normal attack's) lasts through the wait to the animation's end (gcsim
      // ends it once the time passed exceeds AnimationLength: one frame after)
      stateFrames = Math.max(frames, result.frames) + 1
    }
    // Notify action watchers before a growing channel runs any events, so Raincutter/Oz
    // stop observing the previous normal-attack state immediately.
    for (const m of members)
      kits[m]?.onPartyAction?.(
        ctxAt(live.now, m),
        states.get(m),
        characterKey,
        action,
        frames,
        result.normalStarts,
        stateFrames
      )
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
      runUntil(live.now + frames, true)
      if (
        actionReadyAt(characterKey, next.action, live.now + frames) >
        live.now + frames
      ) {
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
      // (a group's first action as itself, "Q?" in "[Q EEE]?"; an action with an alternative,
      // "Q/N3", as what was played, "Q")
      text:
        action.leadText !== undefined
          ? `${action.leadText.replace(/\?$/, '')}?`
          : action.otherwise?.length
            ? action.text.slice(0, action.text.indexOf('/')).replace(/\?$/, '')
            : action.text,
      start: live.now,
      frames,
      index: own ? i : undefined,
      ...(opener && !alternative && { openerIndex: i }),
      defaultFrames,
      frameKey,
      ...(variant && { variant }),
      ...(action.optional && { optional: true }),
      ...(isSkillAgain(action) && { energySkill: true }),
    })
    recordOptionalSkill(true)
    live.currentAction = { actor: characterKey, start: live.now }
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
      kits[live.onField]?.onSwapOut?.(
        ctxAt(live.now, live.onField),
        states.get(live.onField)
      )
      gearFx.onSwap(
        live.now,
        live.onField,
        result.forcedSwap,
        ctxAt(live.now, live.onField)
      )
      const from = live.onField
      live.onField = result.forcedSwap
      refreshGeoResonance(live.now)
      for (const member of members)
        kits[member]?.onPartySwap?.(
          ctxAt(live.now, member),
          states.get(member),
          from,
          live.onField
        )
      live.normalCounter = 0
      swapReadyAt = live.now + FPS
      const entry = kits[live.onField]?.onSwapIn?.(
        ctxAt(live.now, live.onField),
        states.get(live.onField)
      )
      if (entry) {
        live.now += kitFramesInto(
          entry,
          next?.characterKey === live.onField ? next.action.kind : 'swap'
        )
        runUntil(live.now, true)
      }
    }
  }
  const recordOmittedBursts = (omitted = rotation.omittedOptionalBursts) => {
    for (const ck of Object.keys(omitted ?? {}) as CharacterKey[])
      for (let k = 0; k < (omitted?.[ck] ?? 0); k++)
        skippedOptionalBursts.push({ characterKey: ck, t: live.now })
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
    waits,
  }
}

export type SimPlay = ReturnType<typeof createSimPlay>
