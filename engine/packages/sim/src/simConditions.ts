import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { createEnergyPlan } from './energyWait'
import type { GcsimLookup } from './gcsimEval'
import { GCSIM_NAMES } from './gcsimNames'
import type { RotationAction, RotationActionKind } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import type { HitElement, SimContext } from './types'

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
  'quicken',
  'frozen',
  'burning',
])
/** A member's own fields every kit has (gcsim's conditional/character.go) */
const MEMBER_FIELDS = new Set([
  'normal',
  'cons',
  'onfield',
  'hpratio',
  'bolratio',
])
/** Statuses gcsim puts on whichever member, read from the kit that gives them */
const PARTY_STATUS: Record<
  string,
  { from: CharacterKey; read: (ctx: SimContext) => boolean }
> = {
  'xianyun-airborne-buff': {
    from: 'Xianyun',
    read: (ctx) => ctx.hasBuff('Xianyun', ['Xianyun', '_airborne']),
  },
}
const NIGHTSOUL = new Set(['nightsoul.points', 'nightsoul.state'])

/** A gcsim name's member ("xl", "raiden", "hutao", "hu_tao"), among the team */
export function gcsimMember(
  name: string,
  members: readonly CharacterKey[]
): CharacterKey | undefined {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const key = GCSIM_NAMES[n]
  const exact = members.find((m) => m === key || m.toLowerCase() === n)
  if (exact || n.length < 3) return exact
  const starts = members.filter((m) => m.toLowerCase().startsWith(n))
  return starts.length === 1 ? starts[0] : undefined
}

/**
 * Whether the simulation reads this gcsim field (".xiangling.burst.ready", ".element.t0.pyro",
 * ".clorinde.bolratio", ".stam"): the import writes a condition only when it reads all of its fields
 */
export function gcsimFieldRead(
  path: readonly string[],
  members: readonly CharacterKey[],
  kits: NonNullable<SimulationRequest['kits']>
): boolean {
  const [first, ...rest] = path
  if (first === 'keys') return true
  if (first === 'element') return rest.length === 2 && ELEMENTS.has(rest[1])
  if (first === 'airborne') return members.includes('Xianyun')
  if (first === 'stam') return true
  const ck = gcsimMember(first, members)
  if (!ck) return false
  const name = rest.join('.')
  if (rest.length === 2 && ACTION_KINDS[rest[0]])
    return (
      rest[1] === 'ready' ||
      (rest[1] === 'cd' && ['skill', 'burst', 'dash'].includes(rest[0]))
    )
  if (MEMBER_FIELDS.has(name)) return true
  if (rest[0] === 'status' && PARTY_STATUS[rest[1]])
    return members.includes(PARTY_STATUS[rest[1]].from)
  if (NIGHTSOUL.has(name)) return !!kits[ck]?.nightsoul
  return !!kits[ck]?.gcsimFields?.[name]
}

/** The elements an enemy aura made of two needs */
const AURA_PARTS: Record<string, readonly string[]> = {
  quicken: ['electro', 'dendro'],
  frozen: ['cryo', 'hydro'],
  burning: ['pyro', 'dendro'],
}

/**
 * juanlab: whether this gcsim field only means something with a member swapped out (`gone`; `members`:
 * the team after): the member's own, a status it gives, or an aura no one else has the element for
 */
export function gcsimFieldLost(
  path: readonly string[],
  gone: readonly CharacterKey[],
  members: readonly CharacterKey[]
): boolean {
  const [first, ...rest] = path
  if (first === 'airborne') return gone.includes('Xianyun')
  if (first === 'element')
    return (AURA_PARTS[rest[1]] ?? [rest[1]]).some(
      (el) =>
        gone.some((k) => getCharEle(k) === el) &&
        !members.some((k) => getCharEle(k) === el)
    )
  if (gcsimMember(first, gone)) return true
  const status = rest[0] === 'status' ? PARTY_STATUS[rest[1]] : undefined
  return !!status && gone.includes(status.from)
}

