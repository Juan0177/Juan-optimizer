import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { refKey } from './buffWindows'
import type { GearEffects } from './gearEffects'
import { NORMAL_START_DELAYS } from './normalDelays'
import { particleDelay, resonanceDelay } from './particleSources'
import type { SimHealth } from './simHealth'
import type { SimSnapshots } from './simSnapshots'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { ParticleTravel } from './simulationTypes'
import type { PartyStamina } from './stamina'
import type {
  HitElement,
  SimBuffOwner,
  SimBuffSnapshot,
  SimBuffWindow,
  SimContext,
  SimHit,
  SimResourceDisplay,
} from './types'
import type { InfusionSource } from './weaponInfusion'
import type { WornGear } from './wornGear'

/** What the contexts of one simulation read and drive */
export interface ContextSources {
  timeline: SimTimeline
  snapshots: SimSnapshots
  health: SimHealth
  stamina: PartyStamina
  gearFx: GearEffects
  constellations: SimulationRequest['constellations']
  elements: SimulationRequest['elements']
  kits: NonNullable<SimulationRequest['kits']>
  members: SimulationRequest['members']
  normalStrings: SimulationRequest['normalStrings']
  random: NonNullable<SimulationRequest['random']>
  swapFrames: NonNullable<SimulationRequest['swapFrames']>
  particleTravel?: ParticleTravel
  target: NonNullable<SimulationRequest['target']>
  damageTracked: boolean
  gear: WornGear
  attackSpeedAt: (t: number, member: CharacterKey) => number
  inNightsoulAt: (member: CharacterKey, t: number) => boolean
  linkedCooldowns: (member: CharacterKey, key: string, t: number) => string[]
  land: (hit: SimHit) => void
  /** The Nightsoul points a kit reported it used, by member */
  reportedConsumption: Map<CharacterKey, number>
  /** Geo constructs created so far */
  constructsSpawned: number
}

/** A member's buff states at a frame, with the gear their HP turns on (windows can't tell those) */
const snapshotAt = (
  { gearFx, health, snapshots }: ContextSources,
  t: number,
  member: CharacterKey
) => {
  const own = gearFx.hpStates(member, () => health.hpRatio(t, member))
  return snapshots.snapshotAt(t, member, { own })
}

/**
 * The simulation as a kit sees it at a frame. Every hook of every hit gets one, and the Nightsoul
 * poll one per member and frame, so what it can do sits on the prototype and what takes work to
 * read is read when asked for. A kit that changes a method layers its own over it (`layered`).
 */
class KitContext implements SimContext {
  readonly onField: CharacterKey
  readonly healthTracked: boolean
  readonly constructsSpawned: number
  readonly radiance: SimContext['radiance']
  constructor(
    readonly sim: ContextSources,
    readonly now: number,
    readonly actor: CharacterKey
  ) {
    const { live, reactions } = sim.timeline
    this.onField = live.onField
    this.healthTracked = live.healthTracked
    this.constructsSpawned = sim.constructsSpawned
    this.radiance = reactions?.radianceAt?.(now)
  }

  get late() {
    return this.sim.timeline.live.late
  }
  get members() {
    return this.sim.members
  }
  get moonsign() {
    return this.sim.timeline.moonsign
  }
  get damageTracked() {
    return this.sim.damageTracked
  }
  get target() {
    return this.sim.target
  }
  get swapFrames() {
    return this.sim.swapFrames
  }
  particleDelay(maker: CharacterKey) {
    return particleDelay(maker, this.sim.particleTravel)
  }
  resonanceDelay(trigger: CharacterKey) {
    return resonanceDelay(trigger, this.sim.particleTravel)
  }
  random() {
    return this.sim.random()
  }
  constellation(member: CharacterKey) {
    return this.sim.constellations[member] ?? 0
  }
  partyCount(element: HitElement) {
    const { elements, members } = this.sim
    return members.filter((m) => elements[m] === element).length
  }
  opens(member: CharacterKey, set: string) {
    return this.sim.gear.opens(member, set)
  }
  note(text: string) {
    this.sim.timeline.notes.add(text)
  }
  warn(text: string) {
    const { warnings } = this.sim.timeline
    if (!warnings.includes(text)) warnings.push(text)
  }

