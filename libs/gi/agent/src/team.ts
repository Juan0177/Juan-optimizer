import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_LEVEL,
  kqmBuildTc,
  kqmConstellation,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  RefinementKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  ascensionMaxLevel,
} from '@genshin-optimizer/gi/consts'
import type { DirectStatKey } from '@genshin-optimizer/gi/db'
import { getArtSetStat, getWeaponStat } from '@genshin-optimizer/gi/stats'
import type {
  TeamLinkJson,
  TeamLinkMemberJson,
} from '@genshin-optimizer/gi/team-link'
import {
  TEAM_LINK_FORMAT,
  TEAM_LINK_LIMITS,
  TEAM_LINK_VERSION,
} from '@genshin-optimizer/gi/team-link'
import type { MemberInput, TeamInput } from './catalog/inputs'
import { AgentError } from './catalog/types'
import type { AskedFight } from './fight'
import { askedFight, fightInputOf } from './fight'
import type { AskedFill } from './fill'
import { askedFill, fillInputOf } from './fill'
import type { AgentNames } from './names'

export type MainSlot = 'sands' | 'goblet' | 'circlet'
export const mainSlots: readonly MainSlot[] = ['sands', 'goblet', 'circlet']

/** What is known of a member's build: anything missing is found (`completeTeam`) */
export interface AskedBuild {
  weapon?: {
    key: WeaponKey
    refinement: RefinementKey
    level: number
    ascension: number
  }
  /** What else it has was found for its weapon, which was given */
  isWeaponGiven?: true
  sets?: Partial<Record<ArtifactSetKey, number>>
  mains: Partial<Record<MainSlot, MainStatKey>>
  substats?: Partial<Record<SubstatKey, number>>
  /** With four pieces of a 4★ set: the slot of the fifth, a 5★ one (default: the circlet) */
  fiveStarSlot?: ArtifactSlotKey
  /** Totals on the character screen, instead of what the artifacts give */
  stats?: Partial<Record<DirectStatKey, number>>
  /** The pieces' rarities and levels, where they are the player's own */
  pieces?: Partial<Record<ArtifactSlotKey, { rarity: number; level: number }>>
}

export interface AskedMember {
  characterKey: CharacterKey
  level: number
  ascension: number
  constellation: number
  talent: { auto: number; skill: number; burst: number }
  build: AskedBuild
}

export interface AskedTeam extends AskedFight {
  members: AskedMember[]
  /** How what its builds lack is chosen, where that was said */
  fill?: AskedFill
  rotation?: string
  opener?: string
}

/** Where the rotation came from, when it was not given */
export interface RotationSource {
  kind: 'curated' | 'generated'
  name?: string
  url?: string
}

/** A team with everything it needs to be played */
export interface WholeTeam extends AskedTeam {
  rotation: string
}

const talentDefault = 10

/** A refinement nobody gave: 5 for the weapons players have many of, as KQM's */
const usualRefinement = (key: WeaponKey): RefinementKey =>
  getWeaponStat(key).rarity >= 5 ? 1 : 5

type Given<Values> = { [Key in keyof Values]: Exclude<Values[Key], undefined> }
const given = <Values extends object>(values: Values): Given<Values> => {
  const kept = { ...values }
  for (const key in kept) if (kept[key] === undefined) delete kept[key]
  return kept as Given<Values>
}

const isEmpty = (object: object) => !Object.keys(object).length

const MAX_ASCENSION = 6
/** The ascension of a level given without one: 80 is 80/90 */
const mostAscended = (level: number) =>
  Math.min(
    MAX_ASCENSION,
    ascensionMaxLevel.filter((most) => most <= level).length
  )

const comesInFiveStars = (key: ArtifactSetKey) =>
  Math.max(...getArtSetStat(key).rarities) >= 5

/**
 * The best pieces the sets come in: 4★ ones at +16 for a set that has no 5★, the flower and plume
 * first (`kqmPieceIsFour`), but for what is `said` of some
 */
function bestPieces(
  { sets, fiveStarSlot = 'circlet' }: AskedBuild,
  said: AskedBuild['pieces'] = {}
) {
  const fourStars = Object.entries(sets ?? {}).reduce(
    (sum, [key, count]) =>
      comesInFiveStars(key as ArtifactSetKey) ? sum : sum + count,
    0
  )
  const orderOf = (slot: ArtifactSlotKey) => {
    const { rarity } = said[slot] ?? {}
    return rarity ? (rarity < 5 ? -1 : 1) : 0
  }
  const slots = [
    ...allArtifactSlotKeys.filter((slot) => slot !== fiveStarSlot),
    fiveStarSlot,
  ].sort((a, b) => orderOf(a) - orderOf(b))
  return Object.fromEntries(
    slots.map((slot, i) => [
      slot,
      said[slot] ??
        (i < fourStars ? { rarity: 4, level: 16 } : { rarity: 5, level: 20 }),
    ])
  ) as Record<ArtifactSlotKey, { rarity: number; level: number }>
}

