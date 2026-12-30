/**
 * A made-up team for the tests of its formulas: a played rotation with a shared reaction, set
 * effects worn and as candidates, a theorycraft member, and requirements some builds miss.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  RefinementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  LoadoutDatum,
  StatFilters,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { expect } from 'vitest'
import { teamOptRotationForRun } from '../runRotation'

export const members: CharacterKey[] = ['Flins', 'Ineffa', 'Aino', 'Sucrose']
const weapons = {
  Flins: 'PrimordialJadeWingedSpear',
  Ineffa: 'FavoniusLance',
  Aino: 'SacrificialGreatsword',
  Sucrose: 'SacrificialFragments',
} as const
export const sets: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'TenacityOfTheMillelith',
  'GildedDreams',
]

/** A repeatable generator of numbers from 0 to 1 */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

/** `spares`: weapons nobody holds, for the members to choose from (`ticked` false: left out) */
export function formulaTeam(
  spares: readonly {
    key: WeaponKey
    refinement: RefinementKey
    ticked?: false
  }[] = []
) {
  const next = numbers(3)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapons[key as keyof typeof weapons],
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const excludedWeapons: string[] = []
  for (const { key, refinement, ticked } of spares) {
    const id = database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement,
      location: '',
      lock: false,
    })
    if (ticked === false) excludedWeapons.push(id)
  }
  for (const setKey of sets)
    for (const slotKey of allArtifactSlotKeys)
      for (let i = 0; i < 3; i++) {
        const mainStatKey: MainStatKey = pick(artSlotMainKeys[slotKey])
        database.arts.new({
          setKey,
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey,
          location: '',
          lock: false,
          substats: [...allSubstatKeys]
            .filter((key) => key !== mainStatKey)
            .sort(() => next() - 0.5)
            .slice(0, 4)
            .map((key) => ({ key, value: key.endsWith('_') ? 7.8 : 39 })),
        })
      }
  const teamCharIds = members.map((key) => database.teamChars.new(key))
  const buildTcId = database.buildTcs.new({
    characterKey: 'Aino',
    weapon: {
      key: 'SacrificialGreatsword',
      level: 90,
      ascension: 6,
      refinement: 1,
    },
    artifact: {
      slots: {},
      substats: { type: 'max', stats: { eleMas: 200 }, rarity: 5 },
      sets: { Instructor: 4 },
    },
  } as never)
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId, i) =>
      members[i] === 'Aino'
        ? { teamCharId, buildType: 'tc', buildTcId }
        : { teamCharId }
    ) as LoadoutDatum[],
  })
  const teamOpt = {
    ...initTeamOpt(),
    optimizeWeapons: !!spares.length,
    excludedWeapons,
    attacks: {},
  }
  const played = teamOptRotationForRun(database, {
    teamId,
    gender: 'F',
    teamOpt,
    rotation: {
      names: members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Ineffa E Q -> Aino E Q -> Sucrose E -> Flins E N3 N3 Q N3 -> Ineffa',
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  })!
  const filter = (value: number): StatFilters => ({
    [JSON.stringify(['basic', 'enerRech_'])]: [{ value, disabled: false }],
  })
  const settings = {
    attacks: played.base.attacks,
    mainStatAssumptionLevel: 0,
    statFilters: { Flins: filter(110), Ineffa: filter(140), Aino: filter(300) },
  }
  const variable = teamOptMembers(database, teamId)
    .filter((m) => !m.isTc)
    .map((m) => m.characterKey)
  const bySlot = allArtifactSlotKeys.map((slotKey) =>
    database.arts.values.filter((art) => art.slotKey === slotKey)
  )
  /** Mostly four of a set, sometimes with a piece missing */
  const build = (): ICachedArtifact[] => {
    const setKey = pick(sets)
    return bySlot.flatMap((arts, i) =>
      next() < 0.05
        ? []
        : [pick(i < 4 ? arts.filter((art) => art.setKey === setKey) : arts)]
    )
  }
  const builds = () =>
    Object.fromEntries(variable.map((key) => [key, build()])) as Partial<
      Record<CharacterKey, ICachedArtifact[]>
    >
  return { database, teamId, played, settings, variable, build, builds, pick }
}

export const near = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))
