import { toPercent } from '@genshin-optimizer/common/util'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmArtifactStats,
  kqmBuildRarity,
  kqmWeaponData,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'

/**
 * Whether a KQM build's piece is 4★, as the run counts its pieces: with four of a 4★ set all but the
 * off-piece, with two of one the flower and plume
 */
export function kqmPieceIsFour(
  build: Pick<KqmBuild, 'sets' | 'mains'>,
  slotKey: ArtifactSlotKey
) {
  const { four } = kqmBuildRarity(build)
  if (four >= 4) return slotKey !== (build.mains.off ?? 'circlet')
  return (
    (slotKey === 'flower' && four >= 1) || (slotKey === 'plume' && four >= 2)
  )
}

/** A KQM build's five pieces: 5★ at +20, 4★ ones at +16 */
export function kqmTcSlots(
  build: Pick<KqmBuild, 'sets' | 'mains'>
): BuildTc['artifact']['slots'] {
  const { sands, goblet, circlet } = build.mains
  const piece = (slotKey: ArtifactSlotKey, statKey: MainStatKey) =>
    kqmPieceIsFour(build, slotKey)
      ? ({ level: 16, rarity: 4, statKey } as const)
      : ({ level: 20, rarity: 5, statKey } as const)
  return {
    flower: piece('flower', 'hp'),
    plume: piece('plume', 'atk'),
    sands: piece('sands', sands),
    goblet: piece('goblet', goblet),
    circlet: piece('circlet', circlet),
  }
}

/**
 * A KQM build as a theorycraft build of the character's: its weapon, its pieces (4★ ones at +16),
 * its substats as the run counts them, level 90 at the result's constellation and KQM's talents
 */
export function kqmBuildTc(
  characterKey: CharacterKey,
  build: KqmBuild,
  {
    constellation,
    talent,
    name,
  }: { constellation: number; talent: number; name: string }
): BuildTc {
  const tc = initCharTC(characterKey, build.weapon.key)
  const weapon = kqmWeaponData(build.weapon, characterKey)
  const stats = Object.fromEntries(
    allSubstatKeys.map((key) => [key, 0])
  ) as Record<SubstatKey, number>
  const maxSubstats = { ...tc.optimization.maxSubstats }
  for (const stat of kqmArtifactStats(build)) {
    if (!(allSubstatKeys as readonly string[]).includes(stat.key)) continue
    const key = stat.key as SubstatKey
    stats[key] = toPercent(stat.fixed + stat.distributed, key)
    maxSubstats[key] = Math.max(maxSubstats[key], Math.ceil(stat.rolls) + 2)
  }
  return {
    ...tc,
    name,
    description: '',
    character: {
      level: 90,
      ascension: 6,
      constellation,
      talent: { auto: talent, skill: talent, burst: talent },
    },
    weapon: {
      key: weapon.key,
      level: weapon.level,
      ascension: weapon.ascension,
      refinement: weapon.refinement,
    },
    artifact: {
      sets: { ...build.sets },
      slots: kqmTcSlots(build),
      substats: { type: 'mid', stats, rarity: 5 },
    },
    optimization: { distributedSubstats: 0, maxSubstats },
    origin: 'kqm',
  } as BuildTc
}

/** A value with its keys in order and its numbers rounded, to compare builds saved and validated */
function canonical(value: unknown): unknown {
  if (typeof value === 'number') return Math.round(value * 1e6) / 1e6
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])])
    )
  return value
}

/** Whether `saved` is `made`, as saved: the same weapon, artifacts and character */
export const sameTcGear = (
  saved: Pick<BuildTc, 'weapon' | 'artifact' | 'character'>,
  made: Pick<BuildTc, 'weapon' | 'artifact' | 'character'>
) =>
  JSON.stringify(
    canonical({
      weapon: saved.weapon,
      artifact: saved.artifact,
      character: saved.character,
    })
  ) ===
  JSON.stringify(
    canonical({
      weapon: made.weapon,
      artifact: made.artifact,
      character: made.character,
    })
  )