function askedBuild(
  { weapon, artifacts, stats }: MemberInput,
  characterKey: CharacterKey,
  names: AgentNames
): AskedBuild {
  const build: AskedBuild = {
    mains: given({
      sands: artifacts?.sands,
      goblet: artifacts?.goblet,
      circlet: artifacts?.circlet,
    }),
  }
  if (weapon) {
    const key = names.weapon(weapon.name, characterKey)
    const level = weapon.level ?? 90
    build.weapon = {
      key,
      refinement: (weapon.refinement ?? usualRefinement(key)) as RefinementKey,
      level,
      ascension: weapon.ascension ?? mostAscended(level),
    }
  }
  if (artifacts?.sets) {
    build.sets = {}
    let pieces = 0
    for (const [name, count] of Object.entries(artifacts.sets)) {
      const key = names.set(name)
      build.sets[key] = (build.sets[key] ?? 0) + count
      pieces += count
    }
    if (pieces > 5)
      throw new AgentError(
        `${names.characterName(characterKey)} has ${pieces} artifact pieces; five fit.`
      )
  }
  if (artifacts?.substats) build.substats = given(artifacts.substats)
  if (artifacts?.pieces)
    build.pieces = bestPieces(build, given(artifacts.pieces))
  if (stats && !isEmpty(given(stats))) build.stats = given(stats)
  return build
}

/** What of a rotation's mistakes an error lists */
const MISTAKES = 6

/** A number for a rotation played without some of its actions would be another rotation's */
function checkWritten(team: AskedTeam, names: AgentNames) {
  const members = rotationNames(team, names)
  const read = [team.rotation, team.opener].flatMap((text) =>
    text ? parseRotation(text, members) : []
  )
  const mistakes = read.flatMap(({ skipped = [] }) => skipped)
  if (mistakes.length)
    throw new AgentError(
      [
        'Nothing was calculated: the rotation cannot be played as it is written.',
        ...mistakes
          .slice(0, MISTAKES)
          .map((mistake) => `- ${mistake.replace(/ \([^()]*skipped\)$/, '')}`),
        `The team: ${members.map(({ name }) => name).join(', ')}. get_guide "rotation" has the notation.`,
      ].join('\n')
    )
  if (read.some(({ steps }) => !steps.length))
    throw new AgentError(
      'The rotation has no actions. Write each step as "Name actions" (get_guide "rotation"), or leave it out to have one made.'
    )
}

export const usualMember = (characterKey: CharacterKey): AskedMember => ({
  characterKey,
  level: 90,
  ascension: MAX_ASCENSION,
  constellation: kqmConstellation(characterKey),
  talent: { auto: talentDefault, skill: talentDefault, burst: talentDefault },
  build: { mains: {} },
})

/**
 * A team as an agent wrote it, its names found. `equipped`: a member as the player has it, for one
 * asked for so; what is written of it all the same goes over that
 */
export function askedTeam(
  input: TeamInput,
  names: AgentNames,
  equipped: (key: CharacterKey) => AskedMember
): AskedTeam {
  const members = input.members.map((member): AskedMember => {
    const characterKey = names.character(member.character)
    const base = (member.equipped ? equipped : usualMember)(characterKey)
    const build = askedBuild(member, characterKey, names)
    return {
      characterKey,
      level: member.level ?? base.level,
      ascension:
        member.ascension ??
        (member.level === undefined
          ? base.ascension
          : mostAscended(member.level)),
      constellation: member.constellation ?? base.constellation,
      talent: { ...base.talent, ...given(member.talents ?? {}) },
      build: {
        ...base.build,
        ...build,
        mains: { ...base.build.mains, ...build.mains },
      },
    }
  })
  const twice = members.find(
    ({ characterKey }, i) =>
      members.findIndex((m) => m.characterKey === characterKey) !== i
  )
  if (twice)
    throw new AgentError(
      `${names.characterName(twice.characterKey)} is in the team twice.`
    )
  const team: AskedTeam = {
    members,
    ...(input.rotation?.trim() && { rotation: input.rotation.trim() }),
    ...(input.opener?.trim() && { opener: input.opener.trim() }),
    ...(input.fill && { fill: askedFill(input.fill, names) }),
    ...askedFight(
      input,
      members.map((m) => m.characterKey),
      names
    ),
  }
  checkWritten(team, names)
  return team
}

export const keysOf = (team: Pick<AskedTeam, 'members'>) =>
  team.members.map((m) => m.characterKey)

