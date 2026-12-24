// juanlab: find the best teams, the on-field main and the buttons that replace the characters
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterSingleSelectionModal } from '@genshin-optimizer/gi/ui'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import { Box, Button, ButtonBase, Skeleton } from '@mui/material'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from '../MemberAvatar'
import { controlSx, focusSx } from '../ui'
import { characterName } from './characterName'
import { Field } from './DialogParts'
import type { useChoice } from './useChoice'

/** The on-field main and what its build gives */
export function MainField({
  chosen,
  disabled,
}: {
  chosen: ReturnType<typeof useChoice>
  disabled: boolean
}) {
  const { t } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const [picking, setPicking] = useState(false)
  const { main, choice, mainRolls, mainBuild } = chosen
  const label = t('bestTeams.onField')
  const note = () => {
    if (!choice) return <Skeleton width={190} />
    if (!mainRolls)
      return t(mainBuild ? 'bestTeams.mainNoRolls' : 'bestTeams.mainUnbuilt')
    const { rolls: n, raw, clamped } = mainRolls
    return clamped
      ? t('bestTeams.mainRollsClamped', { n, raw: Math.round(raw) })
      : t(
          mainBuild === 'team'
            ? 'bestTeams.mainRollsTeam'
            : 'bestTeams.mainRolls',
          { n }
        )
  }
  return (
    <Field label={label} note={note()}>
      {main ? (
        <ButtonBase
          disabled={disabled}
          onClick={() => setPicking(true)}
          aria-haspopup="dialog"
          aria-label={`${label}: ${characterName(t, main, gender)}`}
          sx={[
            controlSx,
            focusSx,
            {
              width: '100%',
              height: 40,
              px: 1,
              gap: 1,
              justifyContent: 'flex-start',
              fontFamily: 'inherit',
              fontSize: 14,
              fontWeight: 600,
              '&.Mui-disabled': { opacity: 0.6 },
            },
          ]}
        >
          <MemberAvatar characterKey={main} size={28} />
          {characterName(t, main, gender)}
          <KeyboardArrowDownRoundedIcon
            sx={{ ml: 'auto', fontSize: 20, color: 'text.secondary' }}
          />
        </ButtonBase>
      ) : (
        <Skeleton variant="rounded" height={40} />
      )}
      <Suspense fallback={null}>
        <CharacterSingleSelectionModal
          show={picking}
          onHide={() => setPicking(false)}
          onSelect={(key) => {
            setPicking(false)
            chosen.setMain(key)
          }}
          teamKeys={main ? [main] : []}
        />
      </Suspense>
    </Field>
  )
}

/** Mine, All, None: they replace the choice */
export function PoolButtons({
  disabled,
  onChoose,
}: {
  disabled: boolean
  onChoose: ReturnType<typeof useChoice>['setPool']
}) {
  const { t } = useTranslation('juanlab')
  const button = (label: string, choose: () => void) => (
    <Button
      size="small"
      color="inherit"
      disabled={disabled}
      onClick={choose}
      sx={{ minWidth: 0, px: 1, color: 'text.secondary' }}
    >
      {label}
    </Button>
  )
  return (
    <Box sx={{ display: 'flex', gap: 0.25 }}>
      {button(t('bestTeams.mine'), () => onChoose('mine'))}
      {button(t('bestTeams.all'), () => onChoose('all'))}
      {button(t('bestTeams.none'), () => onChoose('none'))}
    </Box>
  )
}
