import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { MoveGrip } from '@genshin-optimizer/gi/ui'
import type { ButtonBaseProps } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { memberName } from '../TeamOptimize/ui'

/** Moves a member in its team: dragged, or with the arrow keys (`useMemberDrag`'s `gripProps`) */
export function MemberGrip({
  characterKey,
  ...props
}: { characterKey: CharacterKey } & ButtonBaseProps) {
  const { t } = useTranslation(['page_teams', 'charNames_gen'])
  const { gender } = useDBMeta()
  return (
    <MoveGrip
      {...props}
      label={t('page_teams:card.move', {
        defaultValue: 'Move {{name}}',
        name: memberName(t as unknown as TFunction, characterKey, gender),
      })}
      sx={{ width: 24, ml: -0.75, mr: -0.75 }}
    />
  )
}
