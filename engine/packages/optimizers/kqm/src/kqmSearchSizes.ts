import { artifactData, weaponData } from '@genshin-optimizer/engine/formulas'
import type { ArtifactSetKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { KqmScore } from '@genshin-optimizer/gi/solver'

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
 * A quick search's contenders per member after the first round (not `TeamOptKqm.fullSearch`): its best
 * screened weapons, 4-piece sets and 2-piece bonuses, besides what its build holds
 */
export const QUICK_WEAPONS = 8

export const QUICK_FOUR = 8

export const QUICK_TWO_CLASSES = 7

/** …and any other within this share of the best screened total, up to `QUICK_MOST` */
const QUICK_MARGIN = 0.06

const QUICK_MOST = 12

/**
 * Sets and weapons whose effects reach the team (their sheets' team buffs): worth little to a
 * member while a teammate's gives the same, so a quick search never leaves them out (a later round
 * may hand one over)
 */
export const teamSet = (k: string) =>
  !!artifactData(k as ArtifactSetKey)?.teamBuff

export const teamWeapon = (k: string) => !!weaponData(k as WeaponKey)?.teamBuff

/** The best `few`, and any other within `QUICK_MARGIN` of the best's total, up to `QUICK_MOST` */
export function contendersOf<T>(
  sorted: { item: T; score: KqmScore }[],
  few: number
) {
  const best = sorted[0]?.score.total ?? 0
  return sorted
    .filter(
      ({ score }, i) =>
        i < few || (i < QUICK_MOST && score.total >= best * (1 - QUICK_MARGIN))
    )
    .map(({ item }) => item)
}

/** Members' builds per team step (search breadth) */
export const WEAPONS_SEARCHED = 4

export const SETS_SEARCHED = 6

export const TWO_PIECE_CLASSES = 5

/** Problems a run keeps compiled (the rounds' and rankings' for every weapon of the team fit) */
export const PROBLEMS_KEPT = 200

/**
 * Times a ranked option better than its member's build is taken, and the rounds go on (passes stop
 * as soon as none is found; each takes the first kind found, so a Favonius and a ranked option
 * taken first still leave passes for a set handed to a teammate)
 */
export const ADOPT_PASSES = 4

/**
 * A member's best ranked weapons and sets searched as pairs at the end (the rankings hold each
 * weapon with the build's sets and each set with the build's weapon: a pair that only wins
 * together is in neither)
 */
export const PAIR_WEAPONS = 5

export const PAIR_SETS = 5

/** A Favonius holder's best other ranked weapons tried when its Favonius goes to a teammate */
export const HANDOFF_WEAPONS = 2

/** Rounds after a ranked option is taken, at most */
export const ADOPT_ROUNDS = 2

/**
 * A ranked weapon's option in a ranking's progress, as many sets' (its search, its teammates
 * searched again, its problem built on the page: a set's is one search in the workers)
 */
export const WEAPON_OPTION = 10

/** Times the rotation is played again for the builds found (each time they change it) */
export const REPLAYS = 2

/** Finished set searches kept for comparisons, per way of playing (small: a build and score) */
export const SEARCHES_KEPT = 6000
