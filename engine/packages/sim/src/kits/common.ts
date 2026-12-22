import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { energyCalcData } from '../energyCalcData'
import type { RotationAction } from '../parse'
import {
  ELECTRO_RESONANCE_REACTIONS,
  PARTICLE_MARKED,
  particleDelay,
  particlesMarked,
} from '../particleSources'
import type {
  ActionResult,
  NormalStateStart,
  SimContext,
  SimHit,
} from '../types'

/** Where gcsim-derived frame data comes from (credited in each kit's `source`) */
export const GCSIM = 'gcsim (AGPLv3), internal/characters'
/** KQM fork commit used for kits absent from upstream gcsim. */
export const KQMSIM =
  'https://github.com/KQM-git/kqmsim/tree/7bdf45f2e299c6bf782f81dc60d6cb19fd0bfb4c/internal/characters'

export type Kind = RotationAction['kind'] | 'swap'

/** A normal attack string's frames: per hit, its hitmarks and its cancel frames */
export interface NormalHit {
  hitmarks: number[]
  /** Frames paused on each hit, including defense hitlag against the standard enemy. */
  hitlag?: number[]
  /** Core.QueueAttack keeps damage on world time; QueueCharTask pauses later hits. */
  worldTimeHits?: boolean
  /**
   * Cancels into these actions count world time, so this hit's hitlag does not delay them (gcsim's
   * UseNormalizedTime: Hu Tao's Paramita N2 and Keqing's N1 into a charged attack)
   */
  normalizedInto?: readonly (keyof NonNullable<ActionResult['framesInto']>)[]
  /** Into the next normal attack hit */
  toNormal: number
  toCharged: number
  /** Into skill, burst, dash, jump and swap */
  toAbil: number
  /** Default (walk / nothing queued) */
  frames: number
}

/** Frames until `next` can start after a normal attack ending with `hit` */
export const normalInto = (hit: NormalHit): ActionResult['framesInto'] => ({
  normal: hit.toNormal,
  charged: hit.toCharged,
  skill: hit.toAbil,
  burst: hit.toAbil,
  dash: hit.toAbil,
  jump: hit.toAbil,
  swap: hit.toAbil,
  // gcsim wait() starts once the next action can be queued, without waiting for full recovery.
  wait: hit.toAbil,
})

/** A context with some of its methods replaced (its own sit on its prototype: a copy has none) */
export const layered = (
  ctx: SimContext,
  own: Partial<SimContext>
): SimContext => Object.assign(Object.create(ctx), own)

/** Native frames.AtkSpdAdjust: the rate above 10% has half effect, capped at 60%. */
export function atkSpdAdjust(frames: number, speed: number) {
  const capped = Math.min(speed, 0.6)
  return (
    frames - Math.trunc(Math.min(capped, 0.1 + (capped - 0.1) / 2) * frames)
  )
}

/**
 * A normal attack string (N1..Nn): each hit after the previous one's cancel into a normal attack;
 * `onHit(i, delay, j)` schedules hit i's j-th damage instance. The result's frames are the last
 * hit's.
 */
