import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BuildTc, DirectStats } from '@genshin-optimizer/gi/db'
import {
  type EnkaShowcase,
  enkaAvatarCharacterKey,
  enkaFightStats,
  enkaToGood,
} from '@genshin-optimizer/gi/good'

export function directStatsSets(
  counts: Partial<Record<ArtifactSetKey, number>>
): BuildTc['artifact']['sets'] {
  return Object.fromEntries(
    Object.entries(counts).flatMap<[ArtifactSetKey, 1 | 2 | 4]>(
      ([key, count]) => {
        if (count >= 2) return [[key, count >= 4 ? 4 : 2]]
        return key.startsWith('PrayersFor') ? [[key, 1]] : []
      }
    )
  )
}

export interface EnkaStatDraft {
  totals: DirectStats['totals']
  character: NonNullable<BuildTc['character']>
  weapon: BuildTc['weapon']
  sets: BuildTc['artifact']['sets']
  incompleteSets: boolean
}

export function enkaStatDraft(
  showcase: EnkaShowcase,
  characterKey: CharacterKey
):
  | EnkaStatDraft
  | { error: 'missingCharacter' | 'missingStats' | 'missingWeapon' } {
  const avatar = showcase.avatarInfoList?.find(
    (avatar) => avatar && enkaAvatarCharacterKey(avatar) === characterKey
  )
  if (!avatar) return { error: 'missingCharacter' }
  const totals = enkaFightStats(avatar)
  if (totals.hp === undefined || totals.atk === undefined)
    return { error: 'missingStats' }
  const { good, skipped } = enkaToGood({ avatarInfoList: [avatar] })
  const character = good.characters?.[0]
  const weapon = good.weapons?.[0]
  if (!character || !weapon) return { error: 'missingWeapon' }

  const sets: Partial<Record<ArtifactSetKey, number>> = {}
  for (const { setKey } of good.artifacts ?? [])
    sets[setKey] = (sets[setKey] ?? 0) + 1
  const { level, ascension, constellation, talent } = character
  return {
    totals,
    character: { level, ascension, constellation, talent },
    weapon: {
      key: weapon.key,
      level: weapon.level,
      ascension: weapon.ascension,
      refinement: weapon.refinement,
    },
    sets: directStatsSets(sets),
    incompleteSets: skipped.some(({ item }) => item === 'artifact'),
  }
}

export function enkaTeamStatDrafts(
  showcase: EnkaShowcase,
  members: readonly { teamCharId: string; characterKey: CharacterKey }[]
) {
  return members.map(({ teamCharId, characterKey }) => ({
    teamCharId,
    characterKey,
    result: enkaStatDraft(showcase, characterKey),
  }))
}

export type EnkaTeamStatDrafts = ReturnType<typeof enkaTeamStatDrafts>
