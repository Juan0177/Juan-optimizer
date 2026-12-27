import type {
  BurstCadence,
  BurstChoice,
  BurstChoices,
  BurstEvery,
  BurstMember,
  BurstPlan,
  OpenerPlay,
  PlannedRotation,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  BURST_CADENCES,
  burstMembers,
  burstPlan,
  currentPlan,
  eachBurstPlan,
  playedPlan,
  singleKeys,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember, TimingEdit } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstEntry, BurstMemory } from './burstMemory'
import type { PlanBuilds, ReadyBuilds } from './burstScenarioRun'
import { isReady } from './burstScenarioRun'

/** A tab's rotation as its Burst plans start from it */
export interface BurstContext {
  text: string
  names: readonly RotationMember[]
  /** Played before it */
  opener: OpenerPlay
  /** The frames set by hand for its actions */
  edits: Record<number, TimingEdit>
  /** The Burst cadences set by hand on the tab's ER calculator */
  set: BurstEvery
  /** The builds the tab has for it already */
  own?: PlanBuilds
}

/** One way to use a member's Burst, all else as it is */
export interface BurstCell {
  /** Every nth rotation; 0: never */
  cadence: number
  isNow: boolean
  /** Undefined: it leaves nothing to play, or can't be played */
  plan?: BurstPlan
}

export interface BurstRow {
  member: BurstMember
  /** What it plays in its Burst's place in the rotations without it ('': nothing) */
  instead: string
  cells: BurstCell[]
}

/** A rotation's Burst plans, as they are known now */
export interface BurstBoard {
  /** How often a Burst may be used, for the table's columns */
  cadences: number[]
  rows: BurstRow[]
  /**
   * The rotation as it is, each change of one member's Burst, and the other rotations the player
   * compares with it
   */
  plans: BurstPlan[]
  /** The changes of several members at once (`of`: of all of these) */
  combinations: (of?: readonly CharacterKey[]) => Iterable<BurstPlan>
  /** The rotation with these changes; undefined: it can't be played */
  planOf: (choices: BurstChoices) => BurstPlan | undefined
  /** …with Bursts used this often, and played in their places what the board has there */
  wayOf: (every: BurstEvery) => BurstPlan | undefined
  /** What each member's Burst does in a plan */
  burstsOf: (plan: BurstPlan) => BurstChoices
}

const otherKey = (text: string) => `own:${text}`
/** Another rotation to compare, as a plan */
export const otherPlan = (text: string): BurstPlan => ({
  key: otherKey(text),
  choices: {},
  text,
  burstEvery: {},
})
export const isOther = ({ key }: BurstPlan) => key.startsWith('own:')

/** A rotation's Burst plans for what is known of them: the same board as long as that is */
export function burstBoards({
  text,
  names,
  opener,
  edits,
  set,
  own,
}: BurstContext) {
  /** What tells a plan's builds from another's (`BurstMemory.built`) */
  const keyOf = (plan: BurstPlan) =>
    JSON.stringify([
      playedPlan({ set }, plan),
      opener.text,
      !!opener.text && !!opener.counted,
    ])
  const ownKey = keyOf(currentPlan({ text, names, edits }))
  const builtOf = (memory: BurstMemory, plan: BurstPlan) =>
    (!plan.key && own) || memory.built.get(keyOf(plan))?.builds

  let last:
    | (Pick<BurstMemory, 'instead' | 'settled' | 'others'> & {
        every?: BurstEvery
        board: BurstBoard
      })
    | undefined
  const boardOf = (memory: BurstMemory): BurstBoard => {
    const { instead, settled, others } = memory
    const now = own ?? memory.built.get(ownKey)?.builds
    const every = now?.shown && now.every
    if (
      last?.every !== every ||
      last?.instead !== instead ||
      last?.settled !== settled ||
      last?.others !== others ||
      !last
    )
      last = {
        every,
        instead,
        settled,
        others,
        board: newBoard({
          rotation: { text, names, edits, every, set },
          instead: {
            ...(settled?.text === text && settled.instead),
            ...instead,
          },
          others,
          keyOf,
        }),
      }
    return last.board
  }

  /** Every plan of the rotation as it is now that has builds, the best first */
  const knownOf = (memory: BurstMemory): KnownPlan[] => {
    const board = boardOf(memory)
    const known = new Map<string, KnownPlan>()
    if (own) known.set('', { plan: board.plans[0], builds: own })
    for (const [key, { builds, bursts, other }] of memory.built) {
      const plan =
        other === undefined
          ? board.planOf(bursts)
          : others(memory, other)
            ? otherPlan(other)
            : undefined
      // (found for another rotation the tab had: this one can't be made of it)
      if (plan && !known.has(plan.key) && keyOf(plan) === key)
        known.set(plan.key, { plan, builds })
    }
    const dps = ({ builds }: KnownPlan) =>
      isReady(builds) ? builds.shown.dps : -1
    return [...known.values()].sort((a, b) => dps(b) - dps(a))
  }
  return { keyOf, builtOf, boardOf, knownOf }
}

