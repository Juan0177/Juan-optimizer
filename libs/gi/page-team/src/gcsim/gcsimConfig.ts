import { toDecimal } from '@genshin-optimizer/common/util'
import { gcsimCharacterName } from '@genshin-optimizer/engine/sim'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  AscensionKey,
  CharacterKey,
  GenderKey,
  MainStatKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  ascensionMaxLevel,
  getCharMaxLevel,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
  LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { getMainStatValue } from '@genshin-optimizer/gi/util'

// From https://github.com/genshinsim/gcsim/blob/68874fb693c4e959b336d106f201c29d100fc2c8/pkg/core/attributes/stats.go#L72
const GCSIM_STAT: Record<MainStatKey | SubstatKey, string> = {
  def_: 'def%',
  def: 'def',
  hp: 'hp',
  hp_: 'hp%',
  atk: 'atk',
  atk_: 'atk%',
  enerRech_: 'er',
  eleMas: 'em',
  critRate_: 'cr',
  critDMG_: 'cd',
  heal_: 'heal',
  pyro_dmg_: 'pyro%',
  hydro_dmg_: 'hydro%',
  cryo_dmg_: 'cryo%',
  electro_dmg_: 'electro%',
  anemo_dmg_: 'anemo%',
  geo_dmg_: 'geo%',
  dendro_dmg_: 'dendro%',
  physical_dmg_: 'phys%',
}

type GcsimStats = Partial<Record<MainStatKey | SubstatKey, number>>

/** One member's build as gcsim reads it; stats as fractions for percentages (0.466) */
export interface GcsimBuild {
  characterKey: CharacterKey
  character: {
    level: number
    ascension: AscensionKey
    constellation: number
    talent: { auto: number; skill: number; burst: number }
  }
  weapon?: {
    key: WeaponKey
    level: number
    ascension: AscensionKey
    refinement: number
  }
  sets: Partial<Record<ArtifactSetKey, number>>
  mains: GcsimStats
  substats: GcsimStats
}

const mainStats = (
  slots: { statKey: MainStatKey; rarity: ArtifactRarity; level: number }[]
) => {
  const stats: GcsimStats = {}
  for (const { statKey, rarity, level } of slots)
    stats[statKey] =
      (stats[statKey] ?? 0) + getMainStatValue(statKey, rarity, level)
  return stats
}

const asFractions = (shown: Partial<Record<SubstatKey, number>>) =>
  Object.fromEntries(
    Object.entries(shown).map(([key, value]) => [key, toDecimal(value, key)])
  ) as GcsimStats

/** A theorycraft build: its own character levels when it has them */
export function gcsimBuildFromTc(
  character: ICachedCharacter,
  buildTc: BuildTc
): GcsimBuild {
  return {
    characterKey: character.key,
    character: { ...character, ...buildTc.character },
    weapon: buildTc.weapon,
    sets: buildTc.artifact.sets,
    mains: mainStats(Object.values(buildTc.artifact.slots)),
    substats: asFractions(buildTc.artifact.substats.stats),
  }
}

/** Gear the player owns: the pieces there are (a set counts from 2 pieces, as 2 or 4) */
export function gcsimBuildFromGear(
  character: ICachedCharacter,
  weapon: ICachedWeapon | undefined,
  artifacts: (ICachedArtifact | undefined)[]
): GcsimBuild {
  const pieces = artifacts.filter((a): a is ICachedArtifact => !!a)
  const counts: Partial<Record<ArtifactSetKey, number>> = {}
  const substats: Partial<Record<SubstatKey, number>> = {}
  for (const { setKey, substats: subs } of pieces) {
    counts[setKey] = (counts[setKey] ?? 0) + 1
    for (const { key, accurateValue } of subs)
      if (key) substats[key] = (substats[key] ?? 0) + accurateValue
  }
  return {
    characterKey: character.key,
    character,
    weapon,
    sets: Object.fromEntries(
      Object.entries(counts)
        .filter(([, count]) => count >= 2)
        .map(([setKey, count]) => [setKey, count >= 4 ? 4 : 2])
    ),
    mains: mainStats(
      pieces.map(({ mainStatKey, rarity, level }) => ({
        statKey: mainStatKey,
        rarity,
        level,
      }))
    ),
    substats: asFractions(substats),
  }
}

