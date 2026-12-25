import { otherAnswers, playChange } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import { hasAmounts } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import { buildId, kqmArtData, kqmSetsId, kqmValues } from './kqmArtifacts'
import { weaponStats } from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import type { KqmBuild } from './kqmTypes'

type Builds = Partial<Record<CharacterKey, KqmBuild>>
type Gear = Partial<Pick<KqmBuild, 'weapon' | 'sets'>>

/**
 * Judged by a play of its own, where the rotation goes by the stats too (Max HP): with the very
 * weapon or sets that answer something otherwise; or with all of its gear, its artifacts' stats
 * too (`playsOtherwise`; the first build of that gear that asks)
 */
export type Itself = 'gear' | 'build'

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
/** How often an own play is played again for what it asks that the one before did not */
const ASKED_AGAIN = 2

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
/** Whether it takes off what the play now goes by: all gear without it shares a play, never rough */
const undoes = ([, , answer]: Difference) => answer === false
const isRough = (d: Difference) => playChange(d[1]) === 'some' && !undoes(d)
/** What a build is judged by that is judged so */
const countsIn = (roughly: Roughly | undefined) => (d: Difference) =>
  !roughly?.[d[0]]?.[ofSets(d) ? 'sets' : 'weapon'] || !isRough(d)

/** The gear of a build that it is about */
const gearId = (d: Difference, build: KqmBuild | undefined) =>
  build &&
  (ofSets(d)
    ? kqmSetsId(build.sets)
    : `${build.weapon.key}@${build.weapon.refinement}`)

/** A play that builds are held against */
interface Asked {
  /** What a member's gear answers otherwise than it was answered */
  of: (ck: CharacterKey, gear: Gear) => readonly Difference[]
  /** …the builds' gear, as far as it counts for them */
  other: readonly Difference[]
}

/** What an own play made of a rough total */
interface Factor {
  factor: number
  /** Learned on the rotation as it played before */
  before?: true
  /** The questions it is about, if the teammates wore what they do in the play it is relative to */
  about?: readonly string[]
}

