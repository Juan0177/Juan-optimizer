import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { CharacterName, CharIconSide } from './character'

/** On a piece in a swap list: the teammate whose build in this team uses it */
export function TeammateBadge({
  characterKey,
}: {
  characterKey: CharacterKey
}) {
  const { t } = useTranslation('ui')
  const { gender } = useDBMeta()
  return (
    <Tooltip
      arrow
      title={t(
        'teammateBadge.tip',
        'A teammate’s build in this team uses it: one character can wear it'
      )}
    >
      <Box
        sx={(theme) => ({
          // (over the card's own owner line, which it says more of)
          position: 'absolute',
          left: 6,
          right: 6,
          bottom: 6,
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          height: 30,
          px: 1,
          borderRadius: '8px',
          fontSize: 12.5,
          fontWeight: 600,
          color: 'text.primary',
          bgcolor: giTokens.panelRaised,
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.5)}`,
          pointerEvents: 'auto',
          '&& img': { width: 24, height: 24, m: 0, mt: '-4px' },
        })}
      >
        <CharIconSide characterKey={characterKey} />
        <Box
          component="span"
          sx={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <Box component="span" sx={{ color: 'warning.main' }}>
            {t('teammateBadge.label', 'In this team:')}
          </Box>{' '}
          <CharacterName characterKey={characterKey} gender={gender} />
        </Box>
      </Box>
    </Tooltip>
  )
}
