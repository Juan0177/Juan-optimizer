import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { compareScores } from '@genshin-optimizer/gi/solver'
import { pref } from './kqmArtifacts'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import {
  createProblemScreener,
  createSetScreener,
  screenedSets,
} from './kqmScreen'
import {
  contendersOf,
  QUICK_FOUR,
  QUICK_TWO_CLASSES,
  QUICK_WEAPONS,
  teamSet,
  teamWeapon,
  twoPieceClasses,
} from './kqmSearchSizes'
import type { KqmWeapon } from './kqmTypes'

/**
 * What the members may use: after the first round their contenders alone (`narrowToContenders`),
 * then, in a full run, all their settings allow again (`widen`)
 */
export function createKqmRunContenders(
  { kqm, optimized }: KqmRunSettings,
  { builds, spaces, wholeSpaces }: KqmRunProblems,
  {
    effort,
    narrowed,
    ownPlays,
    problemFor,
    problemsBySets,
    screenedOut,
    settled,
    weaponScreens,
  }: KqmRunSearches
) {
  const narrowToContenders = async () => {
    narrowed.value = true
    const weaponId = (w: KqmWeapon) => `${w.key}@${w.refinement}`
    const narrow = async (ck: CharacterKey) => {
      const space = spaces.get(ck)
      const build = builds[ck]
      if (!space || !build) return
      const problem = await problemFor(ck, build.weapon, builds)
      if (!problem) return
      const value = createProblemScreener(problem, build, space.mains)
      // (a weapon or set that gives the team Energy stays: what it frees teammates is found when
      // they are searched again)
      const screen = weaponScreens.get(ck) ?? []
      const keptWeapons = new Set(
        screen.length
          ? [
              ...contendersOf(
                screen.map((s) => ({
                  item: weaponId(s.weapon),
                  score: s.score,
                })),
                QUICK_WEAPONS
              ),
              weaponId(build.weapon),
              ...space.weapons
                .filter(
                  (w) =>
                    isFavonius(w.key) ||
                    isCalcEnergyWeapon(w.key) ||
                    isSacrificialWeapon(w.key) ||
                    teamWeapon(w.key)
                )
                .map(weaponId),
            ]
          : space.weapons.map(weaponId)
      )
      const problemOf = await problemsBySets(
        ck,
        build.weapon,
        builds,
        space.four.map((k) => ({ [k]: 4 }))
      )
      const changesSkills = space.four.filter(
        (k) => Object.keys(ownPlays.skillSets(ck, { [k]: 4 })).length
      )
      const four = screenedSets(
        space.four.map((k) => ({ [k]: 4 })),
        (sets) => problemOf(sets) ?? problem,
        build,
        space.mains
      )
        .map(({ sets, score: { total, deficit } }) => {
          const [item] = Object.keys(sets) as ArtifactSetKey[]
          const factor = ownPlays.factor(ck, { sets }) ?? 1
          return { item, score: { total: total * factor, deficit } }
        })
        .sort(
          (a, b) =>
            compareScores(a.score, b.score) || pref(a.item) - pref(b.item)
        )
      // (2-piece bonuses alike count once, as in `setCombos`: two sets of each kept, for its 2+2)
      const alike = twoPieceClasses(
        space.two,
        (k) => value({ [k]: 2 }),
        value({}),
        pref
      )
      const bonusWorth = createSetScreener(
        problem,
        build,
        space.mains
      )(alike.map(({ sets: [k] }) => ({ [k]: 2 })))
      const classes = alike
        .map((own, i) => ({ ...own, score: bonusWorth[i] }))
        .sort((a, b) => compareScores(a.score, b.score))
      // (the team's sets too: one may be handed over to this member later)
      const held = optimized.flatMap(
        ({ characterKey: k }) =>
          Object.keys(builds[k]?.sets ?? {}) as ArtifactSetKey[]
      )
      const shared = [...space.four, ...space.two].filter(teamSet)
      const keptFour = new Set<ArtifactSetKey>([
        ...contendersOf(four, QUICK_FOUR),
        ...held,
        ...shared,
        ...space.four.filter((k) => k === 'TheExile'),
        ...changesSkills,
      ])
      const keptTwo = new Set([
        ...classes
          .slice(0, QUICK_TWO_CLASSES)
          .flatMap((c) => c.sets.slice(0, 2)),
        ...held,
        ...shared,
      ])
      if (kqm.fullSearch) wholeSpaces.set(ck, space)
      spaces.set(ck, {
        ...space,
        weapons: space.weapons.filter((w) => keptWeapons.has(weaponId(w))),
        four: space.four.filter((k) => keptFour.has(k)),
        two: space.two.filter((k) => keptTwo.has(k)),
      })
      screenedOut[ck] = {
        weapons: space.weapons.filter((w) => !keptWeapons.has(weaponId(w))),
        sets: [...new Set([...space.four, ...space.two])].filter(
          (k) => !keptFour.has(k) && !keptTwo.has(k)
        ),
      }
    }
    await Promise.all(optimized.map((m) => narrow(m.characterKey)))
  }

  /**
   * A full run that has settled as a quick one: from now on with every weapon and set its settings
   * allow and proven rolls, every member open again. False when it searched like that already.
   */
  const widen = () => {
    if (!kqm.fullSearch || !effort.quick) return false
    effort.quick = false
    for (const [ck, space] of wholeSpaces) spaces.set(ck, space)
    wholeSpaces.clear()
    narrowed.value = false
    for (const ck of Object.keys(settled) as CharacterKey[]) delete settled[ck]
    return true
  }

  return { narrowToContenders, widen }
}