/** The build a loadout datum points at; none for a Direct stats build (stat totals, no gear) */
export function gcsimBuildOf(
  database: ArtCharDatabase,
  datum: LoadoutDatum
): GcsimBuild | undefined {
  const characterKey = database.teamChars.get(datum.teamCharId)?.key
  const character = characterKey && database.chars.get(characterKey)
  if (!character) return undefined
  if (datum.buildType === 'tc') {
    const buildTc = database.buildTcs.get(datum.buildTcId)
    return buildTc && !buildTc.directStats
      ? gcsimBuildFromTc(character, buildTc)
      : undefined
  }
  return gcsimBuildFromGear(
    character,
    database.weapons.get(database.teams.getLoadoutWeaponId(datum)),
    Object.values(database.teams.getLoadoutArtifacts(datum))
  )
}

const statsText = (stats: GcsimStats) =>
  Object.entries(stats)
    .filter(([, value]) => value)
    .map(
      ([key, value]) =>
        `${GCSIM_STAT[key as keyof typeof GCSIM_STAT]}=${+value.toFixed(key.endsWith('_') ? 4 : 2)}`
    )
    .join(' ')

/**
 * gcsim's names for the sets whose keys came from the beta's provisional translations (the
 * official names came later; kqmsim's pkg/shortcut/artifact.dm.go uses them)
 */
const GCSIM_SET: Partial<Record<ArtifactSetKey, string>> = {
  LegacyOfTheFirstChronicle: 'epochaladvent',
  PreludeOfTheKingfisherCanopy: 'empyreansojourn',
}

/**
 * A member's lines of a gcsim config: character, weapon, sets, main stats, substats. `startHp`: their
 * HP at the start in % (gcsim's start_hp%, whole numbers 1–100); `gender`: a Traveler's, for its name
 */
export function gcsimBuildText(
  build: GcsimBuild,
  startHp?: number,
  gender?: GenderKey
): string {
  const name = gcsimCharacterName(build.characterKey, gender)
  const { level, ascension, constellation, talent } = build.character
  const hp =
    startHp === undefined
      ? ''
      : ` start_hp%=${Math.min(100, Math.max(1, Math.round(startHp)))}`
  const lines = [
    `${name} char lvl=${level}/${getCharMaxLevel(level, ascension)} cons=${constellation} talent=${talent.auto},${talent.skill},${talent.burst}${hp};`,
  ]
  if (build.weapon)
    lines.push(
      `${name} add weapon="${build.weapon.key.toLowerCase()}" refine=${build.weapon.refinement} lvl=${build.weapon.level}/${ascensionMaxLevel[build.weapon.ascension]};`
    )
  for (const [setKey, count] of Object.entries(build.sets))
    if (count)
      lines.push(
        `${name} add set="${GCSIM_SET[setKey as ArtifactSetKey] ?? setKey.toLowerCase()}" count=${count};`
      )
  for (const stats of [build.mains, build.substats]) {
    const text = statsText(stats)
    if (text) lines.push(`${name} add stats ${text};`)
  }
  return lines.join('\n')
}

/**
 * The build a member's export starts on: the one it uses (the active one), Equipped (the first)
 * when that one is Direct stats
 */
export function firstExportOption<T extends { kind: string; active: boolean }>(
  options: T[]
): T {
  const active = options.find((o) => o.active) ?? options[0]
  return active.kind === 'directStats' ? options[0] : active
}

/** Several members' lines, a blank line between them; `startHp`: members' HP at the start in % */
export const gcsimTeamText = (
  builds: GcsimBuild[],
  startHp?: Partial<Record<CharacterKey, number>>,
  gender?: GenderKey
) =>
  builds
    .map((build) =>
      gcsimBuildText(build, startHp?.[build.characterKey], gender)
    )
    .join('\n\n')