/** What is known of the gear around a play: kept with it */
interface AroundPlay {
  /** By member and gear */
  differences: Map<string, readonly Difference[]>
  plays: Map<
    string,
    {
      candidates: PlayCandidates
      played: Promise<KqmPlayed | undefined>
    }
  >
  /** How far a set that changes whole Skills came behind its member's best */
  behind: Map<string, number>
  /** What its own play made of a rough total, by member and what is worn otherwise (`littleId`) */
  factors: Map<CharacterKey, Map<string, Factor>>
  /** What the searches under way tell of both, the most of each (`takeIn`) */
  told: {
    behind: Map<string, number>
    factors: Map<CharacterKey, Map<string, Factor>>
  }
  /** The weapon and sets each member wears in it */
  worn: Map<CharacterKey, string>
  answers: KqmPlayed['gearAnswers']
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
  const weapons = new Map<WeaponKey, ReadonlySet<string>>()
  const statsOf = (key: WeaponKey) => {
    let stats = weapons.get(key)
    if (!stats) weapons.set(key, (stats = weaponStats(key)))
    return stats
  }
  const around = new WeakMap<KqmPlayed, AroundPlay>()
  let latest: AroundPlay | undefined
  const wornNow = () =>
    new Map(
      (Object.keys(lastReplayed.value) as CharacterKey[]).map((ck) => {
        const { weapon, sets } = lastReplayed.value[ck]!
        return [ck, JSON.stringify([weapon.key, weapon.refinement, sets])]
      })
    )
  /**
   * What earlier plays told of a member's gear, while it wears what it wore then and the others
   * answer the same about such gear: it is relative
   */
  const factorsBefore = ({
    answers,
    worn,
  }: Pick<AroundPlay, 'answers' | 'worn'>): AroundPlay['factors'] => {
    const before = latest
    if (!before) return new Map()
    const answered = (
      of: AroundPlay['answers'],
      ck: string,
      question: string
    ) => of?.[ck as CharacterKey]?.[question] ?? false
    return new Map(
      [...before.factors]
        .filter(([ck]) => before.worn.get(ck) === worn.get(ck))
        .map(([ck, known]) => [
          ck,
          new Map(
            [...known].flatMap(([id, { factor, about }]) =>
              about?.every((question) =>
                Object.keys({ ...answers, ...before.answers }).every(
                  (k) =>
                    k === ck ||
                    answered(answers, k, question) ===
                      answered(before.answers, k, question)
                )
              )
                ? [[id, { factor, about, before: true as const }]]
                : []
            )
          ),
        ])
    )
  }
  const aroundNow = () => {
    const now = playedNow()
    if (!now) return undefined
    let own = around.get(now)
    // (gear that answers nothing otherwise than none does plays as the rough one did: the same play)
    if (own?.bare !== bare.value) {
      const worn = wornNow()
      const answers = now.gearAnswers
      own = {
        differences: new Map(),
        plays: new Map(),
        behind: new Map(latest?.behind),
        factors: factorsBefore({ answers, worn }),
        told: { behind: new Map(), factors: new Map() },
        worn,
        answers,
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

  /** What a play (the one now) asked of a member's gear that it answers otherwise */
  const answeredOtherwise = (
    ck: CharacterKey,
    { weapon, sets }: Gear,
    played = playedNow()
  ) => {
    const answers = played?.gearAnswers?.[ck]
    if (!answers) return []
    const worn = {
      sets: { ...sets },
      weapon: weapon?.key,
      refinement: weapon?.refinement,
    }
    return otherAnswers({ [ck]: answers }, { [ck]: worn }).filter((d) =>
      ofSets(d) ? sets : weapon
    )
  }
  /** Whether it has an extra hit that the play now has not: it can set off a teammate's attacks */
  const addsHit = (ck: CharacterKey, gear: Gear) =>
    answeredOtherwise(ck, gear).some(
      ([, question, answer]) => question.endsWith('!') && answer === true
    )
  /**
   * What a member's gear gives otherwise to the stats that the play now went by: its sets, main
   * stats and weapon, not what its free rolls add
   */
  const givenOtherwise = (ck: CharacterKey, build: KqmBuild) => {
    const read =
      playedNow()?.statsRead?.filter(({ stat }) => stat.member === ck) ?? []
    const worn = lastReplayed.value[ck]
    if (!read.length || !worn) return []
    const [now, then] = [worn, build].map((own) => {
      const values: Partial<Record<string, number>> = kqmValues({
        ...own,
        rolls: {},
      })
      return read.map(({ stat: { path } }) => values[path[1]] ?? 0)
    })
    const gives = (key: WeaponKey) =>
      read.some(
        ({ stat: { path } }) => path[0] === 'art' && statsOf(key).has(path[1])
      )
    const other = worn.weapon.key !== build.weapon.key
    return [
      ...(then.join() === now.join() ? [] : [then]),
      ...(other && gives(worn.weapon.key) ? [[worn.weapon.key, 0]] : []),
      ...(other && gives(build.weapon.key) ? [[build.weapon.key, 1]] : []),
    ]
  }
  const changing =
    (own: Pick<AroundPlay, 'bare'>) =>
    ([, question]: Difference) =>
      own.bare ? playChange(question) === 'skills' : !!playChange(question)
  /** What of it changes the play now */
  const differencesOf = (
    ck: CharacterKey,
    gear: Gear
  ): readonly Difference[] => {
    const own = aroundNow()
    if (!own) return []
    const { weapon, sets } = gear
    const key = JSON.stringify([ck, weapon?.key, weapon?.refinement, sets])
    let known = own.differences.get(key)
    if (!known) {
      known = answeredOtherwise(ck, gear).filter(changing(own))
      own.differences.set(key, known)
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
    asked: readonly Asked[],
    sets: boolean
  ): Gear | undefined => {
    const own = candidatesOf(ck)
    const options: Gear[] = sets
      ? // (two 2-piece sets answer as none does)
        [...own.sets.map((key) => ({ sets: { [key]: 4 } })), { sets: {} }]
      : own.weapons.map((key) => ({
          weapon: { key, refinement: own.refinements[key] ?? 1 },
        }))
    const first = (counts: (d: Difference) => boolean) => {
      const alike = options.filter((gear) =>
        asked.every(
          ({ of, other }) =>
            JSON.stringify(of(ck, gear).filter(counts)) ===
            JSON.stringify(
              other.filter((d) => d[0] === ck && ofSets(d) === sets)
            )
        )
      )
      return alike.find((gear) => !addsHit(ck, gear)) ?? alike[0]
    }
    return first(() => true) ?? first((d) => !isRough(d))
  }
  const littleOf = (ck: CharacterKey, gear: Gear) =>
    differencesOf(ck, gear).filter(isRough)
  /** Those of a member's 4-piece sets that change whole Skills of the play now */
  const skillSets = (ck: CharacterKey, sets: KqmSets): KqmSets => {
    const answers = playedNow()?.gearAnswers?.[ck]
    return Object.fromEntries(
      Object.entries(sets).filter(
        ([set, n]) =>
          n === 4 &&
          answers?.[`${set}#4`] !== undefined &&
          playChange(`${set}#4`) === 'skills'
      )
    )
  }
  /** What the members but `ck` wear in `state` otherwise than in the play now */
  const besides = (ck: CharacterKey, state: Builds) =>
    (Object.keys(state) as CharacterKey[]).flatMap((k) =>
      k === ck ? [] : differencesOf(k, state[k]!)
    )
  /** The little that `gear` changes, beside the others of `state` */
  const littleId = (ck: CharacterKey, gear: Gear, state: Builds) =>
    JSON.stringify([littleOf(ck, gear), besides(ck, state)])
  const factorOf = (ck: CharacterKey, gear: Gear, state: Builds) =>
    aroundNow()
      ?.factors.get(ck)
      ?.get(littleId(ck, gear, state))

  /**
   * Whether only a play of this build tells what it does, though its gear answers nothing otherwise
   * that is known to change one: the play now went by the stats of the build worn, or an extra hit
   * of the one or the other can set off a teammate's attacks
   */
  const playsOtherwise = (ck: CharacterKey, build: KqmBuild) => {
    const worn = lastReplayed.value[ck]
    if (!worn) return false
    const sameWeapon =
      worn.weapon.key === build.weapon.key &&
      worn.weapon.refinement === build.weapon.refinement
    const { readsStats, statsRead } = playedNow() ?? {}
    const sameStats =
      !readsStats ||
      buildId(worn) === buildId(build) ||
      (sameWeapon &&
        !!statsRead &&
        hasAmounts(
          { [ck]: kqmArtData(build) },
          statsRead.filter(({ stat }) => stat.member === ck)
        ))
    return (
      !sameStats ||
      answeredOtherwise(ck, build).some(([, question]) =>
        question.endsWith('!')
      )
    )
  }

  /**
   * What tells options apart that play otherwise by more than their rolls: the stats their gear
   * gives (Max HP, healing) and its extra hits. One's own play tells about all that are alike.
   * Undefined: only their rolls do, if anything.
   */
  const kindOfPlay = (ck: CharacterKey, build: KqmBuild) => {
    const kind = [
      ...givenOtherwise(ck, build),
      ...answeredOtherwise(ck, build).filter(([, question]) =>
        question.endsWith('!')
      ),
    ]
    return kind.length ? JSON.stringify(kind) : undefined
  }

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

  /** The own play of builds that answer so, and of all of `swapped`'s gear */
  const playAs = (
    state: Builds,
    asked: readonly Asked[],
    swapped: readonly CharacterKey[],
    {
      around: { plays },
      itself,
      needs,
      toStay,
    }: {
      around: AroundPlay
      itself?: Itself
      needs: PlayCandidates
      toStay?: true
    }
  ) => {
    const other = asked.flatMap((a) => a.other)
    const isPlayed = (d: Difference) =>
      !!playedNow()!.readsStats &&
      (itself || gearId(d, state[d[0]]) === gearId(d, builds[d[0]]))
    const change = JSON.stringify([
      ...other.map((d) => [d, isPlayed(d) && gearId(d, state[d[0]])]),
      ...swapped.map((ck) => [ck, state[ck]!.weapon, state[ck]!.sets]),
    ])
    let kept = plays.get(change)
    if (kept) plays.delete(change)
    if (!kept || !hasCandidates(kept.candidates, needs)) {
      const wearing = { ...lastReplayed.value }
      const read = { ...lastRead.value }
      const put = (ck: CharacterKey, gear: Partial<KqmBuild>) => {
        wearing[ck] = { ...(wearing[ck] ?? state[ck]!), ...gear }
        read[ck] = { ...(read[ck] ?? state[ck]!), ...gear }
      }
      for (const d of other) {
        const [member] = d
        const build = state[member]!
        const own = ofSets(d) ? { sets: build.sets } : { weapon: build.weapon }
        put(
          member,
          isPlayed(d) ? own : (standIn(member, asked, ofSets(d)) ?? own)
        )
      }
      for (const ck of swapped) {
        const { weapon, sets, mains, rolls, standard } = state[ck]!
        put(ck, { weapon, sets, mains, rolls, standard })
      }
      // (needed for more: the search goes on with this gear, so for all that anyone may have)
      const candidates =
        kept || toStay
          ? Object.fromEntries(
              Object.entries(needs).map(([ck, worn]) => [
                ck,
                joined(candidatesOf(ck as CharacterKey), worn),
              ])
            )
          : needs
      kept = {
        candidates,
        played: Promise.resolve(play(read, wearing, candidates)),
      }
    }
    plays.set(change, kept)
    if (plays.size > OWN_PLAYS_KEPT) plays.delete(plays.keys().next().value!)
    return kept.played
  }

  return {
    kindOfPlay,
    playsOtherwise,
    sameAs,
    /**
     * The own play of these builds, the little that `roughly`'s gear changes left out; undefined:
     * they are judged by the play now. It has the buffs of what they wear and of all that
     * `searched` may; for builds that need more it is played again with every candidate. Gear that
     * changes the play alike shares one; where the play goes by the stats too (Max HP), only gear
     * that is tried does: what a member has now is played as it is, and so are all with `itself`.
     * `toStay`: played for all that anyone may have, as the replay of these builds would be.
     */
    async of(
      state: Builds,
      {
        itself,
        roughly,
        searched,
        toStay,
      }: {
        itself?: Itself
        roughly?: Roughly
        searched?: CharacterKey
        toStay?: true
      } = {}
    ): Promise<KqmPlayed | undefined> {
      const counts = countsIn(roughly)
      const members = Object.keys(state) as CharacterKey[]
      const against = (of: Asked['of']): Asked => ({
        of,
        other: members.flatMap((ck) => of(ck, state[ck]!)).filter(counts),
      })
      const asked = [against(differencesOf)]
      const swapped =
        itself === 'build'
          ? members.filter((ck) => playsOtherwise(ck, state[ck]!))
          : []
      if (!asked[0].other.length && !swapped.length) return undefined
      const around = aroundNow()!
      const needs = neededBy(state, searched)
      for (;;) {
        const played = await playAs(state, asked, swapped, {
          around,
          itself,
          needs,
          toStay,
        })
        // (without Thundering Fury a Skill is not ready in time: a Sacrificial weapon matters
        // only then, and the play is made with whatever weapon is worn)
        const more = against((ck, gear) =>
          answeredOtherwise(ck, gear, played).filter(changing(around))
        )
        if (!played || !more.other.length || asked.length > ASKED_AGAIN)
          return played
        asked.push(more)
      }
    },
    skillSets,
    /** Whether the rotation plays alike with the one gear of a member's and the other */
    playAlike(ck: CharacterKey, a: Gear, b: Gear, roughly?: Roughly) {
      const [one, other] = [a, b].map((gear) =>
        JSON.stringify(differencesOf(ck, gear).filter(countsIn(roughly)))
      )
      return one === other
    },
    /** What tells the plays of a member's sets apart that are judged roughly */
    kindOf: (ck: CharacterKey, sets: KqmSets) =>
      JSON.stringify([
        skillSets(ck, sets),
        differencesOf(ck, { sets }).filter(undoes),
      ]),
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
    /**
     * What the little this gear changes made of its damage when it was played beside the others of
     * `state` (undefined: never)
     */
    factor: (ck: CharacterKey, gear: Gear, state: Builds) =>
      factorOf(ck, gear, state)?.factor,
    learn(ck: CharacterKey, gear: Gear, state: Builds, factor: number) {
      const own = aroundNow()
      if (!own) return
      const id = littleId(ck, gear, state)
      const told = own.told.factors.get(ck) ?? new Map<string, Factor>()
      told.set(id, {
        factor: Math.max(factor, told.get(id)?.factor ?? factor),
        ...(!besides(ck, state).length && {
          about: littleOf(ck, gear).map(([, question]) => question),
        }),
      })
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
        const known = own.factors.get(ck) ?? new Map<string, Factor>()
        for (const [id, factor] of told) known.set(id, factor)
        own.factors.set(ck, known)
      }
      factors.clear()
    },
    /** Whether a build judged roughly may be the best on its own play */
    isNear(
      ck: CharacterKey,
      gear: Gear,
      state: Builds,
      total: number,
      best: number,
      /** What the best one's own play made of it */
      gained = 1
    ) {
      const known = factorOf(ck, gear, state)
      if (!known) return total * Math.max(1, gained) >= best * (1 - NEAR_FIRST)
      const near = known.before ? NEAR_BEFORE : NEAR
      return total * known.factor >= best * (1 - near)
    },
  }
}
