import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { coreReach } from '../coreReach'
import { partyHasAccord } from '../enlightened'
import type { RotationAction } from '../parse'
import type {
  ActionResult,
  HitElement,
  NormalStateStart,
  SimContext,
  SimHit,
  SimSnapshot,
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
  /** Its cancels that aren't `toAbil`; a written wait starts at the earliest one unless given */
  into?: ActionResult['framesInto']
  /** Default (walk / nothing queued) */
  frames: number
  /** Frames before the press starts (negative: how far in it starts); ATK SPD leaves them alone */
  windup?: number
}

/**
 * Calls `touch` as a gadget standing by the enemy meets one of the elements: with the attack that
 * carries it, or 5 frames after a Swirl, which spreads it there (attacks on the enemy alone, those
 * that reach no Dendro Core, pass it by)
 */
export function onGadgetTouched(
  ctx: SimContext,
  hit: SimHit,
  elements: readonly HitElement[],
  touch: (ctx: SimContext, element: HitElement) => void
) {
  const { element } = hit
  if (!elements.includes(element)) return
  const [kind, reaction] = hit.path
  if (kind === '_reaction') {
    if (reaction === `${element}Swirl`) ctx.at(5, (c) => touch(c, element))
    return
  }
  if (
    hit.applies &&
    hit.durability !== 0 &&
    !kind.startsWith('_') &&
    coreReach(hit).share > 0
  )
    touch(ctx, element)
}

/** A press's frames with ATK SPD: no cancel before its earliest (gcsim's CanQueueAfter) */
export function pressFrames(hit: NormalHit, speed: number) {
  const { windup = 0, toAbil, into = {} } = hit
  const earliest = Math.min(toAbil, ...Object.values(into))
  const at = (frames: number) =>
    windup + Math.max(earliest, atkSpdAdjust(frames, speed))
  return {
    frames: at(hit.frames),
    framesInto: {
      normal: at(hit.toNormal),
      charged: at(hit.toCharged),
      skill: at(into.skill ?? toAbil),
      burst: at(into.burst ?? toAbil),
      dash: at(into.dash ?? toAbil),
      jump: at(into.jump ?? toAbil),
      swap: at(into.swap ?? toAbil),
      ...(into.walk !== undefined && { walk: at(into.walk) }),
      wait: windup + (into.wait ?? earliest),
    },
  }
}

/** An aimed shot's full charge, for the kits that don't have another */
export const AIMED_CHARGE = 86

/** About how long a Skill's button is down for the least that counts as held */
export const SHORTEST_HOLD = 15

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
 * `onHit(i, delay, j, start)` schedules hit i's j-th damage instance, of the press `start` frames
 * in. The result's frames are the last hit's. `press` changes the row of a press whose frames depend
 * on what came before it.
 */
export function normalString(
  hits: NormalHit[],
  count: number,
  onHit: (i: number, delay: number, hitIndex: number, start: number) => void,
  ctx?: SimContext,
  press?: (hit: NormalHit, i: number, step: number) => NormalHit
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
  const rowOf = (step: number): NormalHit => {
    const i = (first + step) % hits.length
    const hit = press?.(hits[i], i, step) ?? hits[i]
    const { windup } = hit
    return windup
      ? { ...hit, hitmarks: hit.hitmarks.map((at) => at + windup) }
      : hit
  }
  const framesOf = (row: NormalHit, step: number) =>
    pressFrames(
      row,
      ctx?.normalAttackSpeed?.(step > 0) ?? ctx?.attackSpeed ?? 0
    )
  for (let step = 0; step < n; step++) {
    const i = (first + step) % hits.length
    const row = rowOf(step)
    normalStarts.push({ offset: start, index: i })
    if (row.windup) trace?.windups.push({ at: start, frames: row.windup })
    let pause = 0
    ctx?.queueFrom?.(start)
    row.hitmarks.forEach((h, j) => {
      const at = start + h + (row.worldTimeHits ? 0 : pause)
      if (trace && original[i].hitlag?.[j] !== undefined)
        trace.pauses.push({
          key: `${i}.${j}`,
          at,
          frames: row.hitlag![j],
          base: original[i].hitlag![j],
        })
      onHit(i, at, j, start)
      if (ctx && row.hitlag?.[j])
        ctx.hit(at, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: row.hitlag![j],
          label: 'Melee hitlag',
        })
      pause += row.hitlag?.[j] ?? 0
    })
    if (step < n - 1)
      start += withHitlag(
        { frames: framesOf(row, step).framesInto.normal },
        row
      ).frames
  }
  const last = rowOf(n - 1)
  const { frames, framesInto: into } = framesOf(last, n - 1)
  if (trace) trace.lastNormal = { frames, into }
  const state = (last.windup ?? 0) + last.frames
  return {
    ...delayed(withHitlag({ frames, framesInto: into }, last), start),
    ...(state !== frames && {
      stateFrames: start + withHitlag({ frames: state }, last).frames,
    }),
    normalStarts,
  }
}

