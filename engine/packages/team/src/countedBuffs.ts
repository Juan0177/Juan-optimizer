import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** Points, health or healing as a buff's state: up to `most`, in steps of `step` */
interface Count {
  path: readonly [sheet: string, name: string]
  most: number
  step?: number
  /** Whose it is (default: anyone's, as gear's are) */
  of?: CharacterKey
}

/**
 * The buffs with a count as their state that formulas only multiply. A formula reads the count
 * itself, so one made once is right for every count a play has (these have hundreds of them).
 */
const COUNTS: readonly Count[] = [
  { path: ['Furina', 'burstFanfare'], most: 400, of: 'Furina' },
  { path: ['Furina', 'c2Overstack'], most: 400, of: 'Furina' },
  { path: ['Neuvillette', 'a4Hp'], most: 50, of: 'Neuvillette' },
  { path: ['SongOfDaysPast', 'healing'], most: 15000, step: 1000 },
  { path: ['FragmentOfHarmonicWhimsy', 'stacks'], most: 3 },
  { path: ['MarechausseeHunter', 'set4'], most: 3 },
  { path: ['FlowerOfParadiseLost', 'stacks'], most: 4 },
  { path: ['CrimsonWitchOfFlames', 'stack'], most: 3 },
]
const countOf = new Map(COUNTS.map((count) => [count.path.join('.'), count]))

/** The count a state is (0: none); undefined for one that the buff's formulas do not know */
function countIn({ most, step = 1 }: Count, state: string | undefined) {
  if (state === undefined) return 0
  const count = Number(state)
  return `${count}` === state && count >= 0 && count <= most && !(count % step)
    ? count
    : undefined
}

/** Tells the count that a state of this buff is, for one whose states are counts */
export function countStates(path: readonly string[]) {
  const count = countOf.get(path.join('.'))
  return count && ((state: string | undefined) => countIn(count, state))
}

/** The buffs with counts that a member can have */
export const countedBuffs = (characterKey: CharacterKey) =>
  COUNTS.filter(({ of }) => !of || of === characterKey).map(({ path }) => path)
