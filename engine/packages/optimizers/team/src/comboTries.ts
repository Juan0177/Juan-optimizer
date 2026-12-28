const LOW = Number.NEGATIVE_INFINITY
/** How far off a guess is by chance, beside each change of it and each two of them */
const CHANCE = 0.3

/** Changes to make at once, by their places among all of them, and what they are told to lead to */
export interface Guess {
  list: readonly number[]
  worth: number
  /** What it is held back by */
  held: number
}

/** How much two combinations have in common: changes, and pairs of them */
const alike = ({ list }: Guess, other: Guess) => {
  const both = list.filter((i) => other.list.includes(i)).length
  return (both * (both + 1)) / 2
}

/**
 * Combinations to try, the likeliest first. How far off one was told says how far off others are: a
 * change, and two of them together, are off by as much in each combination they are in (what is
 * likeliest, given all that were tried).
 */
export function createComboTries(guesses: readonly Guess[]) {
  const pool = guesses.map((guess) => ({
    guess,
    /** How much it is like each one tried, beside those tried before that */
    likes: [] as number[],
    off: 0,
  }))
  return {
    /** The likeliest not tried yet, and what it is expected to lead to */
    likeliest() {
      let best: { guess: Guess; expected: number } | undefined
      let most = LOW
      for (const { guess, off } of pool) {
        const expected = guess.worth + off - guess.held
        if (!(expected > most)) continue
        most = expected
        best = { guess, expected }
      }
      return best
    },
    /** Takes one out to try it: the others learn from what it leads to */
    take(guess: Guess) {
      const at = pool.findIndex((one) => one.guess === guess)
      const [tried] = pool.splice(at, 1)
      return (gave: number) => {
        const likeness = ({ guess: other, likes }: typeof tried) =>
          likes.reduce(
            (left, like, t) => left - like * tried.likes[t],
            alike(other, guess)
          )
        const sure = Math.sqrt(likeness(tried) + CHANCE)
        const more = (gave - guess.worth - tried.off) / sure
        for (const one of pool) {
          const like = likeness(one) / sure
          one.likes.push(like)
          one.off += like * more
        }
      }
    },
  }
}
