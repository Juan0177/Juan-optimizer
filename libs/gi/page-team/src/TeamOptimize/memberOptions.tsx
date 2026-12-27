import { weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import StarRoundedIcon from '@mui/icons-material/StarRounded'
import { useTranslation } from 'react-i18next'
import type { PillOption } from './OptionPill'
import { OptionPill } from './OptionPill'
import { memberName } from './ui'

const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6]

/** One value of an option, or several ticked */
type Choice<T> =
  | { value: T; onChange: (value: T) => void }
  | { values: readonly T[]; onToggle: (value: T) => void }

function asText<T>(choice: Choice<T>, from: (text: string) => T) {
  return 'values' in choice
    ? {
        values: choice.values.map(String),
        onToggle: (text: string) => choice.onToggle(from(text)),
      }
    : {
        value: `${choice.value}`,
        onChange: (text: string) => choice.onChange(from(text)),
      }
}

interface PillProps {
  characterKey: CharacterKey
  own: boolean
  disabled?: boolean
  small?: boolean
}

/** A member's constellation, or several to compare */
export function ConstellationPill({
  characterKey,
  usual,
  own,
  disabled,
  small,
  ...choice
}: PillProps & {
  /** The family's, marked in the menu */
  usual?: number
} & Choice<number>) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  return (
    <OptionPill
      {...asText(choice, Number)}
      options={CONSTELLATIONS.map((n) => ({
        value: `${n}`,
        label: `C${n}`,
        note:
          n === usual
            ? t('page_team:teamOpt.versions.defaultShort', 'default')
            : undefined,
      }))}
      own={own}
      disabled={disabled}
      small={small}
      label={t('page_team:teamOpt.versions.consOf', {
        defaultValue: 'Constellation of {{name}}',
        name: memberName(t, characterKey, gender),
      })}
      icon={small ? undefined : <StarRoundedIcon sx={{ fontSize: 15 }} />}
    />
  )
}

/**
 * A member's signature weapon, or several choices to compare: any weapon (undefined), without it
 * (0), or its refinement; nothing for one that has none
 */
export function SignaturePill({
  characterKey,
  own,
  disabled,
  small,
  ...choice
}: PillProps & Choice<number | undefined>) {
  const { t } = useTranslation([
    'page_team',
    'charNames_gen',
    'weaponNames_gen',
  ])
  const { gender } = useDBMeta()
  const weapon = signatureWeapons[characterKey]
  if (!weapon) return null
  const icon = weaponAsset(weapon as never, true)
  const options: PillOption[] = [
    {
      value: 'undefined',
      label: t('page_team:teamOpt.versions.sigAny', 'Any'),
      icon,
    },
    {
      value: '0',
      label: t('page_team:teamOpt.versions.sigNone', 'No sig'),
      icon,
      dim: true,
    },
    ...[1, 2, 3, 4, 5].map((r) => ({ value: `${r}`, label: `R${r}`, icon })),
  ]
  return (
    <OptionPill
      {...asText(choice, (text) =>
        text === 'undefined' ? undefined : Number(text)
      )}
      options={options}
      own={own}
      disabled={disabled}
      small={small}
      label={t('page_team:teamOpt.versions.sigOf', {
        defaultValue: 'Signature weapon of {{name}}',
        name: memberName(t, characterKey, gender),
      })}
      heading={t(`weaponNames_gen:${weapon}`)}
    />
  )
}