  calculate(member: CharacterKey, path: string[]) {
    return this.sim.snapshots.calculateAt(this.now, member, path)
  }
  snapshot(member: CharacterKey = this.actor) {
    return snapshotAt(this.sim, this.now, member)
  }
  get stamina() {
    return this.sim.stamina.at(this.now, this.actor)
  }

  get reactions() {
    return this.sim.timeline.reactions
  }
  get moondrifts() {
    return this.reactions?.moondriftsAt?.(this.now) ?? 0
  }
  get dew() {
    return this.reactions?.dewAt?.(this.now) ?? 0
  }
  get dewWait() {
    return this.reactions?.dewWaitAt?.(this.now) ?? Number.POSITIVE_INFINITY
  }
  consumeDew(amount: number) {
    return this.reactions?.consumeDewAt?.(this.now, amount) ?? 0
  }
  addMoonridgeDew() {
    this.reactions?.addMoonridgeDew?.()
  }
  boostDew(duration: number, rate: number) {
    this.reactions?.boostDew?.(this.now, this.now + duration, rate)
  }
  endDewBoost() {
    this.reactions?.endDewBoost?.(this.now)
  }
  ruptureDendroCores() {
    this.reactions?.ruptureCores?.(this.here())
  }
  bloomObject(owner: CharacterKey) {
    this.reactions?.bloom?.(this.here(), owner)
  }
  suppressCores(duration: number) {
    return this.reactions?.suppressCores?.(this.now, duration) ?? 0
  }
  holdPolestarField(duration: number) {
    this.reactions?.holdPolestarField?.(this.here(), this.now + duration)
  }
  triggerHarmony() {
    const { land, timeline } = this.sim
    this.reactions?.triggerForcedHarmony?.(this.here(), this.actor, (hit) =>
      land({ ...hit, onField: timeline.live.onField })
    )
  }
  get isBurning() {
    return this.reactions?.burningAt?.(this.now) ?? false
  }
  get isFrozen() {
    return this.frozenFor > 0
  }
  get frozenFor() {
    return this.reactions?.frozenFor?.(this.now) ?? 0
  }
  get hasStellarSwirl() {
    return (
      this.reactions?.stellarSwirlAt?.(this.now) ?? this.radiance === 'swirl'
    )
  }
  absorb(priority?: readonly HitElement[], opts?: { player?: boolean }) {
    const { playerAura } = this.sim.timeline
    const { now, reactions } = this
    if (!opts?.player) return reactions?.absorbAt?.(now, priority)
    // (gcsim's AbsorbCheck: for each element in turn, the enemy's aura, then the player's)
    return (priority ?? ['pyro', 'hydro', 'electro', 'cryo']).find(
      (e) => reactions?.absorbAt?.(now, [e]) === e || playerAura(e, now) > 1e-9
    )
  }
  selfInfuse(element: HitElement, durability: number, frames: number) {
    this.sim.timeline.selfInfuse(element, durability, frames, this.now)
  }

  normalSequence(length: number, count: number, stance = false) {
    const { normalStrings, timeline } = this.sim
    const { live, notes } = timeline
    const counter = stance ? 'stanceCounter' : 'normalCounter'
    normalStrings?.(this.actor, length)
    if (count > length && !stance)
      notes.add(
        `${this.actor}: N${count} is longer than the ${length}-hit Normal Attack string: the string starts again after N${length}.`
      )
    const first = live[counter] % length
    live[counter] = (first + count) % length
    if (count) live.normalBefore = live[counter] ? 'open' : 'closed'
    return first
  }
  get attackSpeed() {
    return this.sim.attackSpeedAt(this.now, this.actor)
  }
  normalAttackSpeed(continuing: boolean) {
    const { kits, members, timeline } = this.sim
    const { live, speedWindows, states } = timeline
    const { actor, now } = this
    return (
      this.sim.attackSpeedAt(now, actor) +
      // (a weapon's Normal Attack SPD: its wielder's, or each recipient's)
      speedWindows
        .filter(
          (w) =>
            w.path[1] === '_normalAttackSpeed' &&
            (w.recipient ?? w.owner) === actor &&
            w.start <= now &&
            now < w.end &&
            this.sim.gear.quickens(w.owner, w.path[0])
        )
        .reduce((total, w) => total + Number(w.value), 0) +
      members.reduce(
        (total, m) =>
          total +
          (kits[m]?.normalAttackSpeed?.(
            this.of(m),
            states.get(m),
            actor,
            continuing || live.lastNormalActor === actor
          ) ?? 0),
        0
      )
    )
  }
  normalAnimationDelay(member: CharacterKey, kind: 'xingqiu' | 'yelan') {
    return NORMAL_START_DELAYS[member]?.[kind === 'xingqiu' ? 0 : 1] ?? 0
  }

