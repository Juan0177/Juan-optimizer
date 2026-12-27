import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import CloseIcon from '@mui/icons-material/Close'
import {
  alpha,
  Box,
  ButtonBase,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { focusSx, hairline, memberName, quickSx, tokens, type } from './ui'

/** A member of the original in the New variant window: pressed, another takes its place */
export function VersionMemberTile({
  original,
  member,
  isFixed,
  disabled,
  onSwap,
  onKeep,
  children,
}: {
  original: CharacterKey
  /** Who is in its place now */
  member: CharacterKey
  /** It can't be swapped here */
  isFixed: boolean
  disabled: boolean
  onSwap: () => void
  onKeep: () => void
  /** Its options, under it */
  children: ReactNode
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const isSwapped = member !== original
  return (
    <Box sx={{ position: 'relative' }}>
      <Tooltip
        arrow
        title={
          isFixed
            ? t(
                'page_team:teamOpt.versions.swapByDuplicate',
                'To swap a member, duplicate the variant'
              )
            : ''
        }
      >
        <span>
          <ButtonBase
            disabled={disabled || isFixed}
            onClick={onSwap}
            sx={(theme) => ({
              ...focusSx,
              ...quickSx,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.5,
              p: 1.25,
              borderRadius: tokens.radius.inset,
              border: hairline,
              bgcolor: tokens.inset,
              '&:hover': { borderColor: tokens.hairlineStrong },
              ...(isSwapped && {
                borderColor: theme.palette.primary.main,
                bgcolor: alpha(theme.palette.primary.main, 0.08),
              }),
            })}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', height: 44 }}>
              <Box
                sx={{
                  lineHeight: 0,
                  ...(isSwapped && { opacity: 0.4, filter: 'grayscale(1)' }),
                }}
              >
                <MemberAvatar
                  characterKey={original}
                  size={isSwapped ? 28 : 44}
                />
              </Box>
              {isSwapped && (
                <>
                  <ArrowForwardIcon
                    sx={{ fontSize: 14, mx: 0.25, color: 'text.secondary' }}
                  />
                  <MemberAvatar characterKey={member} size={44} />
                </>
              )}
            </Box>
            <Typography
              noWrap
              sx={{
                ...type.body,
                fontSize: 13.5,
                fontWeight: 600,
                mt: 0.25,
                maxWidth: '100%',
              }}
            >
              {memberName(t, member, gender)}
            </Typography>
            <Typography
              noWrap
              sx={{ ...type.label, fontSize: 12, maxWidth: '100%' }}
            >
              {isSwapped
                ? t('page_team:teamOpt.versions.forMember', {
                    defaultValue: 'for {{name}}',
                    name: memberName(t, original, gender),
                  })
                : isFixed
                  ? ' '
                  : t('page_team:teamOpt.versions.swap', 'Swap')}
            </Typography>
          </ButtonBase>
        </span>
      </Tooltip>
      {isSwapped && !isFixed && (
        <IconButton
          size="small"
          disabled={disabled}
          aria-label={t(
            'page_team:teamOpt.versions.undoSwap',
            'Keep this member'
          )}
          onClick={onKeep}
          sx={{ position: 'absolute', top: 2, right: 2, p: 0.375 }}
        >
          <CloseIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 0.5,
          mt: 0.75,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