/** The calls a condition reads: the frame now, a random number */
export const GCSIM_CALLS = new Set(['f', 'rand'])

/** A gcsim condition's fields read from the fight now (`t`) */
export function gcsimLookup(
  t: number,
  {
    actionReadyAt,
    actions,
    current,
    ctxAt,
    energy,
    kits,
    live,
    members,
    opener = false,
    reactions,
    skipOptionalBursts,
    states,
  }: {
    actionReadyAt: SimCore['actionReadyAt']
    actions: SimulationResult['actions']
    /** The action playing, when the condition is read at its earliest cancel (not yet in `actions`) */
    current?: () =>
      | { characterKey: CharacterKey; kind?: RotationActionKind; text: string }
      | undefined
    ctxAt: SimCore['ctxAt']
    energy?: ReturnType<typeof createEnergyPlan>
    kits: NonNullable<SimulationRequest['kits']>
    live: SimTimeline['live']
    members: readonly CharacterKey[]
    opener?: boolean
    reactions?: SimTimeline['reactions']
    skipOptionalBursts?: (opener: boolean) => boolean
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
        if (rest.length !== 2 || !ELEMENTS.has(rest[1])) return undefined
        if (reactions?.hasAuraAt) return reactions.hasAuraAt(t, rest[1]) ? 1 : 0
        const element = rest[1] as HitElement
        return ctxAt(t, live.onField).absorb([element]) === element ? 1 : 0
      }
      if (first === 'stam') return ctxAt(t, live.onField).stamina.value
      // (gcsim: a jump under Xianyun's airborne buff leaves the player airborne until it plunges)
      if (first === 'airborne') {
        const last = current?.() ?? actions.at(-1)
        return last?.characterKey === live.onField &&
          /^j/i.test(last.text) &&
          ctxAt(t, live.onField).hasBuff('Xianyun', ['Xianyun', '_airborne'])
          ? 1
          : 0
      }
      const ck = gcsimMember(first, members)
      if (!ck) return undefined
      const kind = ACTION_KINDS[rest[0]]
      if (kind && rest.length === 2) {
        const readyAt = actionReadyAt(ck, action(kind), t)
        if (rest[1] === 'ready') {
          if (readyAt > t) return 0
          if (kind === 'burst') {
            if (skipOptionalBursts?.(opener)) return 0
            const cur = current?.()
            const extra =
              cur?.characterKey === ck && cur.kind === 'burst' ? 1 : 0
            if (
              energy?.wouldSkip(
                ck,
                { kind: 'burst', text: 'Q?', optional: true },
                actions,
                false,
                extra
              )
            )
              return 0
          }
          return 1
        }
        if (rest[1] === 'cd') return Math.max(0, readyAt - t)
        return undefined
      }
      const name = rest.join('.')
      if (name === 'onfield') return live.onField === ck ? 1 : 0
      const ctx = ctxAt(t, ck)
      const own = kits[ck]?.gcsimFields?.[name]
      // (gcsim's NextNormalCounter: the next Normal Attack's hit, 1 after the string's last)
      if (name === 'normal')
        return live.onField === ck
          ? (own?.(ctx, states.get(ck)) ?? live.normalCounter + 1)
          : 1
      if (name === 'cons') return ctx.constellation(ck)
      if (name === 'hpratio') return ctx.hpRatio(ck) ?? 1
      if (name === 'bolratio') return ctx.bondRatio(ck)
      if (rest[0] === 'status' && PARTY_STATUS[rest[1]])
        return PARTY_STATUS[rest[1]].read(ctx) ? 1 : 0
      if (NIGHTSOUL.has(name)) {
        const ns = kits[ck]?.nightsoul?.(ctx, states.get(ck))
        if (!ns) return undefined
        return name === 'nightsoul.state' ? (ns.active ? 1 : 0) : ns.points
      }
      return own?.(ctx, states.get(ck))
    },
    call(name) {
      if (name === 'f') return t
      if (name === 'rand') return ctxAt(t, live.onField).random()
      return undefined
    },
  }
}
