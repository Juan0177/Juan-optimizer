import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { playedText, type RotationAction } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import type { ActionResult } from './types'
import { FPS } from './types'

type Item = { characterKey: CharacterKey; action: RotationAction }
type LeftOut = NonNullable<SimulationResult['leftOut']>[number]

/** Where an action is written: its list, its place there, and the rotation it is played in */
interface Place {
  list: readonly Item[]
  i: number
  opener: boolean
  rotation: number
}

const isAttack = ({ kind }: RotationAction) =>
  kind === 'normal' || kind === 'charged' || kind === 'plunge'

const placeKey = (rotation: number, i: number, opener: boolean) =>
  `${rotation}${opener ? ' opener ' : ' '}${i}`

/** How many frames into each string its presses come, by its place */
export type StringPresses = Map<string, readonly number[]>

/** A rotation played on time (`playedOnTime`) */
export interface OnTime {
  sim: SimulationResult
  strings: StringPresses
}

export function noteString(
  strings: StringPresses,
  { i, opener, rotation }: Place,
  { normalStarts = [] }: ActionResult
) {
  strings.set(
    placeKey(rotation, i, opener),
    normalStarts.map((n) => n.offset)
  )
}

/** How long people take to see that a stance is over */
const NOTICED = FPS / 4

/** A string's first hits, as an action of their own */
export function firstHits(
  action: RotationAction,
  hits: number
): RotationAction {
  const { from = 1 } = action
  const last = from + hits - 1
  return {
    ...action,
    count: hits,
    text: from === 1 || hits === 1 ? `N${last}` : `N${from}-${last}`,
    leadText: undefined,
    otherwise: undefined,
  }
}

/**
 * Each written action as a rotation played it: the stance it was in, whether it was waited for, and
 * whether it was a new Skill (it started the cooldown), not one used again in its stance
 */
function played({
  actions,
  rotationStarts = [],
  skillUses = [],
  stallSpans = [],
}: SimulationResult) {
  const waited = new Set(
    stallSpans.flatMap((s) =>
      s.frames > FPS && !s.energy ? [s.t + s.frames] : []
    )
  )
  const isNewSkill = ({ characterKey, start }: (typeof actions)[number]) => {
    const next = actions.find(
      (a) => a.characterKey === characterKey && a.start > start
    )
    return skillUses.some(
      (u) =>
        u.characterKey === characterKey &&
        u.t >= start &&
        !(next && u.t >= next.start)
    )
  }
  const places = new Map<
    string,
    { stance?: string; waited: boolean; newSkill: boolean }
  >()
  let rotation = -1
  for (const a of actions) {
    while (rotationStarts[rotation + 1] <= a.start) rotation++
    const i = a.openerIndex ?? a.index
    if (i !== undefined)
      places.set(placeKey(rotation, i, a.openerIndex !== undefined), {
        stance: a.variant?.mode,
        waited: waited.has(a.start),
        newSkill: isNewSkill(a),
      })
  }
  return places
}

/**
 * What people leave out for being late: an attack written for a stance that is over by then, or the
 * Skill used again in it, when the same rotation played frame by frame (`onTime`) gets it in time;
 * and the rest of a string during which the stance ends. They see it is over and go on, rather than
 * attack without it or stand still for the cooldown
 */
