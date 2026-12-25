// juanlab: find the best teams, a team of the top 5

import { Fold } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { Box, Button, Skeleton, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull } from '../format'
import { MemberAvatar } from '../MemberAvatar'
import { ease, riseInSx } from '../motion'
import { hairline, numSx, tokens, type } from '../ui'
import { BestTeamDetails } from './BestTeamDetails'
import { characterName, OneLineName } from './characterName'
import { Mark, RotationMark, Warnings } from './RowMarks'
import type { SaveRow } from './SaveButton'
import { SaveButton } from './SaveButton'
import { SourceChip } from './SourceChip'
import type { BestTeamRow } from './searchRows'

/** As tall as a row while the search runs, so that the list keeps its height as they come */
const ROW = { xs: 192, sm: 101 }

const rowSx = {
  '& + &': { borderTop: hairline },
  boxSizing: 'border-box',
  minHeight: ROW,
  px: { xs: 1.25, sm: 1.5 },
  py: 1.25,
  display: 'grid',
  columnGap: 1.5,
  rowGap: 1,
  gridTemplateColumns: {
    xs: '20px minmax(0, 1fr)',
    sm: '20px minmax(0, 1fr) 120px',
  },
  gridTemplateAreas: {
    xs: '"place figures" "members members" "marks marks"',
    sm: '"place members figures" ". marks marks"',
  },
} as const

export function RowSkeleton() {
  return (
    <Box
      aria-hidden
      sx={{
        '& + &, li + &': { borderTop: hairline },
        boxSizing: 'border-box',
        height: ROW,
        px: { xs: 1.25, sm: 1.5 },
        py: 1.25,
      }}
    >
      <Skeleton variant="rounded" height="100%" />
    </Box>
  )
}