export function normalString(
  hits: NormalHit[],
  count: number,
  onHit: (i: number, delay: number, hitIndex: number) => void,
  ctx?: SimContext
): ActionResult {
  const trace = ctx?.frameTrace
  const pauses = ctx?.hitlagEdit
  const original = hits
  if (pauses)
    hits = hits.map((h, i) =>
      !h.hitlag
        ? h
        : { ...h, hitlag: h.hitlag.map((v, j) => pauses[`${i}.${j}`] ?? v) }
    )
  let start = 0
  const n = Math.max(1, count)
  const first = ctx?.normalSequence(hits.length, n) ?? 0
  const normalStarts: NormalStateStart[] = []
  for (let step = 0; step < n; step++) {
    const i = (first + step) % hits.length
    normalStarts.push({ offset: start, index: i })
    let pause = 0
    hits[i].hitmarks.forEach((h, j) => {
      const at = start + h + (hits[i].worldTimeHits ? 0 : pause)
      if (trace && original[i].hitlag?.[j] !== undefined)
        trace.pauses.push({
          key: `${i}.${j}`,
          at,
          frames: hits[i].hitlag![j],
          base: original[i].hitlag![j],
        })
      onHit(i, at, j)
      if (ctx && hits[i].hitlag?.[j])
        ctx.hit(at, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: hits[i].hitlag![j],
          label: 'Melee hitlag',
        })
      pause += hits[i].hitlag?.[j] ?? 0
    })
    if (step < n - 1)
      start += withHitlag(
        {
          frames: Math.max(
            hits[i].toAbil,
            atkSpdAdjust(
              hits[i].toNormal,
              ctx?.normalAttackSpeed?.(step > 0) ?? ctx?.attackSpeed ?? 0
            )
          ),
        },
        hits[i]
      ).frames
  }
  const last = hits[(first + n - 1) % hits.length]
  const speed = ctx?.normalAttackSpeed?.(n > 1) ?? ctx?.attackSpeed ?? 0
  const into = Object.fromEntries(
    Object.entries(normalInto(last)!).map(([kind, frames]) => [
      kind,
      Math.max(last.toAbil, atkSpdAdjust(frames!, speed)),
    ])
  )
  const frames = Math.max(last.toAbil, atkSpdAdjust(last.frames, speed))
  if (trace) trace.lastNormal = { frames, into }
  const result = withHitlag({ frames, framesInto: into }, last)
  return {
    normalStarts,
    frames: start + result.frames,
    framesInto: Object.fromEntries(
      Object.entries(result.framesInto!).map(([k, v]) => [
        k,
        start + (v as number),
      ])
    ),
  }
}

/** Add a hit's animation pause to cancels that occur on or after it. Timers keep real time. */
export function withHitlag(
  result: ActionResult,
  hit: Pick<
    NormalHit,
    'hitmarks' | 'hitlag' | 'worldTimeHits' | 'normalizedInto'
  >
): ActionResult {
  const frames = (base: number, includeBoundary = true) => {
    if (hit.worldTimeHits) {
      let end = base,
        pauseEnd = -1
      hit.hitmarks.forEach((at, i) => {
        if (at > end || (!includeBoundary && at === end)) return
        const next = at + (hit.hitlag?.[i] ?? 0)
        end += Math.max(0, next - Math.max(at, pauseEnd))
        pauseEnd = Math.max(pauseEnd, next)
      })
      return end
    }
    return (
      base +
      hit.hitmarks.reduce(
        (sum, at, i) =>
          sum +
          (at < base || (includeBoundary && at === base)
            ? (hit.hitlag?.[i] ?? 0)
            : 0),
        0
      )
    )
  }
  return {
    ...result,
    frames: frames(result.frames),
    ...(result.framesInto
      ? {
          framesInto: Object.fromEntries(
            Object.entries(result.framesInto).map(([kind, base]) => [
              kind,
              hit.normalizedInto?.includes(kind as never)
                ? base!
                : // wait() can queue on the frame a new hitlag pause begins.
                  frames(base!, kind !== 'wait'),
            ])
          ),
        }
      : {}),
  }
}

/** A character's body type, for the template jump (gcsim's CharBody) */
export type JumpBody = 'boy' | 'girl' | 'male' | 'lady' | 'loli'
export type JumpWeapon = 'sword' | 'claymore' | 'polearm' | 'bow' | 'catalyst'
/**
 * The frame a plunge can start in gcsim's airborne template jump (stam.go): the low plunge after 5
 * frames for swords and polearms, 4 otherwise; the high plunge 4 frames later (9 / 8)
 */
export const airbornePlunge = (weapon: JumpWeapon, height: 'low' | 'high') =>
  (weapon === 'sword' || weapon === 'polearm' ? 5 : 4) +
  (height === 'high' ? 4 : 0)
/**
 * gcsim's template jump (internal/template/character/stam.go): its length by body type, longer
 * right after a dash; the earliest cancel is the low plunge (`airbornePlunge`), which is also where
 * a following wait starts (gcsim's CanQueueAfter). Its `plunge` cancel is the low plunge's: a kit
 * whose plunge after it is a high one starts it the difference later.
 */