/** `result` with a form's own `delays` at each of its presses (`NormalStateStart.delays`) */
export const startDelays = (
  result: ActionResult,
  ...delays: NonNullable<NormalStateStart['delays']>
): ActionResult => ({
  ...result,
  normalStarts: result.normalStarts?.map((start) => ({ ...start, delays })),
})

/** `result` `by` frames later (a string's first press still starts at 0) */
export const delayed = (result: ActionResult, by: number): ActionResult =>
  by === 0
    ? result
    : {
        ...result,
        frames: result.frames + by,
        ...(result.stateFrames && { stateFrames: result.stateFrames + by }),
        ...(result.framesInto && {
          framesInto: Object.fromEntries(
            Object.entries(result.framesInto).map(([kind, frames]) => [
              kind,
              (frames as number) + by,
            ])
          ),
        }),
        ...(result.normalStarts && {
          normalStarts: result.normalStarts.map((start, step) =>
            step ? { ...start, offset: start.offset + by } : start
          ),
        }),
      }

/**
 * A buff each tick from `first` to `last` renews for `duration` frames: hitlag lengthens what is
 * left after the last one
 */
export function renewedBuff(
  ctx: SimContext,
  owner: CharacterKey,
  path: string[],
  value: string,
  [first, last]: readonly [number, number],
  duration: number,
  hitlag: 'recipient' | 'enemy'
) {
  ctx.buff(owner, path, value, first, last - first)
  ctx.buff(owner, path, value, last, duration, { hitlag })
}

/** `ctx` with every hit, buff and task `offset` frames later (an attack played after another) */
export const shifted = (ctx: SimContext, offset: number): SimContext =>
  layered(ctx, {
    hit: (delay, hit, travel) => ctx.hit(offset + delay, hit, travel),
    buff: (owner, path, value, delay, duration, options) =>
      ctx.buff(owner, path, value, offset + delay, duration, options),
    at: (delay, fn) => ctx.at(offset + delay, fn),
    atCharacter: (key, delay, fn) => ctx.atCharacter(key, offset + delay, fn),
    queueFrom: (delay) => ctx.queueFrom(offset + delay),
  })

/** `ctx` for the string of a stance that counts its attacks apart from the ordinary ones */
export const inStance = (ctx: SimContext): SimContext =>
  layered(ctx, {
    normalSequence: (length, count) => ctx.normalSequence(length, count, true),
  })

/**
 * How many of `count` presses of `hits` start in a stance with `left` frames of its user's clock to
 * go (`realTime`: of the world's, which their hitlag doesn't stop): the first one, played now,
 * always does
 */
export function pressesWithin(
  ctx: SimContext,
  hits: NormalHit[],
  count: number,
  left: number,
  realTime = false
) {
  const first = ctx.normalSequence(hits.length, 0)
  let start = 0
  for (let k = 0; k < count; k++) {
    if (k && start > left) return k
    const row = hits[(first + k) % hits.length]
    start += pressFrames(row, ctx.normalAttackSpeed(k > 0)).framesInto.normal
    if (realTime) for (const pause of row.hitlag ?? []) start += pause
  }
  return count
}

/**
 * `lead`'s presses, then the `count` left after them (`rest`), from its cancel into a Normal Attack:
 * one Normal Attack string, as when a stance ends in the middle of it
 */
export function joined(
  ctx: SimContext,
  lead: ActionResult,
  count: number,
  rest: (ctx: SimContext, count: number) => ActionResult
): ActionResult {
  if (count <= 0) return lead
  const offset = lead.framesInto?.normal ?? lead.frames
  const pauses = ctx.frameTrace?.pauses
  const before = pauses?.length
  const string = rest(shifted(ctx, offset), count)
  for (const pause of pauses?.slice(before) ?? []) pause.at += offset
  return {
    ...delayed(string, offset),
    cooldown: lead.cooldown,
    normalStarts: [
      ...(lead.normalStarts ?? []),
      ...(string.normalStarts ?? []).map((n) => ({
        ...n,
        offset: offset + n.offset,
      })),
    ],
  }
}

/**
 * `count` Normal Attack presses, the first of which is another attack (`lead`): it, then the rest
 * of the string (`rest`). That first press isn't a Normal Attack: `normalStarts` has only the others
 */
