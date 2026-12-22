import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { Cooldowns } from './cooldowns'
import type { Health } from './health'
import type { RotationAction } from './parse'
import { elementalReactions } from './reactions'
import { refKey } from './rotationAttacks'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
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

/** Native queues run enemy tasks, character tasks, then core tasks each frame. */
export type Event = {
  t: number
  priority: number
  seq: number
  run: () => void
}

/** What the simulation's steps share while it runs */
export interface SimLive {
  now: number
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
      }
    | undefined
  normalCounter: number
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
  reactions: SimulationRequest['reactions']
  rotation: SimulationRequest['rotation']
}) {
  const live: SimLive = {
    now: 0,
    onField:
      rotation.opener?.[0]?.characterKey ??
      rotation.steps[0]?.characterKey ??
      members[0],
    currentAction: undefined,
    normalCounter: 0,
    normalBefore: undefined,
    lastNormalActor: undefined,
    health: undefined,
    healthTracked: false,
    healthFrame: 0,
    resourcePolling: true,
    processingT: undefined,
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
  const push = (t: number, run: () => void, priority = 2) => {
    events.push({ t, priority, seq: seq++, run })
  }
  const hits: SimHit[] = []
  const windows: SimBuffWindow[] = []
  const windowsByRef = new Map<string, SimBuffWindow[]>()
  /**
   * The attack-speed windows among them: every context reads its attack speed from these, and a
   * context is made each frame for every Natlan member (the Nightsoul poll), so scanning all the
   * windows each time was most of a rotation's play
   */
  const speedWindows: SimBuffWindow[] = []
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
    const key = `${owner}.${path.join('.')}`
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
  /** The enemy's task queue (atEnemy) and the end of its current hitlag freeze */
  const enemyTasks = new Set<{ end: number }>()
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
          characterFrameAt(recipient, t) < m.end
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
  const cooldowns = new Cooldowns((key) => {
    const [member, action] = key.split('.')
    return (
      kits[member as CharacterKey]?.charges?.(
        constellations[member as CharacterKey] ?? 0,
        members
      )[action] ?? 1
    )
  })
  /** A Skill cast whose cooldown starts after a delay: a Sacrificial reset before then cancels it */
  const pendingSkillSpends = new Map<CharacterKey, { cancelled: boolean }>()
  const constructs: { end: number; kind?: string }[] = []
  const infusions: {
    element: HitElement
    start: number
    end: number
    recipient?: CharacterKey
    characterEnd?: number
  }[] = []
  const windowOn = (owner: string, cond: string, t: number) =>
    windows.some(
      (w) =>
        w.owner === owner && w.path[1] === cond && w.start <= t && t < w.end
    )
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
      e.run()
      live.processingT = undefined
    }
  }

  return {
    actionModifierAt,
    actionModifiers,
    addWindow,
    applicationLog,
    auraLog,
    characterFrameAt,
    characterTasks,
    codexConsumed,
    constructs,
    cooldownFrames,
    cooldowns,
    enemyTasks,
    events,
    hits,
    infusions,
    live,
    moonsign,
    notes,
    pauseEnds,
    pauseTotals,
    pendingSkillSpends,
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
    states,
    unsupported,
    warnings,
    failedAt,
    windows,
    windowsByRef,
  }
}

export type SimTimeline = ReturnType<typeof createSimTimeline>
