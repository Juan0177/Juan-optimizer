import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { Team } from './Team'

/** A team link's source, as saved: its texts in their limits, a positive figure or none */
export function validateImportedFrom(
  importedFrom: unknown
): Team['importedFrom'] | undefined {
  if (!importedFrom || typeof importedFrom !== 'object') return undefined
  const from = importedFrom as NonNullable<Team['importedFrom']>
  const text = (v: unknown, max: number) =>
    typeof v === 'string' && v.length <= max ? v : undefined
  const positive = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? value
      : undefined
  const name = text(from.name, 60)
  const url = text(from.url, 500)
  const dps = positive(from.referenceDps)
  const damage = positive(from.referenceDamage)
  const rotationSeconds = positive(from.referenceRotationSeconds)
  const note = text(from.referenceNote, 200)
  const added = Array.isArray(from.added)
    ? from.added.filter((k) => allCharacterKeys.includes(k))
    : []
  return {
    ...(name ? { name } : {}),
    ...(url?.startsWith('https://') ? { url } : {}),
    ...(dps ? { referenceDps: dps } : {}),
    ...(damage ? { referenceDamage: damage } : {}),
    ...(rotationSeconds ? { referenceRotationSeconds: rotationSeconds } : {}),
    ...(note ? { referenceNote: note } : {}),
    ...(added.length ? { added } : {}),
  }
}

/** A version's constellations, as saved: each member's from 0 to 6 (none: undefined) */
export function validateVersionCons(
  versionCons: unknown
): Team['versionCons'] | undefined {
  if (!versionCons || typeof versionCons !== 'object') return undefined
  const cons = Object.fromEntries(
    Object.entries(versionCons).filter(
      ([k, n]) =>
        allCharacterKeys.includes(k as CharacterKey) &&
        Number.isInteger(n) &&
        (n as number) >= 0 &&
        (n as number) <= 6
    )
  )
  return Object.keys(cons).length ? cons : undefined
}

/** True when a team changed in fields other than `lastEdit` and `rotationDocuments`. */
export function hasTeamContentChanged(
  previous: Team & { id?: string },
  validated: Team
): boolean {
  const {
    lastEdit: _prevEdit,
    id: _id,
    rotationDocuments: _prevDocs,
    teamOpt: beforeTeamOpt,
    ...beforeRest
  } = previous
  const {
    lastEdit: _nextEdit,
    rotationDocuments: _nextDocs,
    teamOpt: afterTeamOpt,
    ...afterRest
  } = validated
  const sameTeamOpt =
    beforeTeamOpt === afterTeamOpt ||
    (beforeTeamOpt !== undefined &&
      afterTeamOpt !== undefined &&
      JSON.stringify(beforeTeamOpt) === JSON.stringify(afterTeamOpt))
  return (
    !sameTeamOpt || JSON.stringify(beforeRest) !== JSON.stringify(afterRest)
  )
}
