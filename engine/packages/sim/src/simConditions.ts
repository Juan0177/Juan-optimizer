import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { GcsimLookup } from './gcsimEval'
import { GCSIM_NAMES } from './gcsimNames'
import type { RotationAction, RotationActionKind } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { HitElement } from './types'

/** gcsim's actions as ours, for "<char>.<action>.ready" and ".cd" */
const ACTION_KINDS: Record<string, RotationActionKind> = {
  attack: 'normal',
  charge: 'charged',
  aim: 'charged',
  skill: 'skill',
  burst: 'burst',
  dash: 'dash',
  jump: 'jump',
  high_plunge: 'plunge',
  low_plunge: 'plunge',
  plunge: 'plunge',
}
const ELEMENTS = new Set([
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'dendro',
  'anemo',
  'geo',
])

/** A gcsim name's member ("xl", "raiden", "hutao"), among the team */
export function gcsimMember(
  name: string,
  members: readonly CharacterKey[]
): CharacterKey | undefined {
  const n = name.toLowerCase()
  const key = GCSIM_NAMES[n]
  return members.find((m) => m === key || m.toLowerCase() === n)
}

/**
 * Whether the simulation reads this gcsim field (".xiangling.burst.ready", ".element.t0.pyro",
 * ".clorinde.bolratio"): the import writes a condition only when it reads all of its fields
 */
export function gcsimFieldRead(
  path: readonly string[],
  members: readonly CharacterKey[],
  kits: NonNullable<SimulationRequest['kits']>
): boolean {
  const [first, ...rest] = path
  if (first === 'keys') return true
  if (first === 'element') return rest.length === 2 && ELEMENTS.has(rest[1])
  if (first === 'airborne')
    return members.some((m) => !!kits[m]?.gcsimFields?.['airborne'])
  const ck = gcsimMember(first, members)
  if (!ck) return false
  const name = rest.join('.')
  if (rest.length === 2 && ACTION_KINDS[rest[0]])
    return (
      rest[1] === 'ready' ||
      (rest[1] === 'cd' && ['skill', 'burst', 'dash'].includes(rest[0]))
    )
  if (name === 'normal' || name === 'cons') return true
  return !!kits[ck]?.gcsimFields?.[name]
}

/** The calls a condition reads: the frame now, a random number */
export const GCSIM_CALLS = new Set(['f', 'rand'])

/** A gcsim condition's fields read from the fight now (`t`) */
export function gcsimLookup(
  t: number,
  {
    actionReadyAt,
    ctxAt,
    kits,
    live,
    members,
    states,
  }: {
    actionReadyAt: SimCore['actionReadyAt']
    ctxAt: SimCore['ctxAt']
    kits: NonNullable<SimulationRequest['kits']>
    live: SimTimeline['live']
    members: readonly CharacterKey[]
    states: SimTimeline['states']
  }
): GcsimLookup {
  const action = (kind: RotationActionKind): RotationAction => ({
    kind,
    text: kind,
  })
  return {
    field(path) {
      const [first, ...rest] = path
      if (first === 'keys') return path.join('.')
      if (first === 'element') {
        const element = rest[1] as HitElement
        return ctxAt(t, live.onField).absorb([element]) === element ? 1 : 0
      }
      if (first === 'airborne') {
        const get = kits[live.onField]?.gcsimFields?.['airborne']
        if (get) return get(ctxAt(t, live.onField), states.get(live.onField))
        for (const m of members) {
          const own = kits[m]?.gcsimFields?.['airborne']
          if (own) return own(ctxAt(t, m), states.get(m))
        }
        return undefined
      }
      const ck = gcsimMember(first, members)
      if (!ck) return undefined
      const kind = ACTION_KINDS[rest[0]]
      if (kind && rest.length === 2) {
        const readyAt = actionReadyAt(ck, action(kind), t)
        if (rest[1] === 'ready') return readyAt <= t ? 1 : 0
        if (rest[1] === 'cd') return Math.max(0, readyAt - t)
        return undefined
      }
      const name = rest.join('.')
      if (name === 'normal') return live.onField === ck ? live.normalCounter : 0
      const ctx = ctxAt(t, ck)
      if (name === 'cons') return ctx.constellation(ck)
      const get = kits[ck]?.gcsimFields?.[name]
      return get ? get(ctx, states.get(ck)) : undefined
    },
    call(name) {
      if (name === 'f') return t
      if (name === 'rand') return ctxAt(t, live.onField).random()
      return undefined
    },
  }
}
