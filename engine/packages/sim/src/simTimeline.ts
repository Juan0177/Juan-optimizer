import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { refKey } from './buffWindows'
import type { Health } from './health'
import type { RotationAction } from './parse'
import { elementalReactions } from './reactions'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { TeamCooldowns } from './skillResets'
import type {
  HitElement,
  SimBuffOwner,
  SimBuffSnapshot,
  SimBuffWindow,
  SimContext,
  SimHit,
  SimResourceDisplay,
  SimResourceWindow,
} from './types'
import type { InfusionSource } from './weaponInfusion'
import type { WornGear } from './wornGear'

/** Native queues run enemy tasks, character tasks, then core tasks each frame. */
export type Event = {
  t: number
  priority: number
  seq: number
  run: (t: number) => void
}

/** Whether a buff is a Nightsoul's Blessing by its name (names are few, windows thousands) */
const nightsoulNames = new Map<string, boolean>()
const isNightsoul = (name = '') => {
  let is = nightsoulNames.get(name)
  if (is === undefined)
    nightsoulNames.set(name, (is = /nightsoul|nsBlessing/i.test(name)))
  return is
}

/** What the simulation's steps share while it runs */
export interface SimLive {
  now: number
  /** The written rotation being played, its repeats and copies counted on (-1: the opener) */
  rotation: number
  onField: CharacterKey
  /** The action being played (its actor and start), for triggered hitlag that lengthens it */
  currentAction:
    | {
        actor: CharacterKey
        kind: RotationAction['kind']
        /** The actor's own action before it, when it played one just before */
        before?: RotationAction['kind']
        start: number
        trace?: SimContext['frameTrace']
        /** A written wait after it: when it began */
        waitFrom?: number
        /** How long triggered hitlag has held it, in that wait too */
        paused?: number
      }
    | undefined
  /** The action whose cancel is being decided, its events settled ahead, and what its pauses add */
  ahead: { actor: CharacterKey; start: number; pause: number } | undefined
  /** What the member on the field did last since swapping in, and its animation's last frame */
  doing: { action: RotationAction; until: number } | undefined
  normalCounter: number
  /** The same for a stance that counts its attacks apart (`normalSequence`) */
  stanceCounter: number
  /**
   * The Normal Attack right before, a wait aside: its string goes on (`open`), or not (`closed`: its
   * last hit, or a special attack on the button)
   */
  normalBefore: 'open' | 'closed' | undefined
  lastNormalActor: CharacterKey | undefined
  /** HP and Bond of Life: always kept, in Max HP units (1) when HP isn't tracked */
  health: Health | undefined
  /** HP is tracked (the run has the team's stats): heals, drains and HP reads take effect */
  healthTracked: boolean
  healthFrame: number
  resourcePolling: boolean
  /** The frame of the event being run (a zero-delay hit queued from it lands next, as gcsim's
   * QueueAttack with no delay applies at once, before other tasks queued for that frame) */
  processingT: number | undefined
  /** Frames until the press of a grouped string whose hits are being scheduled (`queueFrom`) */
  queueDelay: number
  /** How long triggered hitlag has held the actions on the field so far */
  held: number
}

/**
 * The simulation's clock and records: the event queue, buff windows and states, cooldowns,
 * pauses, auras and the members' kit states
 */
