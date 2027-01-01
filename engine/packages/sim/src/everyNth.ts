import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from './kits'
import type {
  ParsedRotation,
  RotationAction,
  RotationCopy,
  RotationStep,
} from './parse'
import { MAX_LOOPS } from './rotationTokens'

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/**
 * A Burst cadence of its own: of a member's Bursts used when ready ("Q?"), every second one is
 * left out, for a rotation that holds more than one ("Q?" in both of its two laps). Just above
 * every rotation, which is what it is wherever cadences are read as whole rotations
 */
export const EVERY_OTHER_BURST = 1 + 2 ** -10

/** A Burst cadence as it is played: every Nth rotation from 2, `EVERY_OTHER_BURST`, else every one */
export function cadencePlayed(every: number | undefined) {
  if (every === EVERY_OTHER_BURST) return every
  const n = Math.round(every ?? 1)
  return n >= 2 ? n : 1
}

/** A Burst used when ready ("Q?", "Q/N3") with no cadence of its own written ("Q?[every=2]") */
export const isUnpacedBurst = (
  a: Pick<RotationAction, 'every' | 'optional' | 'text'>
) => (a.optional || /\?$/.test(a.text)) && !a.every

const everyOf =
  (burstEvery: Partial<Record<CharacterKey, number>>) => (ck: CharacterKey) =>
    cadencePlayed(burstEvery[ck])

/**
 * How often an action comes round: every Nth rotation as written ("Q[every=2]"), a Burst as its
 * member's cadence has it when that is every 2nd or rarer
 */
const turnOf = (a: RotationAction, every: number) =>
  a.kind === 'burst' && every >= 2 ? every : (a.every ?? 1)

/** `turnOf` of the actions, and of their fallbacks ("E?/Q", "[E? N1 : Q]") */
const turnsOf = (actions: readonly RotationAction[], every: number): number[] =>
  actions.flatMap((a) => [
    turnOf(a, every),
    ...turnsOf(a.otherwise ?? [], every),
  ])

/** The Bursts used when ready among the actions and their fallbacks, in the order written */
const unpacedBursts = (actions: readonly RotationAction[]): RotationAction[] =>
  actions.flatMap((a) => [
    ...(a.kind === 'burst' && isUnpacedBurst(a) ? [a] : []),
    ...unpacedBursts(a.otherwise ?? []),
  ])

/** The place of each Burst `EVERY_OTHER_BURST` alternates in, and how many each member has */
function alternatingBursts(
  steps: readonly RotationStep[],
  every: (ck: CharacterKey) => number
) {
  const place = new Map<RotationAction, number>()
  const count = new Map<CharacterKey, number>()
  for (const { characterKey, actions } of steps) {
    if (every(characterKey) !== EVERY_OTHER_BURST) continue
    for (const burst of unpacedBursts(actions)) {
      const n = count.get(characterKey) ?? 0
      place.set(burst, n)
      count.set(characterKey, n + 1)
    }
  }
  return { place, count }
}

/**
 * The action in one copy, marked where it doesn't come round: a Burst "short only", anything else
 * left out; in fallbacks too
 */
const inTurn = (
  a: RotationAction,
  every: number,
  comesRound: (a: RotationAction, n: number) => boolean
): RotationAction => {
  const otherwise = a.otherwise?.map((o) => inTurn(o, every, comesRound))
  const isOff = !comesRound(a, turnOf(a, every))
  if (!otherwise && !isOff) return a
  return {
    ...a,
    ...(isOff &&
      (a.kind === 'burst' ? { onlyShort: true } : { offTurn: true })),
    ...(otherwise && { otherwise }),
  }
}

/** Copies' block ids apart: each copy's blocks decided on their own ("{A Q? | B N1}") */
const BLOCK_IDS_PER_COPY = 1_000_000

const inCopy = (a: RotationAction, k: number): RotationAction =>
  !k || (!a.blocks && a.blockLead === undefined && !a.otherwise)
    ? a
    : {
        ...a,
        ...(a.blocks && {
          blocks: a.blocks.map((b) => ({
            ...b,
            id: b.id + k * BLOCK_IDS_PER_COPY,
          })),
        }),
        ...(a.blockLead !== undefined && {
          blockLead: a.blockLead + k * BLOCK_IDS_PER_COPY,
        }),
        ...(a.otherwise && { otherwise: a.otherwise.map((o) => inCopy(o, k)) }),
      }

/**
 * Whether a copy's step plays anything: not when only actions left out remain, with the groups
 * they lead ("[Q E N1]?" with no fallback); a member's with a short Burst may still play it
 * ("Varesa Q": her Volcano Kablam, decided where it is played)
 */
function stepPlays(
  characterKey: CharacterKey,
  actions: readonly RotationAction[]
) {
  if (kitModels[characterKey]?.shortBurstVariant) return actions.length > 0
  const omitted = new Set<number>()
  let plays = false
  for (const a of actions) {
    const out =
      (a.inGroup !== undefined && omitted.has(a.inGroup)) ||
      ((!!a.onlyShort || !!a.offTurn) && !a.otherwise?.length)
    if (out && a.group !== undefined) omitted.add(a.group)
    if (!out) plays = true
  }
  return plays
}

/**
 * The written rotations a cadence repeats over (`everyNthBursts`' `loops`): the members' every-Nth
 * Bursts and the actions written so together (every 2nd and 3rd: 6), the longest one past
 * `MAX_LOOPS`; 2 for an odd number of Bursts of which every second one is left out; 1 when
 * everything in the rotation comes round every time
 */
