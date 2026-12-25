import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { memberCharacter } from '@genshin-optimizer/engine/team'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'
import type { SxProps, Theme } from '@mui/material'
import { alpha, ButtonBase, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'
import {
  ConsBadge,
  LevelBadge,
  memberLevel,
  TalentBadge,
} from '../TeamOptimize/memberBadges'
import { focusSx, quickSx } from '../TeamOptimize/ui'

/** Level, constellation and talents: they open their editor */
export function MemberBadges({
  member,
  data,
  onClick,
  onNear,
  label: given,
  editing,
  disabled,
  sx,
}: {
  member: TeamOptMember
  data: UIData | undefined
  onClick: () => void
  /** The pointer or the focus has come to them: a click may follow */
  onNear?: () => void
  /** What a click opens (its levels, if not said) */
  label?: string
  /** Their editor is open: no tooltip over it */
  editing?: boolean
  disabled?: boolean
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const level = memberLevel(database, member)
  const constellation = memberCharacter(database, member)?.constellation
  const talents =
    data &&
    (['auto', 'skill', 'burst'] as const).map((talent) => ({
      talent,
      level: data.get(input.total[talent]).value,
      boosted: !!data.get(input.total[`${talent}Boost`]).value,
    }))
  const label =
    given ??
    t('teamPage.editCharacter', 'Edit level, constellation and talents')
  return (
    <Tooltip arrow title={disabled || editing ? '' : label}>
      <ButtonBase
        onClick={(e) => {
          e.stopPropagation()
          onClick()
        }}
        onPointerEnter={onNear}
        onFocus={onNear}
        disabled={disabled}
        aria-label={label}
        sx={[
          {
            flexWrap: 'wrap',
            justifyContent: 'flex-start',
            columnGap: 0.625,
            rowGap: 0.5,
            mt: 0.625,
            minHeight: 24,
            borderRadius: 1,
            ...quickSx,
            ...focusSx,
            '&:hover': { filter: 'brightness(1.2)' },
            // (they stand on the character's art)
            '& > .m-badge': {
              display: 'inline-flex',
              borderRadius: 999,
              bgcolor: alpha(giTokens.ink, 0.6),
            },
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {level && (
          <span className="m-badge">
            <LevelBadge
              level={level.level}
              prefix={t('teamOpt.result.levelShort', 'Lv.')}
            />
          </span>
        )}
        {constellation !== undefined && (
          <span className="m-badge">
            <ConsBadge value={constellation} />
          </span>
        )}
        {talents && (
          <span className="m-badge member-talents">
            <TalentBadge levels={talents} />
          </span>
        )}
      </ButtonBase>
    </Tooltip>
  )
}