export function createSimTimeline({
  auraTimeline,
  auraTrace,
  constellations,
  elements,
  freezeImmune,
  innateAura,
  kits,
  members,
  gear,
  pickReset,
  reactions: reactionsOption,
  rotation,
}: {
  auraTimeline: SimulationRequest['auraTimeline']
  auraTrace: SimulationRequest['auraTrace']
  constellations: SimulationRequest['constellations']
  elements: SimulationRequest['elements']
  freezeImmune: NonNullable<SimulationRequest['freezeImmune']>
  innateAura: SimulationRequest['innateAura']
  kits: NonNullable<SimulationRequest['kits']>
  members: SimulationRequest['members']
  gear: WornGear
  pickReset: NonNullable<SimulationRequest['pickReset']>
  reactions: SimulationRequest['reactions']
  rotation: SimulationRequest['rotation']
}) {
  const live: SimLive = {
    now: 0,
    rotation: -1,
    onField:
      rotation.opener?.[0]?.characterKey ??
      rotation.steps[0]?.characterKey ??
      members[0],
    currentAction: undefined,
    ahead: undefined,
    doing: undefined,
    normalCounter: 0,
    stanceCounter: 0,
    normalBefore: undefined,
    lastNormalActor: undefined,
    health: undefined,
    healthTracked: false,
    healthFrame: 0,
    resourcePolling: true,
    processingT: undefined,
    queueDelay: 0,
    held: 0,
  }
  const notes = new Set<string>()
  const warnings = [...rotation.warnings]
  /** The warnings of actions that failed: their index in `warnings`, the rotation they failed in */
  const failedAt: NonNullable<SimulationResult['failedAt']> = []
  const unsupported = members.filter((m) => !kits[m])
  const moonsign = members.reduce((n, m) => n + (kits[m]?.moonsign ?? 0), 0)
  const states = new Map<CharacterKey, unknown>(
    members.map((m) => [m, kits[m]?.init?.()])
  )
  const events: Event[] = []
  let seq = 0
  /** What the later presses of the string being played scheduled, by the frame each starts */
  const later: { from: number; move: (by: number) => void }[] = []
  /** Something for frame `t` was scheduled: `move` takes it along with its press (`queueFrom`) */
  const movesWithPress = (t: number, move: (by: number) => void) => {
    const from = live.now + live.queueDelay
    if (live.queueDelay > 0 && t >= from) later.push({ from, move })
  }
  const push = (t: number, run: Event['run'], priority = 2) => {
    const event = { t, priority, seq: seq++, run }
    events.push(event)
    movesWithPress(t, (by) => {
      event.t += by
    })
  }
  /** Triggered hitlag at `t` holds the action on the field: its later presses start `by` later */
  const holdAction = (t: number, by: number) => {
    live.held += by
    for (const item of later)
      if (item.from >= t) {
        item.from += by
        item.move(by)
      }
  }
  const hits: SimHit[] = []
  /** `SimHit.tried` */
  const tried: SimHit[] = []
  const windows: SimBuffWindow[] = []
  const windowsByRef = new Map<string, SimBuffWindow[]>()
  /**
   * The attack-speed windows among them: every context reads its attack speed from these, and a
   * context is made each frame for every Natlan member (the Nightsoul poll), so scanning all the
   * windows each time was most of a rotation's play
   */
  const speedWindows: SimBuffWindow[] = []
  /** Those of a Nightsoul's Blessing, asked for by every reaction and each frame alike */
  const nightsoulWindows: SimBuffWindow[] = []
  /** Those `windowOn` was asked for, by their buff's name */
  const named = new Map<string, SimBuffWindow[]>()
  const addWindow = (w: SimBuffWindow) => {
    windows.push(w)
    const key = refKey(w)
    const own = windowsByRef.get(key)
    if (own) own.push(w)
    else windowsByRef.set(key, [w])
    if (
      w.path[1] === '_attackSpeed' ||
      w.path[1] === '_selfAttackSpeed' ||
      w.path[1] === '_normalAttackSpeed'
    )
      speedWindows.push(w)
    if (isNightsoul(w.path[1])) nightsoulWindows.push(w)
    named.get(w.path[1])?.push(w)
  }
  /**
   * Obsidian Codex's 4-piece window (6 s) for an on-field member who consumed Nightsoul points at
   * frame `t`. A draining blessing consumes every frame, so a window still running is extended
   * (the same frames covered) instead of one more window each frame, thousands a rotation
   */
  const codexWindows = new Map<CharacterKey, SimBuffWindow>()
  const codexConsumed = (member: CharacterKey, t: number) => {
    const last = codexWindows.get(member)
    if (last && last.start <= t && t <= last.end) {
      last.end = Math.max(last.end, t + 360)
      return
    }
    const next = {
      owner: member,
      path: ['ObsidianCodex', '4NightsoulConsume'],
      value: 'on',
      start: t,
      end: t + 360,
    }
    codexWindows.set(member, next)
    addWindow(next)
  }
  /** A state that lasts until changed (`SimContext.state`), from frame `t` */
  const setState = (
    t: number,
    owner: SimBuffOwner,
    path: string[],
    value: string,
    snapshot?: readonly SimBuffSnapshot[]
  ) => {
    const key = refKey({ owner, path })
    const previous = liveStates.get(key)
    if (previous?.value === value) return
    if (previous) previous.end = t
    const next: SimBuffWindow = {
      owner,
      path,
      value,
      start: t,
      end: Number.MAX_SAFE_INTEGER,
      ...(value && snapshot?.length
        ? { snapshot, snapshotT: t, snapshotOnField: live.onField }
        : {}),
    }
    liveStates.set(key, next)
    addWindow(next)
  }
  const liveStates = new Map<string, SimBuffWindow>()
  const resources: SimResourceWindow[] = []
  /** Reads the kits' meters up to a frame, as time moves (the play sets it: `KitModel.meters`) */
  const meters: { sample?: (t: number) => void } = {}
  const liveResources = new Map<string, SimResourceWindow>()
  /** A kit resource's value from frame `t` (`SimContext.resource`) */
  const setResource = (
    t: number,
    owner: CharacterKey,
    name: string,
    value: number,
    display: SimResourceDisplay
  ) => {
    const key = `${owner}.${name}`
    const previous = liveResources.get(key)
    if (previous?.value === value && previous.text === display.text) return
    if (previous?.start === t) {
      Object.assign(previous, { value, ...display, text: display.text })
      return
    }
    if (previous) previous.end = t
    const next = {
      owner,
      name,
      value,
      ...display,
      start: t,
      end: Number.MAX_SAFE_INTEGER,
    }
    liveResources.set(key, next)
    resources.push(next)
  }
  const characterTasks = new Set<{ member: CharacterKey; end: number }>()
  /** The enemy's task queue (atEnemy), the end of its current hitlag freeze and their total */
  const enemyTasks = new Set<{ end: number }>()
  const enemyFreeze = { until: 0, total: 0 }
  const enemyFrameAt = (t: number) =>
    t - enemyFreeze.total + Math.max(0, enemyFreeze.until - t)
  const pauseEnds = new Map<CharacterKey, number>()
  const pauseTotals = new Map<CharacterKey, number>()
  const characterFrameAt = (member: CharacterKey, t: number) =>
    t -
    (pauseTotals.get(member) ?? 0) +
    Math.max(0, (pauseEnds.get(member) ?? t) - t)
  const actionModifiers = new Map<
    string,
    {
      type: 'cooldown' | 'attackSpeed'
      source: string
      recipient: CharacterKey
      amount: number
      end: number
    }
  >()
  const actionModifierAt = (
    type: 'cooldown' | 'attackSpeed',
    recipient: CharacterKey,
    t: number
  ) =>
    [...actionModifiers.values()]
      .filter(
        (m) =>
          m.type === type &&
          m.recipient === recipient &&
          characterFrameAt(recipient, t) < m.end &&
          (type !== 'attackSpeed' || gear.quickens(recipient, m.source))
      )
      .reduce((sum, m) => sum + m.amount, 0)
  const cooldownFrames = (
    key: string,
    frames: number,
    member: CharacterKey,
    t: number
  ) => {
    // (a Skill's cooldown under the kit's own key too: Kazuha's and Arlecchino's 'skill<n>')
    if (
      !/^skill\d*$/.test(key) &&
      !['burst', 'skillB', 'coda', 'special'].includes(key)
    )
      return frames
    const resonance =
      members.length === 4 &&
      members.filter((m) => elements[m] === 'anemo').length >= 2
        ? -0.05
        : 0
    return Math.trunc(
      frames * (1 + resonance + actionModifierAt('cooldown', member, t))
    )
  }
  /** When each member's cooldowns are ready (frame), by key */
  const cooldowns = new TeamCooldowns(
    (key) => {
      const [member, action] = key.split('.')
      return (
        kits[member as CharacterKey]?.charges?.(
          constellations[member as CharacterKey] ?? 0,
          members
        )[action] ?? 1
      )
    },
    (chances, member) =>
      pickReset(chances, { member, rotation: live.rotation, t: live.now }),
    gear
  )
  const constructs: { end: number; kind?: string }[] = []
  const infusions: {
    element: HitElement
    start: number
    end: number
    recipient?: CharacterKey
    source: InfusionSource
  }[] = []
  const windowOn = (owner: string, cond: string, t: number) => {
    let own = named.get(cond)
    if (!own) named.set(cond, (own = windows.filter((w) => w.path[1] === cond)))
    return own.some((w) => w.owner === owner && w.start <= t && t < w.end)
  }
  const auraLog: NonNullable<SimulationResult['auras']> = []
  const applicationLog: NonNullable<SimulationResult['applications']> = []
  // Elemental reactions (gcsim's reactable: reactions.ts), unless other reactions are given
  const reactions =
    reactionsOption ??
    elementalReactions({
      members,
      elements,
      domainActive: (t) => windowOn('Columbina', 'burstDomain', t),
      // Nilou's A1 (Golden Chalice's Bounty) is on the whole party
      bountiful: (_m, t) => windowOn('Nilou', 'a1AfterSkill', t),
      trace: auraTimeline
        ? (entry) => {
            auraTrace?.(entry)
            applicationLog.push({
              t: entry.t,
              characterKey: entry.characterKey,
              label: entry.label,
              element: entry.element as HitElement,
              durability: entry.durability,
            })
          }
        : auraTrace,
      watch: auraTimeline
        ? (t, auras) => auraLog.push({ t, auras })
        : undefined,
      freezeImmune,
      innateAura,
    })
  // The player's own auras (gcsim's ApplySelfInfusion): durability decaying over its frames; a
  // refill tops it up at the same rate
  const playerAuras = new Map<
    HitElement,
    { durability: number; rate: number; at: number }
  >()
  const playerAura = (element: HitElement, t: number) => {
    const a = playerAuras.get(element)
    return a ? a.durability - a.rate * (t - a.at) : 0
  }
  const selfInfuse = (
    element: HitElement,
    durability: number,
    frames: number,
    t: number
  ) => {
    const left = playerAura(element, t)
    const a = playerAuras.get(element)
    if (a && left > 0) {
      if (left < durability) Object.assign(a, { durability, at: t })
      return
    }
    playerAuras.set(element, {
      durability,
      rate: durability / Math.max(1, frames),
      at: t,
    })
  }
  /**
   * Runs every event before `t` (in time order); `inclusive`: also those at `t` (gcsim runs what is
   * queued for a frame before the action that starts on it, e.g. a hit landing on its swap frame)
   */
  const runUntil = (t: number, inclusive = false) => {
    for (;;) {
      let best = -1
      for (let i = 0; i < events.length; i++)
        if (
          (inclusive ? events[i].t <= t : events[i].t < t) &&
          (best < 0 ||
            events[i].t < events[best].t ||
            (events[i].t === events[best].t &&
              (events[i].priority < events[best].priority ||
                (events[i].priority === events[best].priority &&
                  events[i].seq < events[best].seq))))
        )
          best = i
      if (best < 0) {
        meters.sample?.(t)
        return
      }
      meters.sample?.(events[best].t)
      const [e] = events.splice(best, 1)
      live.processingT = e.t
      e.run(e.t)
      live.processingT = undefined
    }
  }

  return {
    actionModifierAt,
    actionModifiers,
    addWindow,
    holdAction,
    later,
    movesWithPress,
    applicationLog,
    auraLog,
    characterFrameAt,
    characterTasks,
    codexConsumed,
    constructs,
    cooldownFrames,
    cooldowns,
    enemyFrameAt,
    enemyFreeze,
    enemyTasks,
    events,
    hits,
    infusions,
    live,
    moonsign,
    notes,
    pauseEnds,
    pauseTotals,
    playerAura,
    push,
    reactions,
    meters,
    resources,
    runUntil,
    selfInfuse,
    setResource,
    setState,
    speedWindows,
    nightsoulWindows,
    states,
    tried,
    unsupported,
    warnings,
    failedAt,
    windows,
    windowsByRef,
  }
}

export type SimTimeline = ReturnType<typeof createSimTimeline>