export const ledString = (
  ctx: SimContext,
  lead: ActionResult,
  count: number,
  rest: (ctx: SimContext, count: number) => ActionResult
): ActionResult => joined(ctx, { ...lead, normalStarts: [] }, count - 1, rest)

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
  // gcsim queues a written wait at the earliest cancel (CanQueueAfter)
  const into = result.framesInto && {
    wait: Math.min(result.frames, ...Object.values(result.framesInto)),
    ...result.framesInto,
  }
  return {
    ...result,
    frames: frames(result.frames),
    ...(into
      ? {
          framesInto: Object.fromEntries(
            Object.entries(into).map(([kind, base]) => [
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

/** `withHitlag`, plus the markers that pause its user's clock (and the enemy) at each hit */
export function pausedBy(
  ctx: SimContext,
  result: ActionResult,
  hit: Pick<NormalHit, 'hitmarks' | 'hitlag'>
): ActionResult {
  hit.hitmarks.forEach((at, i) => {
    if (hit.hitlag?.[i])
      ctx.hit(at, {
        path: ['_marker', 'hitlag'],
        tag: 'other',
        element: 'physical',
        animationPause: hit.hitlag[i],
        label: 'Melee hitlag',
      })
  })
  return withHitlag(result, hit)
}

/** A projectile's or a gadget's hit pauses only the enemy: its aura and the statuses on it */
export const enemyHitlag = (ctx: SimContext, delay: number, frames = 4) =>
  ctx.hit(delay, {
    path: ['_marker', 'hitlag'],
    tag: 'other',
    element: 'physical',
    animationPause: 0,
    enemyAnimationPause: frames,
    label: 'Enemy hitlag',
  })

/**
 * The pause of a hit that isn't part of its user's action (a triggered or a late one): gcsim
 * applies it to the user while on the field, in whatever action it is then (player.ApplyHitlag)
 */
export function triggeredHitlag(
  ctx: SimContext,
  characterKey: CharacterKey,
  delay: number,
  frames: number,
  label: string
) {
  ctx.at(delay, (c) => {
    if (c.onField !== characterKey) return
    c.hit(0, {
      characterKey,
      path: ['_marker', 'hitlag'],
      tag: 'other',
      element: 'physical',
      animationPause: frames,
      extendsAction: true,
      label,
    })
  })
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

export const kitFramesInto = (
  r: ActionResult,
  next: Kind | 'walk' | undefined
) =>
  next !== undefined && r.framesInto?.[next] !== undefined
    ? r.framesInto[next]!
    : r.frames

/**
 * A shield created (kqmsim's Shields.Add, which emits OnShielded) `delay` frames from now, lasting
 * `frames` (its Expires). The creator is the kit's member (kqmsim's ShieldOwner); a party shield
 * (Target -1) protects whoever is on the field, a `target` only that member. A new shield replaces
 * the creator's earlier one of the same `kind` and target, as kqmsim's same Type does. `element`:
 * the shield's, where it is not its creator's. Shield
 * gear (Angelos Heptades, Starcaller's Watch, Fractured Halo, the "while protected by a shield"
 * effects) times itself from these markers.
 */
export function shieldMarker(
  ctx: SimContext,
  delay: number,
  frames: number,
  label: string,
  options: { target?: CharacterKey; kind?: string; element?: string } = {}
) {
  ctx.hit(delay, {
    path: [
      '_marker',
      'shield',
      `${Math.max(0, Math.round(frames))}`,
      options.target ?? '',
      options.kind ?? '',
      ...(options.element ? [options.element] : []),
    ],
    tag: 'other',
    element: 'physical',
    label,
  })
}

/** What gives a later hit the stats of an earlier `ctx.snapshot()` */
export const statsOf = ({ t, onField, states }: SimSnapshot) => ({
  snapshotT: t,
  snapshotOnField: onField,
  snapshotStates: states,
})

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
 * A plunge with nothing before it that takes its member into the air: its kit's own leap (`after`),
 * or a jump in Xianyun's Burst. It still plays, warned about: a rotation search never offers one
 */
export function warnGroundPlunge(
  ctx: SimContext,
  name: string,
  previous: RotationAction | undefined,
  after: string
) {
  if (
    previous?.kind !== 'jump' ||
    !ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
  )
    ctx.warn(`${name}: a Plunging Attack needs ${after} right before it.`)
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

/**
 * The radiance a member's own hit lands in, for its sheet's switch `cond` (`value`: '' for none),
 * unless the hit says one: what most of its hits land in is what the member's own pages show
 */
export function inRadiance(
  hit: SimHit,
  member: CharacterKey,
  cond: string,
  value: string
) {
  if (
    !value ||
    hit.characterKey !== member ||
    hit.path[0].startsWith('_') ||
    hit.states?.some((s) => s.owner === member && s.path[1] === cond)
  )
    return
  hit.states = [
    ...(hit.states ?? []),
    { owner: member, path: [member, cond], value },
  ]
}

/**
 * A kit's `simOnlyBuffs`: its sheet's switches that only its actions turn on, each with the lowest
 * constellation that has it, and those only a party with Accord has
 */
export const rotationBuffsOf =
  (
    key: CharacterKey,
    buffs: Record<string, number>,
    withAccord: Record<string, number> = {}
  ) =>
  (constellation: number, members: readonly CharacterKey[]) =>
    Object.entries({
      ...buffs,
      ...(partyHasAccord(members) && withAccord),
    })
      .filter(([, from]) => constellation >= from)
      .map(([name]) => [key, name])