export function burstCycle(
  rotation: Pick<ParsedRotation, 'steps'>,
  burstEvery: Partial<Record<CharacterKey, number>>
) {
  const every = everyOf(burstEvery)
  const alternating = [...alternatingBursts(rotation.steps, every).count]
  const ns = [
    ...new Set([
      ...rotation.steps
        .flatMap((s) => turnsOf(s.actions, every(s.characterKey)))
        .filter((n) => n > 1),
      ...(alternating.some(([, n]) => n % 2) ? [2] : []),
    ]),
  ]
  if (!ns.length) return 1
  const cycle = ns.reduce((l, n) => (l * n) / gcd(l, n), 1)
  return cycle > MAX_LOOPS ? Math.max(...ns) : cycle
}

/**
 * Each member's place in its Burst cadence when the written rotation starts (`everyNthBursts`'
 * `fromCopy`). An opener played before it stands for one rotation of the members who burst in it,
 * and of everyone in a fight from no Energy: a Burst every 2nd rotation never comes in rotations 1
 * and 2 back-to-back, or after a single rotation from 0 Energy.
 */
export function cadenceStart(
  opener: readonly RotationStep[] | undefined,
  emptyStart: boolean
): number | Partial<Record<CharacterKey, number>> {
  if (!opener?.some((s) => s.actions.length)) return 0
  if (emptyStart) return 1
  return Object.fromEntries(
    opener.flatMap((s) =>
      s.actions.some((a) => a.kind === 'burst') ? [[s.characterKey, 1]] : []
    )
  )
}

/**
 * The rotation as played when some members use their Elemental Burst only every Nth rotation
 * (KQM's ER calculator, "Burst: Every 2nd"), or an action is written so ("E[every=2]"): `loops`
 * written rotations in a row, each such action kept in one of every N of them (a step left with
 * nothing to do is left out, no swap to it). `index` is each played action's position in the
 * written rotation (for its timing edits).
 * `copies`: exactly that many written rotations instead (the first few counted from the start).
 * Undefined when everything in the rotation comes round every time.
 */
export function everyNthBursts(
  rotation: ParsedRotation,
  burstEvery: Partial<Record<CharacterKey, number>>,
  copies?: number,
  /** The first copy's place in the cadence, every member's or each one's (`cadenceStart`) */
  fromCopy: number | Partial<Record<CharacterKey, number>> = 0
): { rotation: ParsedRotation; loops: number; index: number[] } | undefined {
  const every = everyOf(burstEvery)
  const offsetOf =
    typeof fromCopy === 'number'
      ? () => fromCopy
      : (ck: CharacterKey) => fromCopy[ck] ?? 0
  // (an opener that has the action stands for one rotation of it)
  const isOpened = (ck: CharacterKey, kind: RotationAction['kind']) =>
    !!rotation.opener?.some(
      (s) => s.characterKey === ck && s.actions.some((a) => a.kind === kind)
    )
  const cycle = burstCycle(rotation, burstEvery)
  const { place, count } = alternatingBursts(rotation.steps, every)
  if ((cycle < 2 && !place.size) || (copies !== undefined && copies < 1))
    return undefined
  const loops = copies ?? cycle
  const steps: RotationStep[] = []
  const index: number[] = []
  const omittedOptionalBursts: Partial<Record<CharacterKey, number>> = {}
  const copyList: RotationCopy[] = []
  for (let k = 0; k < loops; k++) {
    const copy: RotationCopy = { start: index.length }
    copyList.push(copy)
    let i = 0
    for (const step of rotation.steps) {
      const actions: RotationAction[] = []
      for (const action of step.actions) {
        // (a Burst out of its copy stays as "short only": the simulation knows which one is
        // Varesa's Kablam or Flins' Symphony, and leaves the full ones out)
        actions.push(
          inCopy(
            inTurn(action, every(step.characterKey), (a, n) => {
              const at = place.get(a)
              const offset =
                a.kind === 'burst'
                  ? offsetOf(step.characterKey)
                  : +isOpened(step.characterKey, a.kind)
              return at === undefined
                ? (k + offset) % n === 0
                : (k * count.get(step.characterKey)! + at + offset) % 2 === 0
            }),
            k
          )
        )
        index.push(i)
        i++
      }
      // (a step left with nothing but such Bursts is left out, its swap too)
      // (an alternative, "Q/N1", is played instead: the step stays)
      if (stepPlays(step.characterKey, actions))
        steps.push({ ...step, actions })
      else {
        // (a group's own Burst counts once: "[Q Q?]?" left out is one optional Burst)
        const omittedOpt = actions.filter(
          (a) =>
            a.kind === 'burst' &&
            a.onlyShort &&
            a.optional &&
            a.inGroup === undefined
        ).length
        if (omittedOpt) {
          omittedOptionalBursts[step.characterKey] =
            (omittedOptionalBursts[step.characterKey] ?? 0) + omittedOpt
          copy.omittedOptionalBursts ??= {}
          copy.omittedOptionalBursts[step.characterKey] =
            (copy.omittedOptionalBursts[step.characterKey] ?? 0) + omittedOpt
        }
        index.splice(index.length - actions.length, actions.length)
      }
    }
  }
  return {
    rotation: {
      ...rotation,
      steps,
      ...(Object.keys(omittedOptionalBursts).length && {
        omittedOptionalBursts,
      }),
      copies: copyList,
    },
    loops,
    index,
  }
}
