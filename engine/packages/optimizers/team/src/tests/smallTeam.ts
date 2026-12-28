import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  OptConfig,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { teamOptRotationForRun } from '../runRotation'
import { createTeamSetup } from '../teamSetup'
import type { TeamState } from '../teamState'
import { bySlotOf } from '../teamState'
import { createTeamWeapons } from '../teamWeapons'
import type { Arms, FoundTeam, Team } from '../wholeTeam'
import { createWholeTeam } from '../wholeTeam'
import { localSolve } from './teamOptCertificate'

const held = {
  Flins: 'PrimordialJadeWingedSpear',
  Ineffa: 'FavoniusLance',
  Sucrose: 'SacrificialFragments',
} as const
export const members = ['Flins', 'Ineffa', 'Sucrose'] as const
const sets: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'GildedDreams',
]
const mains: Partial<Record<string, MainStatKey[]>> = {
  sands: ['atk_', 'eleMas', 'enerRech_'],
  goblet: ['electro_dmg_', 'atk_', 'eleMas'],
  circlet: ['critRate_', 'critDMG_', 'eleMas'],
}

/** A repeatable generator of numbers from 0 to 1 */
export function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

export const statFilter = (key: string, value: number): StatFilters => ({
  [JSON.stringify(['basic', key])]: [{ value, disabled: false }],
})

export interface SmallTeamOptions {
  /** Pieces nobody wears, in each slot */
  spare?: number
  /** Weapons nobody holds */
  weapons?: readonly WeaponKey[]
  settings?:
    | Partial<TeamOpt>
    | ((database: ArtCharDatabase) => Partial<TeamOpt>)
  configs?: Partial<Record<CharacterKey, Partial<OptConfig>>>
  text?: string
}

/** Three members who wear every piece of a small inventory, but for the spare ones */
export function smallTeam(
  seed: number,
  {
    configs = {},
    settings = {},
    spare = 0,
    text = 'Ineffa E Q -> Sucrose E -> Flins E N3 N3 Q N3 -> Ineffa',
    weapons = [],
  }: SmallTeamOptions = {}
) {
  const next = numbers(seed * 7919)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const weapon = (key: WeaponKey, wielder?: CharacterKey) =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: wielder ? charKeyToLocCharKey(wielder) : '',
      lock: false,
    })
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    weapon(held[key], key)
  }
  const spareWeapons = weapons.map((key) => weapon(key))
  for (const slotKey of allArtifactSlotKeys)
    for (let i = 0; i < members.length + spare; i++) {
      const mainStatKey = pick(mains[slotKey] ?? artSlotMainKeys[slotKey])
      database.arts.new({
        setKey: pick(sets),
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: members[i] ? charKeyToLocCharKey(members[i]) : '',
        lock: false,
        substats: [...allSubstatKeys]
          .filter((key) => key !== mainStatKey)
          .sort(() => next() - 0.5)
          .slice(0, 4)
          .map((key) => ({
            key,
            value: key.endsWith('_') ? 4 + 12 * next() : 20 + 30 * next(),
          })),
      })
    }
  const teamCharIds = members.map((key) => database.teamChars.new(key))
  for (const [i, key] of members.entries())
    database.optConfigs.set(
      database.teamChars.get(teamCharIds[i])!.optConfigId,
      { ...configs[key] }
    )
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    levelLow: 0,
    useOtherChars: true,
    optimizeWeapons: weapons.length > 0,
    ...(typeof settings === 'function' ? settings(database) : settings),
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
      text,
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  })!
  const request = {
    database,
    teamId,
    gender: 'F' as const,
    teamOpt: { ...teamOpt, attacks: played.base.attacks },
    solve: localSolve,
    skipRankings: true,
    rotationForWeapons: played.forWeapons,
    rotationKey: played.key,
  }
  const setup = createTeamSetup({ ...request, maxRounds: 4 })!
  const choices = createTeamWeapons(setup, setup.state, request)
  const whole = createWholeTeam(setup, setup.state, request.teamOpt, choices)!
  /** The team with these pieces and weapons on its members */
  const stateOf = ({ arms, team }: Pick<FoundTeam, 'arms' | 'team'>) => {
    const state: TeamState = {
      builds: { ...setup.state.builds },
      weaponIds: { ...setup.state.weaponIds },
    }
    const given = choices.handOut(arms.kinds)!
    for (const [m, { characterKey }] of whole.own.entries()) {
      state.builds[characterKey] = bySlotOf(
        (slot) => whole.pieces[team[m][slot]].id
      )
      state.weaponIds[characterKey] = given[m].id
    }
    return state
  }
  return {
    choices,
    database,
    request,
    setup,
    spareWeapons,
    stateOf,
    teamId,
    whole,
  }
}
export type SmallTeam = ReturnType<typeof smallTeam>

const orders = (list: readonly number[], most: number): number[][] =>
  most
    ? list.flatMap((i, at) =>
        orders(
          list.filter((_, j) => j !== at),
          most - 1
        ).map((rest) => [i, ...rest])
      )
    : [[]]
/** Every way to give each member optimized a full build */
export function* everyTeam({
  own,
}: Pick<SmallTeam['whole'], 'own'>): Generator<Team> {
  const bySlot = allArtifactSlotKeys.map((_, slot) =>
    orders([...new Set(own.flatMap(({ slots }) => slots[slot]))], own.length)
  )
  const pick = bySlot.map(() => 0)
  while (true) {
    yield own.map((_, m) => bySlot.map((ways, slot) => ways[pick[slot]][m]))
    let slot = 0
    while (slot < pick.length && ++pick[slot] === bySlot[slot].length)
      pick[slot++] = 0
    if (slot === pick.length) return
  }
}
/** Every way to give them the weapons there are */
export const everyArms = ({ choices, whole }: SmallTeam): Arms[] => {
  const all = choices.choices.reduce<number[][]>(
    (lists, kinds) =>
      lists.flatMap((list) => kinds.map((kind) => [...list, kind])),
    [[]]
  )
  return all.flatMap((kinds) =>
    choices.handOut(kinds) ? (whole.armsOf(kinds) ?? []) : []
  )
}
/** The best team there is: of every way to give out pieces and weapons */
export function bestTeam(small: SmallTeam) {
  const { whole } = small
  let best: FoundTeam | undefined
  const all = everyArms(small)
  for (const team of everyTeam(whole)) {
    if (!team.every((_, m) => whole.isDressed(team, m))) continue
    for (const arms of all) {
      const next = whole.scoreOf(team, arms)
      if (!next.miss && !(best && next.value <= best.value)) best = next
    }
  }
  return best
}
