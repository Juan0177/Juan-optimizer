import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm, TeamOptLockedWeapon } from '@genshin-optimizer/gi/db'

/**
 * A member's locked weapons as they are edited: a team version's signature lock
 * (`TeamOptKqm.signature`, at its refinement) becomes one of them, and stops locking by itself
 */
function editedWeapons(
  settings: TeamOptKqm,
  characterKey: CharacterKey
): TeamOptLockedWeapon[] {
  const sigRefinement = settings.signature?.[characterKey]
  const sig = signatureWeapons[characterKey]
  if (!sigRefinement || !sig)
    return [...(settings.lockedWeapons?.[characterKey] ?? [])]
  const signature = { ...settings.signature }
  delete signature[characterKey]
  settings.signature = Object.keys(signature).length ? signature : undefined
  return [{ key: sig, refinement: sigRefinement }]
}

function saveWeapons(
  settings: TeamOptKqm,
  characterKey: CharacterKey,
  weapons: TeamOptLockedWeapon[]
) {
  const next = { ...settings.lockedWeapons }
  if (weapons.length) next[characterKey] = weapons
  else delete next[characterKey]
  settings.lockedWeapons = Object.keys(next).length ? next : undefined
}

/** Locks a member to one more weapon, or no longer to it */
export function toggleLockedWeapon(
  settings: TeamOptKqm,
  characterKey: CharacterKey,
  key: WeaponKey
) {
  const weapons = editedWeapons(settings, characterKey)
  saveWeapons(
    settings,
    characterKey,
    weapons.some((w) => w.key === key)
      ? weapons.filter((w) => w.key !== key)
      : [...weapons, { key }]
  )
}

/** A locked weapon's refinement, the member's own */
export function setLockedWeaponRefinement(
  settings: TeamOptKqm,
  characterKey: CharacterKey,
  key: WeaponKey,
  refinement: number
) {
  saveWeapons(
    settings,
    characterKey,
    editedWeapons(settings, characterKey).map((w) =>
      w.key === key ? { key, refinement } : w
    )
  )
}

/** Any weapon again: the search chooses from the list (a signature left out, 0, stays out) */
export function clearLockedWeapons(
  settings: TeamOptKqm,
  characterKey: CharacterKey
) {
  editedWeapons(settings, characterKey)
  saveWeapons(settings, characterKey, [])
}

function saveSets(
  settings: TeamOptKqm,
  characterKey: CharacterKey,
  sets: ArtifactSetKey[]
) {
  const next = { ...settings.lockedSets }
  if (sets.length) next[characterKey] = sets
  else delete next[characterKey]
  settings.lockedSets = Object.keys(next).length ? next : undefined
}

/** Locks a member to one more artifact set, or no longer to it */
export function toggleLockedSet(
  settings: TeamOptKqm,
  characterKey: CharacterKey,
  key: ArtifactSetKey
) {
  const sets = settings.lockedSets?.[characterKey] ?? []
  saveSets(
    settings,
    characterKey,
    sets.includes(key) ? sets.filter((k) => k !== key) : [...sets, key]
  )
}

/** Any set again: the search chooses from the list */
export function clearLockedSets(
  settings: TeamOptKqm,
  characterKey: CharacterKey
) {
  saveSets(settings, characterKey, [])
}
