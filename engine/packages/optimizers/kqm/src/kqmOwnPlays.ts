import { otherAnswers, playChange } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import { kqmSetsId } from './kqmArtifacts'
import type { Score } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

type Builds = Partial<Record<CharacterKey, KqmBuild>>
type Gear = Partial<Pick<KqmBuild, 'weapon' | 'sets'>>

/** The members whose weapon or sets are judged roughly: without the little they change */
export type Roughly = Partial<
  Record<CharacterKey, { weapon?: true; sets?: true }>
>

/** Own plays kept, the last used */
const OWN_PLAYS_KEPT = 24

/**
 * How near the best (by total) a build judged roughly has to come to be judged by its own play:
 * the first time (over the published teams, heals, a Bond of Life and attack speed changed the
 * team's damage by 8% at most), then by what its play made of it before (on the rotation as it
 * played earlier in the run, or as it plays now)
 */
const NEAR_FIRST = 0.06
const NEAR_BEFORE = 0.02
const NEAR = 0.01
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

/** The gear of a build that it is about */
const gearId = (d: Difference, build: KqmBuild | undefined) =>
  build &&
  (ofSets(d)
    ? kqmSetsId(build.sets)
    : `${build.weapon.key}@${build.weapon.refinement}`)

/** What is known of the gear around a play: kept with it */
interface AroundPlay {
  /** By member and gear */
  differences: Map<string, Difference[]>
  plays: Map<
    string,
    {
      candidates: PlayCandidates
      played: Promise<KqmPlayed | undefined>
    }
  >
  /** How far a set that changes whole Skills came behind its member's best */
  behind: Map<string, number>
  /** What its own play made of a rough total, by member and the gear's differences */
  factors: Map<CharacterKey, Map<string, { factor: number; before?: true }>>
  /** What the searches under way tell of both, the most of each (`takeIn`) */
  told: {
    behind: Map<string, number>
    factors: Map<CharacterKey, Map<string, number>>
  }
  /** The weapon and sets each member wears in it */
  worn: Map<CharacterKey, string>
  /** The rotation was played without any gear */
  bare: boolean
}

/**
 * Gear that changes the rotation itself (a Sacrificial weapon's resets, Thundering Fury's
 * cooldowns, attack speed, heals and a Bond of Life) judged by the rotation as it plays with it:
 * the play now, which knows every buff of other gear, has none of that.
 */