  inNightsoul(member: CharacterKey) {
    return this.sim.inNightsoulAt(member, this.now)
  }
  get teamNightsoul() {
    const { kits, members, timeline } = this.sim
    return members.reduce(
      (total, m) =>
        total +
        (kits[m]?.nightsoul?.(this.of(m), timeline.states.get(m)).points ?? 0),
      0
    )
  }
  nightsoulBurst() {
    const { kits, members, timeline } = this.sim
    const { hits, live, push, states } = timeline
    const { actor, now, sim } = this
    push(now, () => {
      hits.push({
        t: now,
        characterKey: actor,
        onField: live.onField,
        path: ['_nightsoulBurst'],
        tag: 'other',
        element: 'physical',
        label: 'Nightsoul Burst',
      })
      for (const m of members)
        kits[m]?.onNightsoulBurst?.(contextAt(sim, now, m), states.get(m))
    })
  }
  consumeNightsoul(amount: number, member: CharacterKey = this.actor) {
    if (amount <= 0) return
    const { kits, members, reportedConsumption, timeline } = this.sim
    reportedConsumption.set(
      member,
      (reportedConsumption.get(member) ?? 0) + amount
    )
    if (member === timeline.live.onField)
      timeline.codexConsumed(member, this.now)
    for (const recipient of members)
      kits[recipient]?.onNightsoulConsume?.(
        this.of(recipient),
        timeline.states.get(recipient),
        member,
        amount
      )
  }

  get constructs() {
    return this.sim.timeline.constructs.filter((x) => x.end > this.now).length
  }
  construct(
    duration: number,
    { kind, replace = true }: { kind?: string; replace?: boolean | 'all' } = {}
  ) {
    const { constructs } = this.sim.timeline
    const { now } = this
    if (kind && replace)
      for (let i = constructs.length - 1; i >= 0; i--)
        if (constructs[i].kind === kind && constructs[i].end > now) {
          constructs[i].end = now
          if (replace !== 'all') break
        }
    constructs.push({ end: now + duration, kind })
    this.sim.constructsSpawned++
  }
  takeShards(arrive: number) {
    return this.sim.gearFx.takeShards(this.here(), this.actor, arrive)
  }

  queueFrom(delay: number) {
    this.sim.timeline.live.queueDelay = delay
  }
  get actionFrame() {
    return this.now - this.sim.timeline.live.held
  }

  hit(delay: number, h: Parameters<SimContext['hit']>[1]) {
    const { actor, now, sim } = this
    const { kits, land, members } = sim
    const { live, push, states } = sim.timeline
    const { queueDelay } = live
    const at = now + Math.max(0, delay)
    const characterKey = h.characterKey ?? actor
    const hit: SimHit = {
      ...h,
      characterKey,
      t: at,
      onField: live.onField,
      queuedAt: now + queueDelay,
    }
    if (h.snapshotDelay !== undefined && h.snapshotDelay <= delay) {
      const s = Math.max(0, h.snapshotDelay)
      hit.snapshotT = now + s
      hit.snapshotOnField = live.onField
      const capture = (t: number) => {
        const snapshot = snapshotAt(sim, t, characterKey)
        hit.snapshotT = t
        hit.snapshotOnField = snapshot.onField
        hit.snapshotStates = snapshot.states
      }
      if (s > 0) push(now + s, capture)
      else capture(now)
    }
    if (hit.contributors?.length)
      for (const m of members)
        kits[m]?.onReactionSnapshot?.(this.of(m), states.get(m), hit)
    push(
      at,
      (t) =>
        land({
          ...hit,
          t,
          queuedAt: now + queueDelay + t - at,
          onField: live.onField,
        }),
      delay <= 0 && live.processingT === at ? -1 : 2
    )
  }

