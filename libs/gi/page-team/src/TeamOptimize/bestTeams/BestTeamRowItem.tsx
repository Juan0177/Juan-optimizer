// juanlab: find the best teams, a team of the top 3
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import {
  Box,
  Button,
  Collapse,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull } from '../format'
import { MemberAvatar } from '../MemberAvatar'
import { DrawnCheck, ease, riseInSx } from '../motion'
import { hairline, numSx, type } from '../ui'
import { BestTeamDetails } from './BestTeamDetails'
import { characterName, OneLineName } from './characterName'
import { Mark, RotationMark, Warnings } from './RowMarks'
import { SourceChip } from './SourceChip'
import type { BestTeamRow } from './searchRows'

type Save = (row: BestTeamRow) => void | Promise<void>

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
  onSave,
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
  onSave?: Save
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
        {row !== best && (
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
          {row.current && <Mark tone="current">{t('bestTeams.current')}</Mark>}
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
          {onSave && <SaveButton row={row} changed={changed} onSave={onSave} />}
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
      <Collapse
        in={open}
        timeout={180}
        unmountOnExit
        sx={{ gridColumn: { xs: '1 / -1', sm: '2 / -1' }, minWidth: 0 }}
      >
        {/* (its own Suspense: names loading must not remount the measuring Collapse) */}
        <Suspense fallback={<Skeleton variant="rounded" height={160} />}>
          {running && (
            <Box sx={{ display: 'grid', gap: 0.5, pb: 0.75 }}>
              <Warnings row={row} nameOf={nameOf} />
            </Box>
          )}
          <BestTeamDetails
            row={row}
            openTeamId={openTeamId}
            changed={changed}
          />
        </Suspense>
      </Collapse>
    </Box>
  )
}

/** A portrait, the name, and whether the build is real */
function Member({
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
  const source = row.sources[characterKey]
  return (
    <Box
      sx={{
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
        </Typography>
        {source && (
          <SourceChip
            own={source.kind === 'own'}
            changed={changed}
            rolls={source.kind === 'tc' ? source : undefined}
          />
        )}
      </Box>
    </Box>
  )
}

/** Saves the row as a team: once, unless it fails; never with builds that are not its own any more */
function SaveButton({
  row,
  changed,
  onSave,
}: {
  row: BestTeamRow
  changed: boolean
  onSave: Save
}) {
  const { t } = useTranslation('juanlab')
  const [state, setState] = useState<'saving' | 'saved' | 'failed'>()
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])
  const save = async () => {
    setState('saving')
    let next: 'saved' | 'failed' = 'saved'
    try {
      await onSave(row)
    } catch (e) {
      console.error(e)
      next = 'failed'
    }
    if (!gone.current) setState(next)
  }
  return (
    <>
      {state === 'failed' && (
        <Typography
          role="alert"
          sx={{ ...type.label, color: 'error.main', alignSelf: 'center' }}
        >
          {t('bestTeams.saveFailed')}
        </Typography>
      )}
      <Tooltip arrow title={changed ? t('bestTeams.saveStale') : ''}>
        <span>
          <Button
            size="small"
            variant="contained"
            color="secondary"
            disabled={changed || state === 'saving' || state === 'saved'}
            startIcon={state === 'saved' ? <DrawnCheck /> : undefined}
            onClick={save}
          >
            {t('bestTeams.save')}
          </Button>
        </span>
      </Tooltip>
    </>
  )
}
