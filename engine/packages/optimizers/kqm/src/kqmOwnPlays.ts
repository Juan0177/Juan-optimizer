import { otherAnswers, playChange } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import type { Score } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

type Builds = Partial<Record<CharacterKey, KqmBuild>>
type Gear = Partial<Pick<KqmBuild, 'weapon' | 'sets'>>

/** How the rotation goes with gear that changes it */
export interface OwnPlay {
  /** What makes it another play: the same for all builds that share it */
  id: string
  played: KqmPlayed
}

/** The members whose weapon or sets are judged roughly: without the little they change */
export type Roughly = Partial<
  Record<CharacterKey, { weapon?: true; sets?: true }>
>

/** Own plays kept, the last used */
const OWN_PLAYS_KEPT = 24

/**
 * How near the best (by total) a build judged roughly has to come to be judged by its own play:
 * the first time (over the published teams, heals, a Bond of Life and attack speed changed the
 * team's damage by 8% at most), then by what its play made of it before
 */
const NEAR_FIRST = 0.1
const NEAR = 0.02
/** A set that changes whole Skills is left out of a member's searches this far behind the best */
const FAR = 0.15

interface Candidates {
  sets: ArtifactSetKey[]
  weapons: WeaponKey[]
  refinements: Partial<Record<WeaponKey, number>>
}
/** The gear a play has the buffs and extra hits of, by member (`SimGear.candidates`) */
export type PlayCandidates = Partial<Record<CharacterKey, Candidates>>

/** Whether a play with some candidates has all that others are */
export const hasCandidates = (has: PlayCandidates, needs: PlayCandidates) =>
  (Object.keys(needs) as CharacterKey[]).every((ck) => {
    const own = has[ck]
    const { sets, weapons, refinements } = needs[ck]!
    return (
      !!own &&
      sets.every((s) => own.sets.includes(s)) &&
      weapons.every(
        (w) => own.weapons.includes(w) && own.refinements[w] === refinements[w]
      )
    )
  })

const joined = (a: Candidates, b: Candidates): Candidates => ({
  sets: [...new Set([...a.sets, ...b.sets])],
  weapons: [...new Set([...a.weapons, ...b.weapons])],
  refinements: { ...a.refinements, ...b.refinements },
})

/** What a member's gear answers otherwise than a play was answered (`otherAnswers`) */
type Difference = ReturnType<typeof otherAnswers>[number]
/** Whether it is about the sets worn (`<set>#<pieces>`), not the weapon */
const ofSets = ([, question]: Difference) => question.includes('#')

/** What is known of the gear around a play: kept with it */
interface AroundPlay {
  /** By member and gear */
  differences: Map<string, Difference[]>
  plays: Map<
    string,
    {
      id: string
      candidates: PlayCandidates
      played: Promise<KqmPlayed | undefined>
    }
  >
  /** How far a set that changes whole Skills came behind its member's best */
  behind: Map<string, number>
  /** What its own play made of a rough total, by the gear's differences */
  factors: Map<string, number>
}

/**
 * Gear that changes the rotation itself (a Sacrificial weapon's resets, Thundering Fury's
 * cooldowns, attack speed, heals and a Bond of Life) judged by the rotation as it plays with it:
 * the play now, which knows every buff of other gear, has none of that.
 */