const others = (memory: BurstMemory, text: string) =>
  memory.others.includes(text)

export interface KnownPlan {
  plan: BurstPlan
  builds: PlanBuilds
}
export type ReadyPlan = KnownPlan & { builds: ReadyBuilds }
export const isReadyPlan = (known: KnownPlan | undefined): known is ReadyPlan =>
  isReady(known?.builds)

/** What a plan's builds are kept with (`BurstStore.keep`) */
export const burstEntry = (
  board: BurstBoard,
  plan: BurstPlan,
  builds: PlanBuilds
): BurstEntry => ({
  builds,
  bursts: board.burstsOf(plan),
  ...(isOther(plan) && { other: plan.text }),
})

function newBoard({
  rotation,
  instead,
  others,
  keyOf,
}: {
  rotation: PlannedRotation
  instead: Partial<Record<CharacterKey, string>>
  others: readonly string[]
  keyOf: (plan: BurstPlan) => string
}): BurstBoard {
  const members = burstMembers(rotation)
  const singles = new Map<string, BurstPlan>()
  for (const plan of eachBurstPlan(rotation, members, instead)) {
    if (singleKeys(plan).length > 1) break
    singles.set(keyOf(plan), plan)
  }
  const cadences = [
    ...new Set([
      ...BURST_CADENCES.filter((n) => n),
      ...members.map((m) => m.now).sort((a, b) => a - b),
      0,
    ]),
  ]
  const planOf = (choices: BurstChoices) =>
    burstPlan(rotation, members, choices)
  const wayOf = (every: BurstEvery) => {
    const plan = planOf(
      Object.fromEntries(
        (Object.entries(every) as [CharacterKey, number][]).map(
          ([k, cadence]) => [
            k,
            {
              cadence: cadence as BurstCadence,
              instead: instead[k],
            } satisfies BurstChoice,
          ]
        )
      )
    )
    // (one that plays the same as another has that one's builds)
    return plan && (singles.get(keyOf(plan)) ?? plan)
  }
  const rows = members.map((member): BurstRow => {
    const { characterKey, now } = member
    return {
      member,
      instead: instead[characterKey] ?? member.instead,
      cells: cadences.map((cadence): BurstCell => {
        const isNow = cadence === now
        if (!isNow && !isCadence(cadence)) return { cadence, isNow }
        const plan = wayOf({ [characterKey]: cadence })
        return { cadence, isNow: isNow && !plan?.key, plan }
      }),
    }
  })
  const together = (
    who: readonly BurstMember[],
    least: number
  ): Iterable<BurstPlan> => ({
    *[Symbol.iterator]() {
      for (const plan of eachBurstPlan(rotation, who, instead))
        if (singleKeys(plan).length >= least) yield plan
    },
  })
  const all = together(members, 2)
  return {
    cadences,
    rows,
    plans: [...singles.values(), ...others.map(otherPlan)],
    combinations: (of) =>
      of
        ? together(
            members.filter((m) => of.includes(m.characterKey)),
            of.length
          )
        : all,
    planOf,
    wayOf,
    burstsOf: ({ choices }) =>
      Object.fromEntries(
        members.map(({ characterKey: k, now, instead }) => [
          k,
          {
            cadence: choices[k]?.cadence ?? (now as BurstCadence),
            instead: choices[k]?.instead ?? instead,
          } satisfies BurstChoice,
        ])
      ),
  }
}

const isCadence = (n: number): n is BurstCadence =>
  (BURST_CADENCES as readonly number[]).includes(n)