  buff(
    owner: SimBuffOwner,
    path: string[],
    value: string,
    delay: number,
    duration: number,
    options?: Parameters<SimContext['buff']>[5]
  ) {
    const { addWindow, live, movesWithPress, push } = this.sim.timeline
    const start = this.now + Math.max(0, delay)
    const { snapshotDelay, ...opts } =
      typeof options === 'number' ? { max: options } : (options ?? {})
    const window: SimBuffWindow = {
      owner,
      path,
      value,
      start,
      end: start + duration,
      ...opts,
    }
    addWindow(window)
    movesWithPress(start, (by) => {
      window.start += by
      window.end += by
    })
    if (!window.snapshot?.length) return
    const at = this.now + Math.max(0, snapshotDelay ?? delay)
    const capture = (t: number) => {
      window.snapshotT = t
      window.snapshotOnField = live.onField
    }
    if (at > this.now) push(at, capture)
    else capture(at)
  }
  hasBuff(owner: SimBuffOwner, path: string[]) {
    const { now } = this
    return (
      this.sim.timeline.windowsByRef.get(refKey({ owner, path })) ?? []
    ).some((w) => w.value !== '' && w.start <= now && now < w.end)
  }
  state(
    owner: SimBuffOwner,
    path: string[],
    value: string,
    snapshot?: readonly SimBuffSnapshot[]
  ) {
    this.sim.timeline.setState(this.now, owner, path, value, snapshot)
  }
  resource(
    owner: CharacterKey,
    name: string,
    value: number,
    display: SimResourceDisplay
  ) {
    this.sim.timeline.setResource(this.now, owner, name, value, display)
  }
  infuse(
    element: HitElement,
    delay: number,
    duration: number,
    recipient?: CharacterKey,
    source: InfusionSource = 'party'
  ) {
    const { infusions, movesWithPress } = this.sim.timeline
    const start = this.now + Math.max(0, delay)
    const infusion = {
      element,
      start,
      end: start + duration,
      recipient,
      source,
    }
    infusions.push(infusion)
    movesWithPress(infusion.start, (by) => {
      infusion.start += by
      infusion.end += by
    })
  }

  at(delay: number, fn: (ctx: SimContext) => void) {
    const { actor, sim } = this
    const at = this.now + Math.max(0, delay)
    // (same-frame tasks run in scheduling order: lower seq first)
    sim.timeline.push(at, (t) => fn(contextAt(sim, t, actor)))
  }
  atEnemy(delay: number, fn: (ctx: SimContext) => void) {
    if (delay <= 0) return fn(this.here())
    const { actor, sim } = this
    const { enemyTasks, push } = sim.timeline
    const task = { end: this.now + delay }
    enemyTasks.add(task)
    const run = (frame: number) => {
      if (frame < task.end) {
        push(task.end, run, 0)
        return
      }
      enemyTasks.delete(task)
      fn(contextAt(sim, frame, actor))
    }
    push(task.end, run, 0)
  }
  atCharacter(
    member: CharacterKey,
    delay: number,
    fn: (ctx: SimContext) => void
  ) {
    const { actor, sim } = this
    const { characterTasks, push } = sim.timeline
    const task = { member, end: this.now + Math.max(0, delay) }
    characterTasks.add(task)
    const run = (frame: number) => {
      if (frame < task.end) {
        push(task.end, run, 1)
        return
      }
      characterTasks.delete(task)
      fn(contextAt(sim, frame, actor))
    }
    push(task.end, run, 1)
  }
  enemyFrame() {
    return this.sim.timeline.enemyFrameAt(this.now)
  }
  characterFrame(member: CharacterKey) {
    return this.sim.timeline.characterFrameAt(member, this.now)
  }

