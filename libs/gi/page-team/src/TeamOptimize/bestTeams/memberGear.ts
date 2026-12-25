// juanlab: find the best teams, what a member of a row plays with
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { memberSource } from './memberSource'
import type { BestTeamRow } from './searchRows'

export interface Gear {
  weapon: { key: WeaponKey; refinement: number }
  /** Those with a bonus */
  sets: [ArtifactSetKey, number][]
  /** Sands, goblet, circlet */
  mains: MainStatKey[]
}

const withBonus = (sets: Partial<Record<ArtifactSetKey, number>>) =>
  (Object.entries(sets) as Gear['sets'])
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])

/**
 * What a member plays with: a TC build from the result, a real one from the database (the result
 * only names an own member's weapon and sets). Read, never written
 */
export function memberGear(
  database: ArtCharDatabase,
  { sources, result, gear }: BestTeamRow,
  characterKey: CharacterKey,
  openTeamId: string
): Gear | undefined {
  const source = sources[characterKey]
  if (source?.kind === 'tc') {
    const build = result.builds[characterKey]
    if (!build) return undefined
    const { sands, goblet, circlet } = build.mains
    return {
      weapon: build.weapon,
      sets: withBonus(build.sets),
      mains: [sands, goblet, circlet],
    }
  }
  if (source?.from === 'tc') {
    const saved = database.buildTcs.get(gear[characterKey]?.buildTcId ?? '')
    if (!saved) return undefined
    const { sands, goblet, circlet } = saved.artifact.slots
    return {
      weapon: saved.weapon,
      sets: withBonus(saved.artifact.sets),
      mains: [sands.statKey, goblet.statKey, circlet.statKey],
    }
  }
  // (one made of the free pieces is in the row only)
  const own = source?.from === 'free' ? gear[characterKey] : undefined
  const real = own
    ? { kind: 'own' as const, ...own }
    : memberSource(
        database,
        characterKey,
        source?.from === 'team' ? openTeamId : undefined
      )
  const weapon =
    real.kind === 'own' ? database.weapons.get(real.weaponId) : undefined
  if (real.kind !== 'own' || !weapon) return undefined
  const pieces = real.artifactIds.flatMap((id) => database.arts.get(id) ?? [])
  const sets: Partial<Record<ArtifactSetKey, number>> = {}
  for (const { setKey } of pieces) sets[setKey] = (sets[setKey] ?? 0) + 1
  return {
    weapon,
    sets: withBonus(sets),
    mains: (['sands', 'goblet', 'circlet'] as const).flatMap(
      (slot) => pieces.find((p) => p.slotKey === slot)?.mainStatKey ?? []
    ),
  }
}
