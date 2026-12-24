export const bookKeys = ['wit', 'experience', 'advice'] as const
export type BookKey = (typeof bookKeys)[number]
export type Books = Record<BookKey, number>

export const bookExp: Books = { wit: 20000, experience: 5000, advice: 1000 }
/** Mora for each EXP given by a book */
const MORA_PER_EXP = 1 / 5

/** The EXP from each level to the one after it */
// biome-ignore format: a table
export const levelExp = [
  0, 1000, 1325, 1700, 2150, 2625, 3150, 3725, 4350, 5000, 5700, 6450, 7225,
  8050, 8925, 9825, 10750, 11725, 12725, 13775, 14875, 16800, 18000, 19250,
  20550, 21875, 23250, 24650, 26100, 27575, 29100, 30650, 32250, 33875, 35550,
  37250, 38975, 40750, 42575, 44425, 46300, 50625, 52700, 54775, 56900, 59075,
  61275, 63525, 65800, 68125, 70475, 76500, 79050, 81650, 84275, 86950, 89650,
  92400, 95175, 98000, 100875, 108950, 112050, 115175, 118325, 121525, 124775,
  128075, 131400, 134775, 138175, 148700, 152375, 156075, 159825, 163600,
  167425, 171300, 175225, 179175, 183175, 216225, 243025, 273100, 306800,
  344600, 386950, 434425, 487625, 547200,
]
const milestones = [20, 40, 50, 60, 70, 80, 90]
export const topLevel = 90

export type ExpStock = {
  level: number
  /** Towards the level after it */
  exp: number
  mora: number
  books: Books
  /** Stop just below the milestone instead of reaching it */
  below: boolean
}

/** The books to use up to the next milestone level, and what they leave */
export function expPlan({ level, exp, mora, books, below }: ExpStock) {
  const milestone = milestones.find((lvl) => lvl > level) ?? topLevel
  const needed =
    levelExp.slice(level, milestone).reduce((sum, exp) => sum + exp, 0) - exp
  const found = level < topLevel ? booksFor(books, needed, below) : undefined
  const used = found ?? { wit: 0, experience: 0, advice: 0 }
  const gained = bookKeys.reduce((sum, k) => sum + used[k] * bookExp[k], 0)
  const cost = gained * MORA_PER_EXP

  let endLevel = level
  let endExp = gained + exp
  while (endLevel < milestone && endExp >= levelExp[endLevel])
    endExp -= levelExp[endLevel++]
  return {
    milestone,
    needed: Math.max(0, needed),
    used,
    cost,
    /** Lost by going over the milestone (below 0: short of it) */
    over: gained - needed,
    end: {
      level: endLevel,
      exp: endLevel === milestone ? 0 : endExp,
      mora: mora - cost,
    },
    problem:
      level >= topLevel
        ? ('top' as const)
        : !found
          ? ('books' as const)
          : cost > mora
            ? ('mora' as const)
            : undefined,
  }
}

/** The books that waste the least EXP; none when there are not enough */
function booksFor(
  { wit, experience, advice }: Books,
  needed: number,
  below: boolean
): Books | undefined {
  let left = (below ? Math.floor : Math.ceil)(needed / 1000)
  const wits = Math.min(Math.floor(left / 20), wit)
  left -= wits * 20
  const experiences = Math.min(Math.floor(left / 5), experience)
  left -= experiences * 5
  const advices = Math.min(left, advice)
  left -= advices
  if (below || !left)
    return { wit: wits, experience: experiences, advice: advices }
  const oneMoreWit = { wit: wits + 1, experience: 0, advice: 0 }
  if (experiences === 3 && wits < wit) return oneMoreWit
  if (experiences < experience)
    return { wit: wits, experience: experiences + 1, advice: 0 }
  if (wits < wit) return oneMoreWit
  return undefined
}