export const templateJump = (
  body: JumpBody,
  weapon: JumpWeapon,
  previous: RotationAction | undefined,
  ctx?: Pick<SimContext, 'hasBuff'>
): ActionResult => {
  const plunge = airbornePlunge(weapon, 'low')
  // Xianyun's Stars Gather at Dusk: the jump goes airborne and only a plunge follows (gcsim's
  // AirborneXianyun: low plunge after 4/5 frames, anything else at its 60-frame upper bound)
  if (ctx?.hasBuff('Xianyun', ['Xianyun', '_airborne']))
    return { frames: 60, framesInto: { plunge, wait: plunge } }
  return {
    frames:
      previous?.kind === 'dash'
        ? body === 'boy' || body === 'girl'
          ? 34
          : 37
        : { boy: 31, girl: 31, male: 28, lady: 32, loli: 29 }[body],
    // gcsim: a written wait starts at the low-plunge window (CanQueueAfter), but every action,
    // a plunge included, follows the whole jump
    framesInto: { wait: plunge },
  }
}

export const kitFramesInto = (r: ActionResult, next: Kind | undefined) =>
  next !== undefined && r.framesInto?.[next] !== undefined
    ? r.framesInto[next]!
    : r.frames

/**
 * gcsim's normal-attack watcher (internal/template/minazuki): while `active`, the active character
 * entering a normal attack state fires `fire` (unless within `icd` frames of the last one), then
 * every `every` frames while that normal attack state lasts. Used by Xingqiu's and Yelan's bursts,
 * Thoma's burst and Fischl's C6.
 */
export interface NormalWatcher {
  last: number
  tickId: number
  /** The current normal attack state's end */
  normalEnd: number
  normalStart: number
  firstNormal: boolean
  /** The current normal attack's start delay (gcsim reads the active one's at each tick) */
  startDelay: number
}
export const newNormalWatcher = (): NormalWatcher => ({
  last: Number.NEGATIVE_INFINITY,
  tickId: 0,
  normalEnd: -1,
  normalStart: -1,
  firstNormal: false,
  startDelay: 0,
})

export function watchAction(
  ctx: SimContext,
  w: NormalWatcher,
  action: RotationAction,
  /** How long the action lasts before the next one */
  frames: number,
  hooks: {
    active: (c: SimContext) => boolean
    fire: (c: SimContext) => void
    icd?: number
    every?: number
    /** Frames into each normal attack its state is checked (the attack's start delay) */
    delay?: number
    /** Native periodic checks and cooldowns pause on this character's clock. */
    clock?: CharacterKey
  },
  normalStarts?: readonly NormalStateStart[],
  /** How long the normal-attack state lasts (through a following wait); default `frames` */
  stateFrames?: number
) {
  if (action.kind !== 'normal') {
    w.normalEnd = ctx.now
    return
  }
  w.normalEnd = ctx.now + (stateFrames ?? frames)
  const count = Math.max(1, action.count ?? 1)
  const starts =
    normalStarts ??
    Array.from({ length: count }, (_, i) => ({
      offset: Math.round((i * frames) / count),
      index: i,
    }))
  for (const { offset, index } of starts) {
    ctx.at(offset, (c) => {
      w.normalStart = c.now
      w.firstNormal = index === 0
      w.startDelay = hooks.delay ?? 0
    })
    ctx.at(offset + (hooks.delay ?? 0), (c) => stateStart(c, w, hooks))
  }
}

function stateStart(
  c: SimContext,
  w: NormalWatcher,
  hooks: Parameters<typeof watchAction>[4]
) {
  const clock = hooks.clock ?? c.onField
  const now = c.characterFrame(clock)
  if (!hooks.active(c) || (hooks.icd !== undefined && now - w.last < hooks.icd))
    return
  const id = ++w.tickId
  w.last = now
  hooks.fire(c)
  const tick = (c2: SimContext) => {
    if (id !== w.tickId || c2.now >= w.normalEnd || !hooks.active(c2)) return
    if (w.firstNormal && c2.now - w.normalStart < w.startDelay) return
    w.last = c2.characterFrame(clock)
    hooks.fire(c2)
    c2.atCharacter(clock, hooks.every ?? 60, tick)
  }
  c.atCharacter(clock, hooks.every ?? 60, tick)
}

