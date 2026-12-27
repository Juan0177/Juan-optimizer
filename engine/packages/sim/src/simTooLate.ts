import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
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
 * Skill used again in it, when the same rotation played frame by frame (`onTime`) gets it in time.
 * They see it is over and go on, rather than attack without it or stand still for the cooldown
 */
export function createTooLate(
  { live, states }: SimTimeline,
  { cooldownReadyAt, ctxAt }: SimCore,
  {
    kits,
    onTime,
  }: {
    kits: NonNullable<SimulationRequest['kits']>
    onTime: () => SimulationResult
  }
) {
  const leftOut: LeftOut[] = []
  let places: ReturnType<typeof played> | undefined
  const inTime = ({ i, opener, rotation }: Place) =>
    (places ??= played(onTime())).get(placeKey(rotation, i, opener))

  /** The member on the field since they came in: their last stance, and what they left out in it */
  let turn: { actor: CharacterKey; stance?: string; out?: LeftOut } | undefined
  /** What they were to do last was left out */
  let gone = false

  /** Whether an action comes after the stance it was written for */
  const isOver = (place: Place) => {
    const { action, characterKey } = place.list[place.i]
    const now = kits[characterKey]?.variant?.(
      ctxAt(live.now, characterKey),
      states.get(characterKey),
      action
    )
    return now?.mode !== turn?.stance && inTime(place)?.stance === turn?.stance
  }
  const leave = (
    { list, i, opener, rotation }: Place,
    stance: string | undefined
  ) => {
    const { action, characterKey } = list[i]
    gone = true
    let out = turn?.out
    if (!out || out.stance !== stance || out.rotation !== rotation) {
      out = {
        characterKey,
        ...(stance && { stance }),
        actions: [],
        t: live.now,
        rotation,
      }
      leftOut.push(out)
      if (turn) turn.out = out
    }
    out.actions.push({
      text: action.text,
      ...(opener ? { openerIndex: i } : { index: i }),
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
      gone = false
    },
    /** A Skill on cooldown: left out when it was to be used again in its stance, not cast anew */
    onCooldown(place: Place) {
      const { action, characterKey } = place.list[place.i]
      if (
        turn?.actor !== characterKey ||
        cooldownReadyAt(characterKey, action, live.now) - live.now <= FPS
      )
        return false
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
          gone &&
          isOver(place) &&
          !inTime(place)?.newSkill &&
          leave(place, turn.stance)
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
