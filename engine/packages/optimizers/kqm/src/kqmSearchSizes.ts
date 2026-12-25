import { artifactData, weaponData } from '@genshin-optimizer/engine/formulas'
import type { ArtifactSetKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { KqmScore } from '@genshin-optimizer/gi/solver'
import { betterScore, compareScores } from '@genshin-optimizer/gi/solver'

/*
 * KQM mode: every optimized member gets KQM Standards artifacts instead of the inventory's, and
 * any weapon of its type (at the refinement set for its rarity), all chosen for the team's
 * rotation damage. KQM Standards (KQMS): five 5★ artifacts at +20 (HP flower, ATK plume), 2
 * rolls of every substat (average roll value), and 20 more rolls placed freely, at most 2 per
 * piece whose main stat is not that stat (10 for a stat no main stat has). The other artifact
 * standards (`TeamOptKqm.standard`: Good, Great, Top, Perfect) build each piece as the game makes
 * one, more of its lines and upgrades on wanted stats at each (`KQM_TIERS`).
 */

/**
 * The contenders a run settles on, per member after the first round: its best screened weapons,
 * 4-piece sets and 2-piece bonuses, besides what its build holds
 */
export const CONTENDER_WEAPONS = 8

export const CONTENDER_FOUR = 8

export const CONTENDER_TWO_CLASSES = 7

/** …and any other within this share of the best screened total, up to `CONTENDERS_MOST` */
const CONTENDER_MARGIN = 0.06

const CONTENDERS_MOST = 12

/**
 * Sets and weapons whose effects reach the team (their sheets' team buffs): worth little to a
 * member while a teammate's gives the same, so they always stay contenders (a later round
 * may hand one over)
 */
export const teamSet = (k: string) =>
  !!artifactData(k as ArtifactSetKey)?.teamBuff

export const teamWeapon = (k: string) => !!weaponData(k as WeaponKey)?.teamBuff
/** The stats a weapon raises, its wielder's or its teammates' */
export function weaponStats(k: string): ReadonlySet<string> {
  const { premod, total, teamBuff } = weaponData(k as WeaponKey) ?? {}
  return new Set(
    [premod, total, teamBuff?.premod, teamBuff?.total].flatMap((stats) =>
      Object.keys(stats ?? {})
    )
  )
}
/** A weapon that raises the Energy Recharge of its wielder's teammates */
export const sharesEnergyRecharge = (k: string) => {
  const { premod, total } = weaponData(k as WeaponKey)?.teamBuff ?? {}
  return !!(premod?.enerRech_ ?? total?.enerRech_)
}

/** The best `few`, and any other within `CONTENDER_MARGIN` of the best's total, up to `CONTENDERS_MOST` */
export function contendersOf<T>(
  sorted: { item: T; score: KqmScore }[],
  few: number
) {
  const best = sorted[0]?.score.total ?? 0
  return sorted
    .filter(
      ({ score }, i) =>
        i < few ||
        (i < CONTENDERS_MOST && score.total >= best * (1 - CONTENDER_MARGIN))
    )
    .map(({ item }) => item)
}

/**
 * The screen a member's weapons are narrowed by (`contendersOf`), best first: each weapon's best
 * build found in its step (with the member's current sets, or any), else its score
 * with the current artifacts, which a weapon that wants other substats (a non-ER one after an ER
 * one) never reaches
 */
export function weaponScreen<W extends { key: string; refinement: number }>(
  screened: readonly { weapon: W; score: KqmScore }[],
  found: readonly ({ build: { weapon: W }; score: KqmScore } | undefined)[]
): { weapon: W; score: KqmScore }[] {
  const id = (w: W) => `${w.key}@${w.refinement}`
  const best = new Map<string, KqmScore>()
  for (const top of found) {
    if (!top) continue
    const known = best.get(id(top.build.weapon))
    if (!known || betterScore(top.score, known))
      best.set(id(top.build.weapon), top.score)
  }
  return screened
    .map(({ weapon, score }) => {
      const known = best.get(id(weapon))
      return {
        weapon,
        score: known && betterScore(known, score) ? known : score,
      }
    })
    .sort((a, b) => compareScores(a.score, b.score))
}

/** A score's distance from its requirements against another's: lower first, alike within 1e-9 */
const byDeficit = (a: KqmScore, b: KqmScore) =>
  a.deficit < b.deficit - 1e-9 ? -1 : b.deficit < a.deficit - 1e-9 ? 1 : 0

/**
 * A member's 2-piece bonuses by their worth to it, best first, alike ones in one class (a bonus
 * worth the same counts once): closer to its requirements first (a 2-piece ER set for a member
 * short of ER, which adds no damage on its current stats), then more damage, then `pref`.
 * `gains`: worth more than no bonus at all.
 */
export function twoPieceClasses<K extends string>(
  sets: readonly K[],
  worth: (set: K) => KqmScore,
  none: KqmScore,
  pref: (set: K) => number
): { score: KqmScore; sets: K[]; gains: boolean }[] {
  const classes: { score: KqmScore; sets: K[]; gains: boolean }[] = []
  for (const x of sets
    .map((k) => ({ k, score: worth(k) }))
    .sort(
      (a, b) =>
        byDeficit(a.score, b.score) ||
        b.score.total - a.score.total ||
        pref(a.k) - pref(b.k)
    )) {
    const same = classes.find(
      (c) =>
        !byDeficit(c.score, x.score) &&
        Math.abs(c.score.total - x.score.total) <=
          1e-9 * Math.abs(x.score.total)
    )
    if (same) same.sets.push(x.k)
    else
      classes.push({
        score: x.score,
        sets: [x.k],
        gains:
          byDeficit(x.score, none) < 0 ||
          (!byDeficit(x.score, none) &&
            x.score.total > none.total + 1e-9 * Math.abs(none.total)),
      })
  }
  return classes
}

/** Members' builds per team step (search breadth) */
export const WEAPONS_SEARCHED = 4

/** …and the sets each of them is searched with, of all in the order of `screenSets` */
export const SETS_SEARCHED = 3
export const SETS_SEARCHED_FULL = 6

export const TWO_PIECE_CLASSES = 5

/**
 * Times a better build found after the rankings is taken, and the rounds go on. Passes stop as
 * soon as none is found (after 1 to 4 for nearly every team): this only ends a run whose passes
 * would keep finding one. At 4, runs with own locks or targets stopped up to 6% short.
 */
export const ADOPT_PASSES = 10

/**
 * A member's best ranked weapons and sets searched as pairs at the end (the rankings hold each
 * weapon with the build's sets and each set with the build's weapon: a pair that only wins
 * together is in neither)
 */
export const PAIR_WEAPONS = 5

export const PAIR_SETS = 5
/** Better weapons short of only their holder's Energy Recharge, tried with every set */
export const PAIR_SHORT_WEAPONS = 2

/** A Favonius or Sacrificial holder's best other ranked weapons tried on a hand-over */
export const HANDOFF_WEAPONS = 2

/** Ranked unmet ER-blocked weapons tried per member for two-member Energy weapon moves */
export const ENERGY_PAIR_OPTIONS = 2

/** Top Energy-relevant weapons tried on a short teammate in a two-member Energy weapon move */
export const ENERGY_PAIR_WEAPONS = 4

/** Top Energy-relevant weapons tried on a second short teammate when multiple teammates fall short */
export const ENERGY_CASCADE_WEAPONS = 2

/** Team-Energy weapons a teammate tries for a member short of its own ER */
export const TEAM_RELIEF_WEAPONS = 2

/** Searches again for a settled Favonius holder whose build misses the requirement its CRIT sets */
export const SETTLE_AGAIN = 2

/** The builds of a Favonius holder tried with more CRIT Rate for the team's Energy */
export const CRIT_STEPS = 4
/** …and how often a better one is taken in a row */
export const CRIT_TUNES = 3

/** The ranked options so near the team's best, or above it, that they are played themselves */
export const NEAR_SHARE = 0.006
export const NEAR_OPTIONS = 8
/**
 * …and the kinds of gear this near that play otherwise (other Max HP, heals or an extra hit): the
 * best option of each is played itself, and the others of its kind count as it does. A play that
 * tells about this many others pays off further behind.
 */
export const NEAR_KIND = 0.016
export const NEAR_ALIKE = 4
export const NEAR_ALIKE_KIND = 0.06
export const NEAR_KINDS = 8
/** The sets handed to a teammate that come as near, played themselves */
export const NEAR_HAND_OVERS = 2
/** …and those this near, after which the member who gave its set up tries its other best weapons */
export const NEAR_GIVEN = 0.025
/** The better teams of one kind played themselves at most, until one of them holds */
export const OWN_PLAYS_TRIED = 6

/** Rounds after a ranked option is taken, at most */
export const ADOPT_ROUNDS = 2

/** Rounds past the last while a Favonius holder's new CRIT leaves an ER target short, at most */
export const CRIT_ROUNDS = 2

/**
 * A ranked weapon's option in a ranking's progress, as many sets' (its search, its teammates
 * searched again, its problem built on the page: a set's is one search in the workers)
 */
export const WEAPON_OPTION = 10

/** Times the rotation is played again for the builds found (each time they change it) */
export const REPLAYS = 2

/** Plays kept for other builds that play the same (a few MB each: their attacks) */
export const PLAYS_KEPT = 12

/** Finished set searches kept for comparisons, per way of playing (small: a build and score) */
export const SEARCHES_KEPT = 6000
