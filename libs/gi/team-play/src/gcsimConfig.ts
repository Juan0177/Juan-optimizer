import { toDecimal } from '@genshin-optimizer/common/util'
import type { GcsimExport, RotationMember } from '@genshin-optimizer/engine/sim'
import {
  gcsimCharacterName,
  rotationToGcsim,
} from '@genshin-optimizer/engine/sim'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  AscensionKey,
  CharacterKey,
  ElementWithPhyKey,
  GenderKey,
  MainStatKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allElementWithPhyKeys,
  ascensionMaxLevel,
  getCharMaxLevel,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  EnemyOverride,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
  LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { wornSlots } from '@genshin-optimizer/gi/db'
import { getMainStatValue } from '@genshin-optimizer/gi/util'

// From https://github.com/genshinsim/gcsim/blob/68874fb693c4e959b336d106f201c29d100fc2c8/pkg/core/attributes/stats.go#L72
export const GCSIM_STAT: Record<MainStatKey | SubstatKey, string> = {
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
    mains: mainStats(wornSlots(buildTc.artifact.slots)),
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
export const GCSIM_SET: Partial<Record<ArtifactSetKey, string>> = {
  LegacyOfTheFirstChronicle: 'epochaladvent',
  PreludeOfTheKingfisherCanopy: 'empyreansojourn',
}

/** How a member starts the fight, and the gender a Traveler is named by */
export interface GcsimStart {
  /** HP at the start, in % (gcsim's start_hp%, whole numbers 1–100) */
  startHp?: number
  /** It starts with no Energy (gcsim's start_energy=0; otherwise full) */
  noEnergy?: boolean
  gender?: GenderKey
}

/**
 * A member's lines of a gcsim config: character, weapon, sets, main stats, substats. How it starts
 * goes in the char line's `+params=[…]`: gcsim reads start_hp% and start_energy only there
 */
export function gcsimBuildText(
  build: GcsimBuild,
  { startHp, noEnergy, gender }: GcsimStart = {}
): string {
  const name = gcsimCharacterName(build.characterKey, gender)
  const { level, ascension, constellation, talent } = build.character
  const start = [
    startHp !== undefined &&
      `start_hp%=${Math.min(100, Math.max(1, Math.round(startHp)))}`,
    noEnergy && 'start_energy=0',
  ].filter(Boolean)
  const params = start.length ? ` +params=[${start.join(',')}]` : ''
  const lines = [
    `${name} char lvl=${level}/${getCharMaxLevel(level, ascension)} cons=${constellation} talent=${talent.auto},${talent.skill},${talent.burst}${params};`,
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
  {
    startHp,
    noEnergy,
    gender,
  }: {
    startHp?: Partial<Record<CharacterKey, number>>
    noEnergy?: boolean
    gender?: GenderKey
  } = {}
) =>
  builds
    .map((build) =>
      gcsimBuildText(build, {
        startHp: startHp?.[build.characterKey],
        noEnergy,
        gender,
      })
    )
    .join('\n\n')

/** gcsim's names for the elements an enemy resists */
const GCSIM_RES: Record<ElementWithPhyKey, string> = {
  pyro: 'pyro',
  hydro: 'hydro',
  electro: 'electro',
  cryo: 'cryo',
  anemo: 'anemo',
  geo: 'geo',
  dendro: 'dendro',
  physical: 'physical',
}

const fraction = (percent: number) => String(+(percent / 100).toFixed(4))

/**
 * The lines gcsim needs to run besides the team (it won't without a target): its options (the swap
 * as the rotation's ping makes it), the enemy (level, RES: one for all, the others after it, and
 * whether it can be frozen; placed as KQM's configs place it, which kits that look for a target
 * nearby need) and KQM's standard energy drops
 */
export function gcsimSettingsText({
  enemy,
  freezeImmune,
  swapFrames,
}: {
  enemy?: EnemyOverride
  freezeImmune?: boolean
  swapFrames: number
}): string {
  const res = allElementWithPhyKeys.map(
    (ele) => [ele, enemy?.[`${ele}_enemyRes_`] ?? 10] as const
  )
  // (the RES most elements have, for `resist`)
  const counts = new Map<number, number>()
  for (const [, r] of res) counts.set(r, (counts.get(r) ?? 0) + 1)
  const common = [...counts].sort((a, b) => b[1] - a[1])[0][0]
  const target = [
    `target lvl=${enemy?.enemyLevel ?? 100}`,
    `resist=${fraction(common)}`,
    ...res
      .filter(([, r]) => r !== common)
      .map(([ele, r]) => `${GCSIM_RES[ele]}=${fraction(r)}`),
    ...(freezeImmune ? ['freeze_resist=1'] : []),
    'radius=2',
    'pos=0,2.4',
  ]
  return [
    `options iteration=1000 duration=90 swap_delay=${Math.round(swapFrames)};`,
    `${target.join(' ')};`,
    'energy every interval=480,720 amount=1;',
  ].join('\n')
}

/** A rotation as gcsim's actions, played by a team with these builds */
export const gcsimActions = (
  builds: readonly GcsimBuild[],
  {
    text,
    opener,
    names,
  }: { text: string; opener?: string; names: readonly RotationMember[] },
  gender?: GenderKey
): GcsimExport =>
  rotationToGcsim({
    text,
    opener,
    members: names,
    petra: builds.flatMap(({ sets, characterKey }) =>
      (sets.ArchaicPetra ?? 0) >= 4 ? [characterKey] : []
    ),
    constellations: Object.fromEntries(
      builds.map(({ characterKey, character }) => [
        characterKey,
        character.constellation,
      ])
    ),
    gender,
  })