export function createOwnPlays({
  candidatesOf,
  lastRead,
  lastReplayed,
  play,
  playedNow,
}: {
  /** What a member's search may give it */
  candidatesOf: (ck: CharacterKey) => Candidates
  /** The builds the play now was played with (none: before the first builds are found) */
  lastReplayed: { readonly value: Builds }
  /** The builds whose stats it read */
  lastRead: { readonly value: Builds }
  /** `candidates`: the gear it has the buffs and extra hits of */
  play: (
    read: Builds,
    worn: Builds,
    candidates: PlayCandidates
  ) => Promise<KqmPlayed | undefined> | KqmPlayed | undefined
  /** The play now, if the rotation is played at all */
  playedNow: () => KqmPlayed | undefined
}) {
  const around = new WeakMap<KqmPlayed, AroundPlay>()
  const aroundNow = () => {
    const now = playedNow()
    if (!now) return undefined
    let own = around.get(now)
    if (!own)
      around.set(
        now,
        (own = {
          differences: new Map(),
          plays: new Map(),
          behind: new Map(),
          factors: new Map(),
        })
      )
    return own
  }
  let count = 0

  /** What the play now asked of a member's gear that it answers otherwise */
  const differencesOf = (
    ck: CharacterKey,
    { weapon, sets }: Gear
  ): readonly Difference[] => {
    const answers = playedNow()?.gearAnswers?.[ck]
    if (!answers) return []
    const { differences } = aroundNow()!
    const key = JSON.stringify([ck, weapon?.key, weapon?.refinement, sets])
    let known = differences.get(key)
    if (!known) {
      const worn = {
        sets: { ...sets },
        weapon: weapon?.key,
        refinement: weapon?.refinement,
      }
      known = otherAnswers({ [ck]: answers }, { [ck]: worn }).filter(
        (d) => (ofSets(d) ? sets : weapon) && playChange(d[1])
      )
      differences.set(key, known)
    }
    return known
  }
  const littleOf = (ck: CharacterKey, gear: Gear) =>
    differencesOf(ck, gear).filter(
      ([, question]) => playChange(question) === 'some'
    )

  /** What a play of these builds needs, for `searched` to try its sets on it */
  const neededBy = (state: Builds, searched?: CharacterKey): PlayCandidates =>
    Object.fromEntries(
      (Object.keys(state) as CharacterKey[]).map((ck) => {
        const { sets, weapon } = state[ck]!
        const worn: Candidates = {
          sets: Object.keys(sets) as ArtifactSetKey[],
          weapons: [weapon.key],
          refinements: { [weapon.key]: weapon.refinement },
        }
        if (ck !== searched) return [ck, worn]
        const tried = { ...worn, sets: candidatesOf(ck).sets }
        return [ck, joined(tried, worn)]
      })
    )

  return {
    /**
     * The own play of these builds, the little that `roughly`'s gear changes left out; undefined:
     * they are judged by the play now. It has the buffs of what they wear and of all that
     * `searched` may; for builds that need more it is played again with every candidate.
     */
    async of(
      state: Builds,
      { roughly, searched }: { roughly?: Roughly; searched?: CharacterKey } = {}
    ): Promise<OwnPlay | undefined> {
      const other = (Object.keys(state) as CharacterKey[])
        .flatMap((ck) => differencesOf(ck, state[ck]!))
        .filter(
          (d) =>
            !roughly?.[d[0]]?.[ofSets(d) ? 'sets' : 'weapon'] ||
            playChange(d[1]) === 'skills'
        )
      if (!other.length) return undefined
      const { plays } = aroundNow()!
      const change = JSON.stringify(other)
      const needs = neededBy(state, searched)
      let own = plays.get(change)
      if (own) plays.delete(change)
      if (!own || !hasCandidates(own.candidates, needs)) {
        const worn = { ...lastReplayed.value }
        const read = { ...lastRead.value }
        for (const d of other) {
          const [member] = d
          const build = state[member]!
          const change = ofSets(d)
            ? { sets: build.sets }
            : { weapon: build.weapon }
          worn[member] = { ...(worn[member] ?? build), ...change }
          read[member] = { ...(read[member] ?? build), ...change }
        }
        // (needed for more: the search goes on with this gear, so for all that anyone may have)
        const candidates = own
          ? Object.fromEntries(
              Object.entries(needs).map(([ck, worn]) => [
                ck,
                joined(candidatesOf(ck as CharacterKey), worn),
              ])
            )
          : needs
        own = {
          id: `${++count}`,
          candidates,
          played: Promise.resolve(play(read, worn, candidates)),
        }
      }
      plays.set(change, own)
      if (plays.size > OWN_PLAYS_KEPT) plays.delete(plays.keys().next().value!)
      const played = await own.played
      return played && { id: own.id, played }
    },
    /** Those of a member's 4-piece sets that change whole Skills of the play now */
    skillSets(ck: CharacterKey, sets: KqmSets): KqmSets {
      const answers = playedNow()?.gearAnswers?.[ck]
      return Object.fromEntries(
        Object.entries(sets).filter(
          ([set, n]) =>
            n === 4 &&
            answers?.[`${set}#4`] !== undefined &&
            playChange(`${set}#4`) === 'skills'
        )
      )
    },
    noteBehind(ck: CharacterKey, sets: KqmSets, score: Score, best: Score) {
      const share = 1 - score.total / best.total
      aroundNow()?.behind.set(`${ck} ${JSON.stringify(sets)}`, share)
    },
    isFar: (ck: CharacterKey, sets: KqmSets) =>
      (aroundNow()?.behind.get(`${ck} ${JSON.stringify(sets)}`) ?? 0) > FAR,
    /** Whether this gear changes the play now, but only a little */
    changesLittle: (ck: CharacterKey, gear: Gear) =>
      !!littleOf(ck, gear).length,
    /** What the little this gear changes made of its damage when it was played (undefined: never) */
    factor: (ck: CharacterKey, gear: Gear) =>
      aroundNow()?.factors.get(JSON.stringify(littleOf(ck, gear))),
    learn: (ck: CharacterKey, gear: Gear, factor: number) =>
      aroundNow()?.factors.set(JSON.stringify(littleOf(ck, gear)), factor),
    /** Whether a build judged roughly may be the best on its own play */
    isNear: (total: number, factor: number | undefined, best: number) =>
      factor === undefined
        ? total >= best * (1 - NEAR_FIRST)
        : total * factor >= best * (1 - NEAR),
  }
}
