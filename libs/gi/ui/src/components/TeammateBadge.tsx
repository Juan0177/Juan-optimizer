import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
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
          left: 12,
          right: 4,
          bottom: 4,
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          height: 34,
          px: 1,
          borderBottomLeftRadius: 8,
          borderBottomRightRadius: 8,
          fontSize: 12,
          fontWeight: 650,
          color: theme.palette.warning.contrastText,
          bgcolor: alpha(theme.palette.warning.main, 0.92),
          pointerEvents: 'auto',
          '& img': { width: 20, height: 20 },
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
          {t('teammateBadge.label', 'In this team:')}{' '}
          <CharacterName characterKey={characterKey} gender={gender} />
        </Box>
      </Box>
    </Tooltip>
  )
}
