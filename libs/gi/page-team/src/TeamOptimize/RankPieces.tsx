import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { ArtifactCardPico } from '@genshin-optimizer/gi/ui'
import {
  alpha,
  Box,
  IconButton,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mainStatCaption } from './format'
import { NewDot } from './memberBadges'
import { pieceCaptionSx } from './ui'

type Build = Partial<Record<ArtifactSlotKey, string | undefined>>

/**
 * A ranking row's artifacts, shown without picking the row: its five pieces under the button, each
 * one the build shown now does not have ringed as the result cards ring a new piece
 */
export function RankPiecesButton({
  pieces,
  shown,
}: {
  pieces: Build
  /** The member's build as the page shows it now */
  shown?: Build
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const titleId = useId()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const label = t('teamOpt.inspect.viewPieces', 'Its artifacts')
  const shownIds = new Set(Object.values(shown ?? {}).filter(Boolean))
  const isNew = (id: string | undefined) => !!id && !!shown && !shownIds.has(id)
  const anyNew = allArtifactSlotKeys.some((slotKey) => isNew(pieces[slotKey]))
  return (
    <>
      <Tooltip arrow title={label}>
        <IconButton
          size="small"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{
            width: 30,
            height: 30,
            color: anchor ? 'text.primary' : 'text.secondary',
            bgcolor: anchor ? alpha(giTokens.parchment, 0.08) : undefined,
            '&:hover': {
              color: 'text.primary',
              bgcolor: alpha(giTokens.parchment, 0.08),
            },
          }}
        >
          <FlowerIcon sx={{ fontSize: 17 }} />
        </IconButton>
      </Tooltip>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-labelledby': titleId,
            sx: {
              mt: 0.5,
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: giTokens.panelRaised,
              backgroundImage: 'none',
              boxShadow: `0 18px 44px -12px rgba(0, 0, 0, .7), inset 0 0 0 1px ${giTokens.hairlineStrong}`,
            },
          },
        }}
      >
        <Typography
          id={titleId}
          sx={{
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '0.02em',
            color: 'text.secondary',
            mb: 1,
          }}
        >
          {label}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 58px)',
            gap: 0.75,
          }}
        >
          {allArtifactSlotKeys.map((slotKey) => {
            const id = pieces[slotKey]
            const artifact = id ? database.arts.get(id) : undefined
            const ringed = isNew(id)
            return (
              <Box key={slotKey} sx={{ minWidth: 0 }}>
                <Box
                  sx={{
                    position: 'relative',
                    borderRadius: 1.5,
                    overflow: 'hidden',
                    boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.08)}`,
                    outline: ringed
                      ? `2px solid ${giTokens.signal}`
                      : undefined,
                    outlineOffset: 1,
                  }}
                >
                  {ringed && <NewDot />}
                  <ArtifactCardPico
                    artifactObj={artifact}
                    slotKey={slotKey}
                    hideMaxLevel
                    hideMainStat
                  />
                </Box>
                {artifact && (
                  <Typography noWrap sx={pieceCaptionSx}>
                    {mainStatCaption(artifact.mainStatKey, t)}
                  </Typography>
                )}
              </Box>
            )
          })}
        </Box>
        {anyNew && (
          <Typography
            sx={{
              mt: 1,
              fontSize: 11.5,
              color: 'text.secondary',
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
            }}
          >
            <Box
              component="span"
              aria-hidden
              sx={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                bgcolor: giTokens.signal,
                flexShrink: 0,
              }}
            />
            {t('teamOpt.inspect.piecesNew', 'Not in the build shown now')}
          </Typography>
        )}
      </Popover>
    </>
  )
}