/** The names a rotation is read with */
export const rotationNames = (
  team: { members: readonly Pick<AskedMember, 'characterKey'>[] },
  names: AgentNames
): RotationMember[] =>
  team.members.map(({ characterKey }) => ({
    characterKey,
    name: names.characterName(characterKey).replace(/ \(.*/, ''),
  }))

/** Whether a build says all that its damage depends on */
export const isWhole = ({ weapon, mains, substats, stats, sets }: AskedBuild) =>
  !!weapon &&
  (stats
    ? !!sets
    : !!substats && !!sets && mainSlots.every((slot) => mains[slot]))

export const twoDecimals = (value: number) => Math.round(value * 100) / 100

/** A build with what it lacks taken from a KQM one */
export function filledBuild(
  asked: AskedBuild,
  characterKey: CharacterKey,
  found: KqmBuild
): AskedBuild {
  const tc = kqmBuildTc(characterKey, found, {
    level: KQM_LEVEL,
    constellation: 0,
    talent: talentDefault,
    name: '',
  })
  return {
    ...asked,
    weapon: asked.weapon ?? {
      key: found.weapon.key,
      refinement: found.weapon.refinement as RefinementKey,
      level: 90,
      ascension: MAX_ASCENSION,
    },
    ...(asked.weapon && { isWeaponGiven: true }),
    sets: asked.sets ?? found.sets,
    mains: {
      sands: found.mains.sands,
      goblet: found.mains.goblet,
      circlet: found.mains.circlet,
      ...asked.mains,
    },
    substats:
      asked.substats ??
      (Object.fromEntries(
        Object.entries(tc.artifact.substats.stats).flatMap(([key, value]) =>
          value ? [[key, twoDecimals(value)]] : []
        )
      ) as AskedBuild['substats']),
    ...(found.mains.off && !asked.sets && { fiveStarSlot: found.mains.off }),
  }
}

/** The pieces that are not 5★ +20, which is what a build without them is taken for */
function lowerPieces(build: AskedBuild) {
  const lower = Object.entries(build.pieces ?? bestPieces(build)).filter(
    ([, { rarity, level }]) => rarity !== 5 || level !== 20
  )
  return lower.length
    ? (Object.fromEntries(lower) as NonNullable<AskedBuild['pieces']>)
    : undefined
}

/** (what a link leaves out is level 90 and refinement 1) */
const linkWeapon = (
  { key, refinement, level, ascension }: NonNullable<AskedBuild['weapon']>,
  locked?: true
) => ({
  key,
  ...(refinement !== 1 && { refinement }),
  ...(level < 90 && { level, ascension }),
  ...(locked && { locked }),
})

function linkMember(member: AskedMember): TeamLinkMemberJson {
  const { build } = member
  const pieces = lowerPieces(build)
  return {
    character: member.characterKey,
    ...(member.level !== 90 && {
      level: member.level,
      ascension: member.ascension,
    }),
    constellation: member.constellation,
    talents: member.talent,
    ...(build.weapon && {
      weapon: linkWeapon(build.weapon, build.isWeaponGiven),
    }),
    ...((build.sets || build.substats || !isEmpty(build.mains)) && {
      artifacts: {
        ...(build.sets && { sets: build.sets }),
        ...(!isEmpty(build.mains) && { mainStats: build.mains }),
        ...(build.substats && { substats: build.substats }),
        ...(pieces && { pieces }),
      },
    }),
    ...(build.stats && { stats: build.stats }),
  }
}

/** A team as Stellar Optimizer's import page takes it */
export function teamJson(
  team: AskedTeam,
  names: AgentNames,
  { builds = true }: { builds?: boolean } = {}
): TeamLinkJson {
  return {
    format: TEAM_LINK_FORMAT,
    version: TEAM_LINK_VERSION,
    teams: [
      {
        name: keysOf(team)
          .map(names.characterName)
          .join(' / ')
          .slice(0, TEAM_LINK_LIMITS.name),
        members: team.members.map((member) =>
          linkMember(builds ? member : { ...member, build: { mains: {} } })
        ),
        ...(team.rotation && {
          rotation: {
            text: team.rotation,
            ...(team.opener && { opener: team.opener }),
            ...team.played,
            energy: 'automatic',
          },
        }),
        ...(team.enemy && { enemy: team.enemy }),
        ...(team.fight && { fight: team.fight }),
        ...(team.buffs && { buffs: team.buffs }),
      },
    ],
  }
}

/** A team as an agent writes it: it can change something and send it back */
export function teamInputOf(team: AskedTeam, names: AgentNames): TeamInput {
  return {
    members: team.members.map(
      ({ characterKey, level, ascension, constellation, talent, build }) => {
        const pieces = lowerPieces(build)
        return {
          character: names.characterName(characterKey),
          constellation,
          ...(level !== 90 && { level, ascension }),
          ...(Object.values(talent).some((n) => n !== talentDefault) && {
            talents: talent,
          }),
          ...(build.weapon && {
            weapon: {
              name: names.weaponName(build.weapon.key),
              refinement: build.weapon.refinement,
              ...(build.weapon.level < 90 && {
                level: build.weapon.level,
                ascension: build.weapon.ascension,
              }),
            },
          }),
          artifacts: {
            ...(build.sets && {
              sets: Object.fromEntries(
                Object.entries(build.sets).map(([key, count]) => [
                  names.setName(key as ArtifactSetKey),
                  count,
                ])
              ),
            }),
            ...(build.mains as object),
            ...(build.substats && { substats: build.substats }),
            ...(pieces && { pieces }),
          },
          ...(build.stats && { stats: build.stats }),
        }
      }
    ),
    ...(team.rotation && { rotation: team.rotation }),
    ...(team.opener && { opener: team.opener }),
    ...fightInputOf(team, names),
    ...(team.fill && { fill: fillInputOf(team.fill, names) }),
  }
}