/**
 * A shield created (kqmsim's Shields.Add, which emits OnShielded) `delay` frames from now, lasting
 * `frames` (its Expires). The creator is the kit's member (kqmsim's ShieldOwner); a party shield
 * (Target -1) protects whoever is on the field, a `target` only that member. A new shield replaces
 * the creator's earlier one of the same `kind` and target, as kqmsim's same Type does. Shield
 * gear (Angelos Heptades, Starcaller's Watch, Fractured Halo, the "while protected by a shield"
 * effects) times itself from these markers.
 */
export function shieldMarker(
  ctx: SimContext,
  delay: number,
  frames: number,
  label: string,
  options: { target?: CharacterKey; kind?: string } = {}
) {
  ctx.hit(delay, {
    path: [
      '_marker',
      'shield',
      `${Math.max(0, Math.round(frames))}`,
      options.target ?? '',
      options.kind ?? '',
    ],
    tag: 'other',
    element: 'physical',
    label,
  })
}

/**
 * A turret's particles from one of its hits (kqmsim's particle callback), `delay` frames from now:
 * the expected count (its chance times its particles), for the ER calculator, which counts a
 * marking kit's turret by these (energyCalc `TURRET_MARKED`). `owner`: whose turret, when the
 * context may be another member's. The kit keeps the callback's ICD (`turretReady`).
 */
export function turretParticles(
  ctx: SimContext,
  delay: number,
  expected: number,
  owner?: CharacterKey
) {
  ctx.hit(delay, {
    ...(owner && { characterKey: owner }),
    path: ['_marker', 'turretParticles', `${expected}`],
    tag: 'other',
    element: 'physical',
    label: 'Turret particles',
  })
}

/**
 * A member's own hit dropping particles (game files' Elemball drop: the expected count, then `icd`
 * frames of cooldown on the member's clock, active on its expiry frame as gcsim's statuses),
 * marked as a turret's are (energyCalc `HIT_MARKED`). Takes the member's clock frame the next can
 * drop and returns it, moved on when this one dropped.
 */
export function hitParticles(
  ctx: SimContext,
  key: CharacterKey,
  ready: number,
  icd: number,
  expected: number
): number {
  const own = ctx.characterFrame(key)
  if (own < ready) return ready
  turretParticles(ctx, 0, expected, key)
  return own + icd + 1
}

/** The particles a kit reacts to picking up (Raiden's A1, Jean's C2), kept in its state */
export interface ParticleWatch {
  /** Each member's marked turret particles short of a whole one */
  owed: Partial<Record<CharacterKey, number>>
  /** Members whose Skill was used and has not hit yet (its first hit makes the particles) */
  skillUsed: Partial<Record<CharacterKey, RotationAction>>
  /** The last reaction that made Electro Resonance's particle */
  resonance: number
}

export const particleWatch = (): ParticleWatch => ({
  owed: {},
  skillUsed: {},
  resonance: Number.NEGATIVE_INFINITY,
})

/** In `onPartyAction`: a member's Skill, for `watchParticles` */
export function watchSkillUse(
  watch: ParticleWatch,
  actor: CharacterKey,
  action: RotationAction
) {
  if (action.kind === 'skill') watch.skillUsed[actor] = action
}

/** Electro Resonance: a party of four with two Electro members */
const electroResonance = (members: readonly CharacterKey[]) =>
  members.length === 4 &&
  members.filter((key) => getCharEle(key) === 'electro').length >= 2

/**
 * In `onHit`: runs `pickup` as the party picks up particles, `particleDelay` after the hit that
 * makes them, as the energy timeline has them: kits' particle hits, marked turret and hit
 * particles (a whole one at a time), marked Skill particles, other Skills' first hit (a turret
 * option's each second) and Electro Resonance's. Favonius and enemy drops are not simulated.
 */