export function createTooLate(
  { live, states }: SimTimeline,
  { ctxAt }: SimCore,
  {
    kits,
    onTime,
  }: {
    kits: NonNullable<SimulationRequest['kits']>
    onTime: () => OnTime
  }
) {
  const leftOut: LeftOut[] = []
  let places: ReturnType<typeof played> | undefined
  const inTime = ({ i, opener, rotation }: Place) =>
    (places ??= played(onTime().sim)).get(placeKey(rotation, i, opener))

  /** The member on the field since they came in: their last stance, and what they left out in it */
  let turn: { actor: CharacterKey; stance?: string; out?: LeftOut } | undefined
  /** What they were to do last was left out */
  let gone = false
  /** …the last hits of the string that is about to be played */
  let isCut = false

  /** The stance an action would be in at `t` */
  const stanceAt = ({ list, i }: Place, t: number) => {
    const { action, characterKey } = list[i]
    return kits[characterKey]?.variant?.(
      ctxAt(t, characterKey),
      states.get(characterKey),
      action
    )?.mode
  }
  /** Whether an action comes after the stance it was written for */
  const isOver = (place: Place) =>
    stanceAt(place, live.now) !== turn?.stance &&
    inTime(place)?.stance === turn?.stance
  const leave = (
    { list, i, opener, rotation }: Place,
    stance: string | undefined,
    { t = live.now, hits = 0 } = {}
  ) => {
    const { action, characterKey } = list[i]
    gone = true
    let out = turn?.out
    if (!out || out.stance !== stance || out.rotation !== rotation) {
      out = {
        characterKey,
        ...(stance && { stance }),
        actions: [],
        t,
        rotation,
      }
      leftOut.push(out)
      if (turn) turn.out = out
    }
    out.actions.push({
      text: hits
        ? `${playedText(action)}→${firstHits(action, hits).text}`
        : action.text,
      ...(opener ? { openerIndex: i } : { index: i }),
      ...(hits && { hits }),
    })
    return true
  }

  return {
    leftOut,
    swap() {
      turn = undefined
      gone = false
    },
    /** An action played, in a stance or in none */
    plays(actor: CharacterKey, stance?: string) {
      if (turn?.actor !== actor) turn = { actor }
      if (stance) turn.stance = stance
      gone = isCut
      isCut = false
    },
    /** A string about to be played: how many of its hits are, its others left out (none: all are) */
    hits(place: Place): number | undefined {
      const { action, characterKey } = place.list[place.i]
      if (action.kind !== 'normal' || (action.count ?? 1) < 2) return undefined
      const stance = stanceAt(place, live.now)
      if (!stance) return undefined
      const presses =
        onTime().strings.get(placeKey(place.rotation, place.i, place.opener)) ??
        []
      const hits = presses.findIndex(
        (frames) =>
          frames > NOTICED &&
          stanceAt(place, live.now + frames - NOTICED) !== stance
      )
      if (hits < 1) return undefined
      if (turn?.actor !== characterKey) turn = { actor: characterKey }
      isCut = leave(place, stance, { t: live.now + presses[hits], hits })
      return hits
    },
    /**
     * A Skill not ready until `readyAt`: left out when it was to be used again (in its stance, or
     * while what it left on the field lasts), not cast anew
     */
    notReady(place: Place, readyAt: number) {
      const { kind, optional, otherwise } = place.list[place.i].action
      if (kind !== 'skill' || optional || otherwise) return false
      if (readyAt - live.now <= FPS) return false
      const then = inTime(place)
      return (
        !!then && !then.waited && !then.newSkill && leave(place, then.stance)
      )
    },
    /** An action about to be played, off cooldown */
    ready(place: Place) {
      const { list, i } = place
      const { action, characterKey } = list[i]
      const { kind } = action
      if (turn?.actor !== characterKey || !turn.stance || kind === 'burst')
        return false
      // (one used again in the stance, as Wanderer's to end it: no new Skill instead of it)
      if (kind === 'skill')
        return (
          isOver(place) && !inTime(place)?.newSkill && leave(place, turn.stance)
        )
      // (it goes with the one before: what cancels it, or goes on from it)
      if (gone && kind !== 'normal' && !action.shard)
        return leave(place, turn.stance)
      // (the button is down already, since the Normal Attack)
      if (kind === 'charged' && live.lastNormalActor === characterKey)
        return false
      const next = list[i + 1]
      const leadsTo =
        !isAttack(action) &&
        !action.shard &&
        next?.characterKey === characterKey
          ? next.action
          : undefined
      const leadsNowhere =
        !!leadsTo && isAttack(leadsTo) && isOver({ ...place, i: i + 1 })
      // (the stance's own dash or jump goes too, unless a Normal Attack needs it to start over)
      return (
        (leadsNowhere || (isOver(place) && leadsTo?.kind !== 'normal')) &&
        leave(place, turn.stance)
      )
    },
  }
}