export function BestTeamRowItem({
  row,
  place,
  best,
  openTeamId,
  running,
  changed,
  current,
  onSave,
  savedAs,
  onOpenTeam,
}: {
  row: BestTeamRow
  /** Absent: it is not known */
  place?: number
  /** The first, to compare with */
  best: BestTeamRow
  openTeamId: string
  /** The search goes on: its place may change */
  running: boolean
  /** The builds it was made from are no longer the same */
  changed: boolean
  /** It is still the open team */
  current: boolean
  onSave?: SaveRow
  savedAs?: (row: BestTeamRow) => string | undefined
  onOpenTeam?: (teamId: string) => void
}) {
  const { t, i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const [open, setOpen] = useState(false)
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  return (
    <Box component="li" sx={{ ...rowSx, ...riseInSx() }}>
      <Typography
        sx={{
          gridArea: 'place',
          ...type.stat,
          lineHeight: '26px',
          color: 'text.secondary',
        }}
      >
        {place}
      </Typography>
      <Box
        sx={{
          gridArea: 'members',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: { xs: 0.5, sm: 1 },
        }}
      >
        {row.members.map((k) => (
          <Member
            key={k}
            characterKey={k}
            name={nameOf(k)}
            row={row}
            changed={changed}
          />
        ))}
      </Box>
      <Box
        sx={{
          gridArea: 'figures',
          display: 'flex',
          flexDirection: { xs: 'row', sm: 'column' },
          alignItems: { xs: 'baseline', sm: 'flex-end' },
          justifyContent: { xs: 'flex-end', sm: 'flex-start' },
          columnGap: 1.25,
          whiteSpace: 'nowrap',
          ...numSx,
        }}
      >
        <Typography sx={type.stat}>
          <span>{formatRateFull(row.dps, undefined, i18n.language)}</span>
          <Box component="span" sx={{ ...type.label, ml: 0.5 }}>
            DPS
          </Box>
        </Typography>
        {/* (one short of Energy Recharge ranks last whatever its DPS: no gap to one that is not) */}
        {row !== best && (!row.erShort.length || !!best.erShort.length) && (
          <Typography sx={{ ...type.label, order: { xs: -1, sm: 0 } }}>
            {formatGain(row.dps / best.dps - 1, i18n.language)}
          </Typography>
        )}
      </Box>
      <Box
        sx={{
          gridArea: 'marks',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 0.75,
          minWidth: 0,
        }}
      >
        {/* (running: one line, as rows still move and grow under the pointer) */}
        <Box
          sx={
            running
              ? {
                  display: 'flex',
                  gap: 0.75,
                  height: 22,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  flex: { xs: '1 0 100%', sm: '1 1 0' },
                  minWidth: 0,
                }
              : { display: 'contents' }
          }
        >
          <RotationMark row={row} nameOf={nameOf} />
          {current && <Mark tone="current">{t('bestTeams.current')}</Mark>}
          <Warnings row={row} nameOf={nameOf} short={running} />
        </Box>
        <Box
          sx={{
            ml: 'auto',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: 0.75,
          }}
        >
          {onSave && (
            <SaveButton
              row={row}
              changed={changed}
              onSave={onSave}
              savedAs={savedAs}
              onOpenTeam={onOpenTeam}
            />
          )}
          <Button
            size="small"
            color="inherit"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            endIcon={
              <ExpandMoreIcon
                sx={{
                  transition: `transform .24s ${ease.spring}`,
                  transform: open ? 'rotate(180deg)' : 'none',
                }}
              />
            }
          >
            {t('bestTeams.details')}
          </Button>
        </Box>
      </Box>
      <Fold
        in={open}
        unmountOnExit
        loading={<Skeleton variant="rounded" height={160} />}
        sx={{ gridColumn: { xs: '1 / -1', sm: '2 / -1' }, minWidth: 0 }}
      >
        {running && (
          <Box sx={{ display: 'grid', gap: 0.5, pb: 0.75 }}>
            <Warnings row={row} nameOf={nameOf} />
          </Box>
        )}
        <BestTeamDetails row={row} openTeamId={openTeamId} changed={changed} />
      </Fold>
    </Box>
  )
}

/** Beside the name; on a phone, where the name needs the room, on the portrait's corner */
const constellationSx = {
  flexShrink: 0,
  fontSize: { xs: 10.5, sm: 12 },
  fontWeight: 700,
  lineHeight: { xs: '15px', sm: 'inherit' },
  color: 'primary.main',
  ...numSx,
  position: { xs: 'absolute', sm: 'static' },
  top: 21,
  left: 'calc(50% + 6px)',
  ml: { xs: 0, sm: 0.75 },
  px: { xs: 0.5, sm: 0 },
  borderRadius: 0.75,
  bgcolor: { xs: tokens.raised, sm: 'transparent' },
} as const

/** A portrait, the name with its constellation, and whether the build is real */
export function Member({
  characterKey,
  name,
  row,
  changed,
}: {
  characterKey: CharacterKey
  name: string
  row: BestTeamRow
  changed: boolean
}) {
  const { t } = useTranslation('juanlab')
  const source = row.sources[characterKey]
  const constellation = row.result.constellations[characterKey]
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: 'center',
        gap: { xs: 0.375, sm: 0.875 },
        minWidth: 0,
      }}
    >
      <MemberAvatar characterKey={characterKey} size={34} />
      <Box
        sx={{
          minWidth: 0,
          maxWidth: '100%',
          textAlign: { xs: 'center', sm: 'left' },
        }}
      >
        <Typography
          component="div"
          sx={{
            display: 'flex',
            justifyContent: { xs: 'center', sm: 'flex-start' },
            fontSize: { xs: 12, sm: 13.5 },
            fontWeight: 600,
            lineHeight: 1.35,
          }}
        >
          <OneLineName characterKey={characterKey} name={name} />
          {constellation !== undefined && (
            <Box
              component="span"
              title={`${t('bestTeams.constellation')} ${constellation}`}
              sx={constellationSx}
            >
              {`C${constellation}`}
            </Box>
          )}
        </Typography>
        {source && (
          <SourceChip
            own={source.kind === 'own'}
            saved={source.kind === 'own' && source.from === 'tc'}
            made={
              source.kind === 'own' && source.from === 'free' ? true : undefined
            }
            changed={changed}
            rolls={source.kind === 'tc' ? source : undefined}
          />
        )}
      </Box>
    </Box>
  )
}
