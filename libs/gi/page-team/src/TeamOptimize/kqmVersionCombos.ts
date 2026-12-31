import { kqmMemberConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  mainPartSuggestions,
  memberSteps,
  supportPart,
  supportPartSuggestions,
} from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type {
  VersionRotation,
  VersionSwap,
} from '@genshin-optimizer/gi/team-play'
import {
  busiestMember,
  comboIdentityKey,
  memberSetKey,
} from '@genshin-optimizer/gi/team-play'
import type { i18n } from 'i18next'
import {
  signatureOf,
  versionRoot,
  versionRotation,
  versionsOf,
} from './kqmVersions'
import { memberNamesOf } from './memberNames'
import { kqmRotationId, writtenRotationOf } from './rotationStore'

/** Member-set keys already present in the family (original + all existing versions) */
export function existingFamilyMemberSets(
  database: ArtCharDatabase,
  teamId: string
): Set<string> {
  const rootId = versionRoot(database, teamId)
  const out = new Set<string>()
  for (const id of [rootId, ...versionsOf(database, rootId)]) {
    const keys = teamOptMembers(database, id).map((m) => m.characterKey)
    if (keys.length) out.add(memberSetKey(keys))
  }
  return out
}

/** Effective member + constellation + signature keys already present in the family */
export function existingFamilyComboKeys(
  database: ArtCharDatabase,
  teamId: string
): Set<string> {
  const rootId = versionRoot(database, teamId)
  const rootKqm = database.teams.get(rootId)?.teamOpt?.kqm
  const out = new Set<string>()
  for (const id of [rootId, ...versionsOf(database, rootId)]) {
    const keys = teamOptMembers(database, id).map((m) => m.characterKey)
    if (!keys.length) continue
    const ownCons = database.teams.get(id)?.versionCons ?? {}
    const ownSig = signatureOf(database, id, keys)
    out.add(
      comboIdentityKey(
        keys,
        (k) => ownCons[k] ?? kqmMemberConstellation(k, rootKqm),
        (k) => ownSig[k]
      )
    )
  }
  return out
}

/** The original team's main DPS, as `busiestMember` reads its KQM rotation */
export const comboMainMember = (
  database: ArtCharDatabase,
  rootId: string,
  { i18n, gender }: { i18n: i18n; gender: GenderKey }
): CharacterKey | undefined =>
  busiestMember(
    writtenRotationOf(database, kqmRotationId(rootId)).text,
    memberNamesOf(teamOptMembers(database, rootId), i18n, gender)
  )

/**
 * Learns each non-original character's most recently written step from existing versions of this
 * family so newly generated combinations reuse the user's preferred actions automatically.
 */
export function familyPartHints(
  database: ArtCharDatabase,
  rootId: string,
  names: { i18n: i18n; gender: GenderKey }
): Partial<Record<CharacterKey, string>> {
  const hints: Partial<Record<CharacterKey, string>> = {}
  const versionIds = versionsOf(database, rootId)
  // newest first so the user's most recent edit wins
  for (let i = versionIds.length - 1; i >= 0; i--) {
    const id = versionIds[i]
    const members = teamOptMembers(database, id).map((m) => m.characterKey)
    const { text } = writtenRotationOf(database, kqmRotationId(id))
    if (!text.trim() || !members.length) continue
    const memberNames = memberNamesOf(
      members.map((characterKey) => ({ characterKey })),
      names.i18n,
      names.gender
    )
    for (const k of members) {
      if (hints[k]) continue
      const steps = memberSteps(text, memberNames, k)
      if (steps[0]?.trim()) hints[k] = steps[0].trim()
    }
  }
  return hints
}

/**
 * Ordered 1-click rotation part suggestions for an added pool character: any step learned from
 * existing family versions first, then template support parts (and main-DPS parts if the original
 * main DPS is unlocked so this character could serve as main DPS).
 */
export function characterPartSuggestions(
  characterKey: CharacterKey,
  {
    familyHint,
    includeMain = false,
  }: { familyHint?: string; includeMain?: boolean } = {}
): string[] {
  const out: string[] = []
  const add = (part?: string) => {
    const trimmed = part?.trim()
    if (trimmed && !out.includes(trimmed)) out.push(trimmed)
  }
  add(familyHint)
  for (const p of supportPartSuggestions(characterKey, 4)) add(p)
  if (includeMain) for (const p of mainPartSuggestions(characterKey, 2)) add(p)
  return out.slice(0, 6)
}

/**
 * A combination's rotation, from the original's: each one swapped in plays its steps
 * (`partOverrides`) where the one it replaces did, the original main DPS's replacement its own main
 * part unless its steps were written by hand (`userEditedParts`)
 */
export function comboAutoRotation(
  database: ArtCharDatabase,
  rootId: string,
  swaps: readonly VersionSwap[],
  names: { i18n: i18n; gender: GenderKey },
  {
    partOverrides = {},
    userEditedParts = new Set<CharacterKey>(),
    mainDps,
  }: {
    partOverrides?: Partial<Record<CharacterKey, string>>
    userEditedParts?: ReadonlySet<CharacterKey>
    mainDps?: CharacterKey
  } = {}
): VersionRotation {
  const mainSwap = swaps.find((s) => s.from === mainDps)
  const parts = { ...partOverrides }
  if (mainSwap && !userEditedParts.has(mainSwap.to)) delete parts[mainSwap.to]
  return versionRotation(database, rootId, swaps, names, parts)
}

/** Helper to default part for a newly added character in the combinations pool */
export function defaultComboPart(
  characterKey: CharacterKey,
  familyHint?: string
): string {
  return familyHint?.trim() || supportPart(characterKey)
}