export function watchParticles(
  ctx: SimContext,
  watch: ParticleWatch,
  hit: SimHit,
  pickup: (ctx: SimContext) => void
) {
  const maker = hit.characterKey
  const arrive = (delay: number) => ctx.at(delay, pickup)
  switch (hit.path[0]) {
    case '_particle':
      pickup(ctx)
      return
    case '_marker':
      if (hit.path[1] === 'particles') arrive(particleDelay(maker))
      else if (hit.path[1] === 'turretParticles') {
        const owed = (watch.owed[maker] ?? 0) + (Number(hit.path[2]) || 0)
        watch.owed[maker] = owed % 1
        if (owed >= 1) arrive(particleDelay(maker))
      }
      return
    case '_reaction':
      if (
        electroResonance(ctx.members) &&
        ELECTRO_RESONANCE_REACTIONS.includes(hit.path[1]) &&
        hit.t - watch.resonance >= 300
      ) {
        watch.resonance = hit.t
        arrive(100)
      }
      return
  }
  const use = watch.skillUsed[maker]
  if (
    !use ||
    hit.path[0].startsWith('_') ||
    (hit.tag !== 'skill' && hit.path[0] !== 'skill')
  )
    return
  delete watch.skillUsed[maker]
  if (particlesMarked(maker) || PARTICLE_MARKED.has(maker)) return
  const options = energyCalcData[maker]?.skills ?? []
  const option =
    options.find((skill) =>
      (use.hold ? /hold/i : /press|tap/i).test(skill.label)
    ) ?? options[0]
  if (option?.perSecond)
    for (let second = 0; second < option.duration; second++)
      arrive((second + 1) * 60 + particleDelay(maker))
  else if (option?.particles) arrive(particleDelay(maker))
}

/**
 * A Skill written held ("hE") where the kit's state takes the Skill button for an action of its own
 * (`what`), played the same pressed or held: warned, so it is written as the press it is
 */
export function warnHeldPress(
  ctx: SimContext,
  name: string,
  action: RotationAction,
  what: string
) {
  if (action.hold)
    ctx.warn(
      `${name}: ${what} is pressed, not held: write "E" for it, not "${action.text}".`
    )
}

/**
 * A member's chance to CRIT, for Energy that only a CRIT hit restores: its CRIT Rate when the
 * simulation calculates stats, else a typical build's 60%
 */
export const critChance = (ctx: SimContext, key: CharacterKey) =>
  Math.min(1, Math.max(0, ctx.calculate(key, ['total', 'critRate_']) ?? 0.6))

/**
 * Flat Energy a kit restores, `delay` frames from now, for the ER calculator (energyCalc counts
 * these markers): to `owner` (the context's member by default), or `to` the active member, the
 * owner's party apart from it (`others`), the whole party (`team`), or one member. `scaled`: the
 * amount grows with the owner's Energy Recharge (energyCalc `SCALED_ENERGY`).
 */
export function flatEnergy(
  ctx: SimContext,
  delay: number,
  amount: number,
  label: string,
  options: {
    owner?: CharacterKey
    to?: 'active' | 'others' | 'team' | CharacterKey
    scaled?: boolean
  } = {}
) {
  ctx.hit(delay, {
    ...(options.owner && { characterKey: options.owner }),
    path: [
      '_marker',
      'flatEnergy',
      `${amount}`,
      ...(options.to || options.scaled ? [options.to ?? ''] : []),
      ...(options.scaled ? ['scaled'] : []),
    ],
    tag: 'other',
    element: 'physical',
    label,
  })
}

/**
 * A turret particle callback's ICD (kqmsim's AddStatus before the roll): whether it is ready at
 * `now`, and if so it starts again (`frames`; gcsim's statuses are active through their expiry
 * frame, so the next is `frames + 1` later). `clocks` keeps each turret's next ready frame.
 */
export function turretReady(
  clocks: Map<string, number>,
  key: string,
  now: number,
  frames: number
) {
  if (now < (clocks.get(key) ?? Number.NEGATIVE_INFINITY)) return false
  clocks.set(key, now + frames + 1)
  return true
}

/**
 * A Skill's particles made `delay` frames from now (kqmsim's QueueParticle, from the hit that
 * makes them), for the ER calculator: each marker is one use of the Skill there. Kits that mark
 * them count their uses this way; others by their Skill cooldown's starts. `option`: the ER
 * sheet's option the use is (its label, when the particles depend on the kit's state); `owner`:
 * whose particles, when the context may be another member's.
 */
export function particleMarker(
  ctx: SimContext,
  delay: number,
  label: string,
  option?: string,
  owner?: CharacterKey
) {
  ctx.hit(delay, {
    ...(owner && { characterKey: owner }),
    path: ['_marker', 'particles', ...(option ? [option] : [])],
    tag: 'other',
    element: 'physical',
    label,
  })
}