export function createOwnPlays({
  bare,
  builds,
  candidatesOf,
  lastRead,
  lastReplayed,
  play,
  playedNow,
}: {
  /**
   * Whether the play now is the rotation without any gear: a rough one to find the first builds
   * on, so the little that single items change of it is left out
   */
  bare: { readonly value: boolean }
  /** The builds the members have now */
  builds: Builds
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
  let latest: AroundPlay | undefined
  const wornNow = () =>
    new Map(
      (Object.keys(lastReplayed.value) as CharacterKey[]).map((ck) => {
        const { weapon, sets } = lastReplayed.value[ck]!
        return [ck, JSON.stringify([weapon.key, weapon.refinement, sets])]
      })
    )
  /** What earlier plays told of a member's gear, while it wears what it wore then: it is relative */
  const factorsBefore = (worn: AroundPlay['worn']): AroundPlay['factors'] =>
    new Map(
      [...(latest?.factors ?? [])]
        .filter(([ck]) => latest!.worn.get(ck) === worn.get(ck))
        .map(([ck, known]) => [
          ck,
          new Map(
            [...known].map(([gear, { factor }]) => [
              gear,
              { factor, before: true },
            ])
          ),
        ])
    )
  const aroundNow = () => {
    const now = playedNow()
    if (!now) return undefined
    let own = around.get(now)
    if (!own) {
      const worn = wornNow()
      own = {
        differences: new Map(),
        plays: new Map(),
        behind: new Map(latest?.behind),
        factors: factorsBefore(worn),
        told: { behind: new Map(), factors: new Map() },
        worn,
        bare: bare.value,
      }
      around.set(now, own)
    }
    // (the play without gear says little of the ones with it)
    if (!own.bare) latest = own
    return own
  }
  /** What is known around a play holds for another with the same answers and the same outcome */
  const sameAs = (before: KqmPlayed, now: KqmPlayed) => {
    const known = around.get(before)
    if (
      known &&
      !known.bare &&
      before.gearAnswers &&
      JSON.stringify(before.gearAnswers) === JSON.stringify(now.gearAnswers)
    )
      around.set(now, { ...known, worn: wornNow() })
  }

  /** What the play now asked of a member's gear that it answers otherwise */
  const differencesOf = (
    ck: CharacterKey,
    { weapon, sets }: Gear
  ): readonly Difference[] => {
    const answers = playedNow()?.gearAnswers?.[ck]
    if (!answers) return []
    const { differences, bare } = aroundNow()!
    const key = JSON.stringify([ck, weapon?.key, weapon?.refinement, sets])
    let known = differences.get(key)
    if (!known) {
      const worn = {
        sets: { ...sets },
        weapon: weapon?.key,
        refinement: weapon?.refinement,
      }
      known = otherAnswers({ [ck]: answers }, { [ck]: worn }).filter(
        (d) =>
          (ofSets(d) ? sets : weapon) &&
          (bare ? playChange(d[1]) === 'skills' : playChange(d[1]))
      )
      differences.set(key, known)
    }
    return known
  }
  /**
   * The weapon or sets a play is made with for gear that differs so: the member's first that do,
   * whichever build asks (it can read the stats of its gear, and ask more than the play now did).
   * What little the build's own change is not asked for when it is judged roughly: rather gear
   * that changes nothing else.
   */
  const standIn = (
    ck: CharacterKey,
    other: readonly Difference[],
    sets: boolean
  ): Gear | undefined => {
    const asked = JSON.stringify(
      other.filter((d) => d[0] === ck && ofSets(d) === sets)
    )
    const own = candidatesOf(ck)
    const options: Gear[] = sets
      ? // (two 2-piece sets answer as none does)
        [...own.sets.map((key) => ({ sets: { [key]: 4 } })), { sets: {} }]
      : own.weapons.map((key) => ({
          weapon: { key, refinement: own.refinements[key] ?? 1 },
        }))
    const first = (counts: (d: Difference) => boolean) =>
      options.find(
        (gear) =>
          JSON.stringify(differencesOf(ck, gear).filter(counts)) === asked
      )
    return first(() => true) ?? first((d) => playChange(d[1]) === 'skills')
  }
  const littleOf = (ck: CharacterKey, gear: Gear) =>
    differencesOf(ck, gear).filter(
      ([, question]) => playChange(question) === 'some'
    )
  const factorOf = (ck: CharacterKey, gear: Gear) =>
    aroundNow()
      ?.factors.get(ck)
      ?.get(JSON.stringify(littleOf(ck, gear)))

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
    sameAs,
    /**
     * The own play of these builds, the little that `roughly`'s gear changes left out; undefined:
     * they are judged by the play now. It has the buffs of what they wear and of all that
     * `searched` may; for builds that need more it is played again with every candidate. Gear that
     * changes the play alike shares one; where the play goes by the stats too (Max HP), only gear
     * that is tried does: what a member has now is played as it is, and so are all with `itself`.
     */
    async of(
      state: Builds,
      {
        itself,
        roughly,
        searched,
      }: { itself?: true; roughly?: Roughly; searched?: CharacterKey } = {}
    ): Promise<KqmPlayed | undefined> {
      const isRough = (d: Difference) =>
        !!roughly?.[d[0]]?.[ofSets(d) ? 'sets' : 'weapon']
      const other = (Object.keys(state) as CharacterKey[])
        .flatMap((ck) => differencesOf(ck, state[ck]!))
        .filter((d) => !isRough(d) || playChange(d[1]) === 'skills')
      if (!other.length) return undefined
      const { plays } = aroundNow()!
      const { readsStats } = playedNow()!
      const isPlayed = (d: Difference) =>
        !!readsStats &&
        (itself || gearId(d, state[d[0]]) === gearId(d, builds[d[0]]))
      const change = JSON.stringify(
        other.map((d) => [d, isPlayed(d) && gearId(d, state[d[0]])])
      )
      const needs = neededBy(state, searched)
      let kept = plays.get(change)
      if (kept) plays.delete(change)
      if (!kept || !hasCandidates(kept.candidates, needs)) {
        const worn = { ...lastReplayed.value }
        const read = { ...lastRead.value }
        for (const d of other) {
          const [member] = d
          const build = state[member]!
          const own = ofSets(d)
            ? { sets: build.sets }
            : { weapon: build.weapon }
          const change = isPlayed(d)
            ? own
            : (standIn(member, other, ofSets(d)) ?? own)
          worn[member] = { ...(worn[member] ?? build), ...change }
          read[member] = { ...(read[member] ?? build), ...change }
        }
        // (needed for more: the search goes on with this gear, so for all that anyone may have)
        const candidates = kept
          ? Object.fromEntries(
              Object.entries(needs).map(([ck, worn]) => [
                ck,
                joined(candidatesOf(ck as CharacterKey), worn),
              ])
            )
          : needs
        kept = {
          candidates,
          played: Promise.resolve(play(read, worn, candidates)),
        }
      }
      plays.set(change, kept)
      if (plays.size > OWN_PLAYS_KEPT) plays.delete(plays.keys().next().value!)
      return kept.played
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
      const own = aroundNow()
      if (!own) return
      const id = `${ck} ${JSON.stringify(sets)}`
      const share = 1 - score.total / best.total
      const { behind } = own.told
      behind.set(id, Math.min(share, behind.get(id) ?? share))
    },
    isFar: (ck: CharacterKey, sets: KqmSets) =>
      (aroundNow()?.behind.get(`${ck} ${JSON.stringify(sets)}`) ?? 0) > FAR,
    /** Whether this gear changes the play now, but only a little */
    changesLittle: (ck: CharacterKey, gear: Gear) =>
      !!littleOf(ck, gear).length,
    /** What the little this gear changes made of its damage when it was played (undefined: never) */
    factor: (ck: CharacterKey, gear: Gear) => factorOf(ck, gear)?.factor,
    learn(ck: CharacterKey, gear: Gear, factor: number) {
      const own = aroundNow()
      if (!own) return
      const id = JSON.stringify(littleOf(ck, gear))
      const told = own.told.factors.get(ck) ?? new Map<string, number>()
      told.set(id, Math.max(factor, told.get(id) ?? factor))
      own.told.factors.set(ck, told)
    },
    /**
     * What the searches told so far counts from now on: once those that ran side by side are all
     * over. None goes by what another of them found, which hangs on the one that is over first.
     */
    takeIn() {
      const own = aroundNow()
      if (!own) return
      const { behind, factors } = own.told
      for (const [id, share] of behind) own.behind.set(id, share)
      behind.clear()
      for (const [ck, told] of factors) {
        const known = own.factors.get(ck) ?? new Map()
        for (const [id, factor] of told) known.set(id, { factor })
        own.factors.set(ck, known)
      }
      factors.clear()
    },
    /** Whether a build judged roughly may be the best on its own play */
    isNear(
      ck: CharacterKey,
      gear: Gear,
      total: number,
      best: number,
      /** What the best one's own play made of it */
      gained = 1
    ) {
      const known = factorOf(ck, gear)
      if (!known) return total * Math.max(1, gained) >= best * (1 - NEAR_FIRST)
      const near = known.before ? NEAR_BEFORE : NEAR
      return total * known.factor >= best * (1 - near)
    },
  }
}