  setCooldown(key: string, frames: number, member = this.actor) {
    const { cooldownFrames, cooldowns } = this.sim.timeline
    cooldowns.set(
      `${member}.${key}`,
      this.now,
      cooldownFrames(key, frames, member, this.now)
    )
  }
  spendCooldown(key: string, frames: number, member = this.actor) {
    const { cooldownFrames, cooldowns } = this.sim.timeline
    cooldowns.spend(
      `${member}.${key}`,
      this.now,
      cooldownFrames(key, frames, member, this.now)
    )
  }
  restartCooldown(key: string, frames: number, member = this.actor) {
    const { cooldownFrames, cooldowns } = this.sim.timeline
    cooldowns.restart(
      `${member}.${key}`,
      this.now,
      cooldownFrames(key, frames, member, this.now)
    )
  }
  cooldownReadyAt(key: string, member = this.actor) {
    return this.sim.timeline.cooldowns.readyAt(`${member}.${key}`, this.now)
  }
  reduceCooldown(key: string, frames: number, member = this.actor) {
    for (const linked of this.sim.linkedCooldowns(member, key, this.now))
      this.sim.timeline.cooldowns.reduce(
        `${member}.${linked}`,
        this.now,
        frames
      )
  }
  resetCooldown(key: string, count?: number, member = this.actor) {
    for (const linked of this.sim.linkedCooldowns(member, key, this.now))
      this.sim.timeline.cooldowns.reset(`${member}.${linked}`, this.now, count)
  }
  modifyCooldown(
    source: string,
    amount: number,
    duration: number,
    recipient = this.actor
  ) {
    this.modify('cooldown', source, amount, duration, recipient)
  }
  modifyAttackSpeed(
    source: string,
    amount: number,
    duration: number,
    recipient = this.actor
  ) {
    this.modify('attackSpeed', source, amount, duration, recipient)
  }

  hpRatio(member: CharacterKey) {
    return this.sim.health.hpRatio(this.now, member)
  }
  bondRatio(member: CharacterKey) {
    return this.sim.health.bondRatio(member)
  }
  drainHp(
    member: CharacterKey,
    fraction: number,
    threshold?: number,
    options?: Parameters<SimContext['drainHp']>[3]
  ) {
    return this.sim.health.drainHp(
      this.now,
      this.actor,
      member,
      fraction,
      threshold,
      options
    )
  }
  healAmount(
    source: CharacterKey,
    target: CharacterKey,
    amount: number,
    label?: string
  ) {
    this.sim.health.healAmount(this.now, source, target, amount, label)
  }
  healPercent(
    source: CharacterKey,
    fraction: number,
    targets?: readonly CharacterKey[]
  ) {
    this.sim.health.healPercent(this.now, source, fraction, targets)
  }
  addBond(member: CharacterKey, fraction: number, cap?: number) {
    this.sim.health.addBond(this.now, this.actor, member, fraction, cap)
  }
  consumeBond(member: CharacterKey, fraction: number) {
    this.sim.health.consumeBond(this.now, this.actor, member, fraction)
  }
  clearBond(member: CharacterKey) {
    this.sim.health.clearBond(this.now, this.actor, member)
  }

  /** The same frame, as the simulation is now, for another member or anew for this one */
  private of(member: CharacterKey) {
    return contextAt(this.sim, this.now, member)
  }
  private here() {
    return this.of(this.actor)
  }
  private modify(
    type: 'cooldown' | 'attackSpeed',
    source: string,
    amount: number,
    duration: number,
    recipient: CharacterKey
  ) {
    const { actionModifiers, characterFrameAt } = this.sim.timeline
    actionModifiers.set(`${recipient}.${type}.${source}`, {
      type,
      source,
      recipient,
      amount,
      end: characterFrameAt(recipient, this.now) + duration,
    })
  }
}

/** A member's context at a frame */
export const contextAt = (
  sim: ContextSources,
  t: number,
  actor: CharacterKey
): SimContext => new KitContext(sim, t, actor)
