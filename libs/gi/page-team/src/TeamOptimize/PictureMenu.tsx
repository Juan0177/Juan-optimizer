import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded'
import type { SxProps, Theme } from '@mui/material'
import { Box, MenuItem, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { tokens } from './ui'

export const menuItemSx: SxProps<Theme> = {
  gap: 1.5,
  py: 1,
  alignItems: 'flex-start',
  fontSize: 13.5,
  fontWeight: 600,
  '& > svg': { fontSize: 18, mt: '1px', color: 'text.secondary' },
}
export const menuHintSx: SxProps<Theme> = {
  display: 'block',
  fontSize: 12,
  fontWeight: 450,
  color: 'text.secondary',
  mt: 0.125,
}
export const menuPaperSx: SxProps<Theme> = {
  mt: 0.75,
  minWidth: 220,
  borderRadius: tokens.radius.inset,
  bgcolor: tokens.raised,
  border: `1px solid ${tokens.hairlineStrong}`,
  boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
}

export type PictureKind = 'sheet' | 'card'

/** A menu's two pictures of a team's builds */
export function PictureMenuItems({
  onPick,
  cardHint,
}: {
  onPick: (kind: PictureKind) => void
  /** What its card is of, when not a result */
  cardHint?: string
}) {
  const { t } = useTranslation('page_team')
  return (
    <>
      <MenuItem onClick={() => onPick('sheet')} sx={menuItemSx}>
        <ViewListRoundedIcon />
        <Box>
          {t('teamOpt.sheet.pictureTitle', 'Team sheet')}
          <Typography component="span" sx={menuHintSx}>
            {t(
              'teamOpt.sheet.menuHint',
              'A picture with the builds and rotation'
            )}
          </Typography>
        </Box>
      </MenuItem>
      <MenuItem onClick={() => onPick('card')} sx={menuItemSx}>
        <ImageOutlinedIcon />
        <Box>
          {t('teamOpt.card.button', 'Team card')}
          <Typography component="span" sx={menuHintSx}>
            {cardHint ?? t('teamOpt.card.menuHint', 'A picture of this result')}
          </Typography>
        </Box>
      </MenuItem>
    </>
  )
}
