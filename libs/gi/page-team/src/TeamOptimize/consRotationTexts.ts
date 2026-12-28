import { KEEP_BASE_ROTATION } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmRotationId } from './rotationStore'

export const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6] as const

/** The rotations written for a member's constellations (one text each; absent: the team's) */
export type ConsRotationTexts = Partial<Record<number, string>>
export type ConsRotationScope = 'kqm' | 'inventory'

const rotationDocId = (teamId: string, scope: ConsRotationScope) =>
  scope === 'kqm' ? kqmRotationId(teamId) : teamId

function allConsRotations(
  database: ArtCharDatabase,
  teamId: string,
  scope: ConsRotationScope = 'kqm'
) {
  try {
    const data = JSON.parse(
      database.teams.getRotationField(
        rotationDocId(teamId, scope),
        'ConstellationRotations'
      ) ?? '{}'
    )
    return data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Partial<Record<CharacterKey, ConsRotationTexts>>)
      : {}
  } catch {
    return {}
  }
}

export function readConsRotations(
  database: ArtCharDatabase,
  teamId: string,
  ck: CharacterKey,
  scope: ConsRotationScope = 'kqm'
): ConsRotationTexts {
  const rotations = allConsRotations(database, teamId, scope)[ck]
  return Object.fromEntries(
    CONSTELLATIONS.flatMap((cons) => {
      const text = rotations?.[cons]
      return typeof text === 'string' ? [[cons, text]] : []
    })
  )
}

export function writeConsRotations(
  database: ArtCharDatabase,
  teamId: string,
  ck: CharacterKey,
  rotations: ConsRotationTexts,
  scope: ConsRotationScope = 'kqm'
) {
  const all = allConsRotations(database, teamId, scope) ?? {}
  if (Object.keys(rotations).length) all[ck] = rotations
  else delete all[ck]
  database.teams.setRotationField(
    rotationDocId(teamId, scope),
    'ConstellationRotations',
    Object.keys(all).length ? JSON.stringify(all) : null
  )
}

/**
 * The rotation a constellation plays: its own, else the nearest lower constellation's own (down to
 * the run's constellation, which plays the team's), else the team's (`text` absent). `from`: the
 * constellation whose own it is. `pinnedBase`: explicitly pinned to the team's base rotation
 * (opting out of inherited or auto-adapted rotations).
 */
export function consRotationOf(
  rotations: ConsRotationTexts,
  cons: number,
  ran: number
): { text?: string; from?: number; pinnedBase?: boolean } {
  for (let k = cons; k >= 0; k--) {
    if (k === ran) return {}
    const own = rotations[k]?.trim()
    if (!own) continue
    if (own === KEEP_BASE_ROTATION) return { from: k, pinnedBase: true }
    return { text: own, from: k }
  }
  return {}
}

/**
 * A rotation written for a combination of constellations (several members raised at once: Flins
 * C2 with Danica C1 plays differently from either alone)
 */
export interface ComboRotation {
  /** the members raised and to which constellation (at least two) */
  cons: Partial<Record<CharacterKey, number>>
  text: string
}
export function readComboRotations(
  database: ArtCharDatabase,
  teamId: string,
  scope: ConsRotationScope = 'kqm'
): ComboRotation[] {
  try {
    const saved = JSON.parse(
      database.teams.getRotationField(
        rotationDocId(teamId, scope),
        'CombinationRotations'
      ) ?? '[]'
    )
    return Array.isArray(saved)
      ? saved.filter(
          (x): x is ComboRotation =>
            !!x &&
            typeof x === 'object' &&
            typeof x.text === 'string' &&
            !!x.cons &&
            typeof x.cons === 'object' &&
            !Array.isArray(x.cons)
        )
      : []
  } catch {
    return []
  }
}
export function writeComboRotations(
  database: ArtCharDatabase,
  teamId: string,
  combos: ComboRotation[],
  scope: ConsRotationScope = 'kqm'
) {
  database.teams.setRotationField(
    rotationDocId(teamId, scope),
    'CombinationRotations',
    combos.length ? JSON.stringify(combos) : null
  )
}
/** A combination's members raised above the run's constellations */
export const raisedOf = (
  combo: ComboRotation,
  base: Partial<Record<CharacterKey, number>>
) =>
  (Object.entries(combo.cons) as [CharacterKey, number][]).filter(
    ([k, c]) => c > (base[k] ?? 0)
  )
/**
 * The rotation written for a combination that the team's constellations include: every member it
 * raises at least that high (Flins C2 + Danica C1 also covers Flins C3 + Danica C1, as a
 * constellation's rotation carries to the higher ones), the one with the most constellations
 * first; none: undefined
 */
export function comboRotationOf(
  combos: readonly ComboRotation[],
  cons: Partial<Record<CharacterKey, number>>,
  base: Partial<Record<CharacterKey, number>>
) {
  let best: { text: string; size: number } | undefined
  for (const combo of combos) {
    const raised = raisedOf(combo, base)
    if (raised.length < 2 || !combo.text.trim()) continue
    if (!raised.every(([k, c]) => (cons[k] ?? base[k] ?? 0) >= c)) continue
    const size = raised.reduce((n, [k, c]) => n + c - (base[k] ?? 0), 0)
    if (!best || size > best.size) best = { text: combo.text.trim(), size }
  }
  return best?.text
}
