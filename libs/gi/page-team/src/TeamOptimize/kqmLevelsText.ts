import {
  KQM_LEVEL,
  kqmLevels,
  kqmMemberLevel,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { levelText } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { kqmStandardText } from './KqmStandard'

/**
 * The members of `keys` built above level 90 ("Lv. 95: Fischl · Lv. 100: Furina"), one level for
 * all of them without their names; undefined with none
 */
export function kqmLevelsText(
  t: TFunction,
  kqm: TeamOptKqm | undefined,
  charName: (key: CharacterKey) => string,
  keys: readonly CharacterKey[]
): string | undefined {
  const groups = kqmLevels.flatMap((level) => {
    const at = keys.filter((k) => kqmMemberLevel(k, kqm) === level)
    return level !== KQM_LEVEL && at.length ? [{ level, at }] : []
  })
  if (groups[0]?.at.length === keys.length) return levelText(groups[0].level)
  return (
    groups
      .map(({ level, at }) =>
        t('page_team:teamOpt.kqm.levelNames', {
          defaultValue: '{{level}}: {{names}}',
          level: levelText(level),
          names: at.map(charName).join(', '),
        })
      )
      .join(' · ') || undefined
  )
}

/** What KQM builds are made at, in one line: the artifact standard, the talents, levels above 90 */
export function kqmStandardLine(
  t: TFunction,
  kqm: TeamOptKqm | undefined,
  keys: readonly CharacterKey[],
  charName: (key: CharacterKey) => string
): string {
  const talents = kqmTalentLevel(kqm)
  return [
    t('page_team:teamOpt.kqm.share.standardTalents', {
      defaultValue: '{{standard}} · Talents {{talents}}',
      standard: kqmStandardText(t, kqm, keys),
      talents: `${talents}/${talents}/${talents}`,
    }),
    kqmLevelsText(t, kqm, charName, keys),
  ]
    .filter(Boolean)
    .join(' · ')
}
