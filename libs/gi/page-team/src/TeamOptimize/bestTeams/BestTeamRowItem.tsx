// juanlab: find the best teams, a team of the top 3
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  Box,
  Button,
  Collapse,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull } from '../format'
import { MemberAvatar } from '../MemberAvatar'
import { DrawnCheck, ease, riseInSx } from '../motion'
import { hairline, numSx, tokens, type } from '../ui'
import { BestTeamDetails } from './BestTeamDetails'
import { characterName, shortName } from './characterName'
import { energyFigures } from './energyText'
import { overCap } from './pendingFields'
import { SourceChip } from './SourceChip'
import type { BestTeamRow } from './searchRows'

type Save = (row: BestTeamRow) => void | Promise<void>

const rowSx = {
  '& + &': { borderTop: hairline },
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

/** As tall as a row with a one-line label, so that the list keeps its height as they come */
const ROW = { xs: 192, sm: 95 }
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
  onSave,
}: {
  row: BestTeamRow
  place: number
  /** The first, to compare with */
  best: BestTeamRow
  openTeamId: string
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
          <Member key={k} characterKey={k} name={nameOf(k)} row={row} />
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
        <RotationMark row={row} nameOf={nameOf} />
        {row.current && <Mark tone="current">{t('bestTeams.current')}</Mark>}
        {row.erShort.map((k) => {
          const energy = row.result.energyRecharge[k]
          return (
            <Mark key={k} tone="warning" icon={<WarningAmberRoundedIcon />}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 0.75 }}>
                <span>{t('bestTeams.erShort', { name: nameOf(k) })}</span>
                {energy && (
                  <Box component="span" sx={{ ...numSx, whiteSpace: 'nowrap' }}>
                    {t('bestTeams.er', energyFigures(energy, i18n.language))}
                  </Box>
                )}
              </Box>
            </Mark>
          )
        })}
        {!!overCap(row).length && (
          <Mark tone="warning" icon={<WarningAmberRoundedIcon />}>
            {t('bestTeams.overCap')}
          </Mark>
        )}
        <Box
          sx={{
            ml: 'auto',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: 0.75,
          }}
        >
          {onSave && <SaveButton row={row} onSave={onSave} />}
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
          <BestTeamDetails row={row} openTeamId={openTeamId} />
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
}: {
  characterKey: CharacterKey
  name: string
  row: BestTeamRow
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
          noWrap
          title={name}
          sx={{
            fontSize: { xs: 12, sm: 13.5 },
            fontWeight: 600,
            lineHeight: 1.35,
          }}
        >
          {shortName(name)}
        </Typography>
        {source && (
          <SourceChip
            own={source.kind === 'own'}
            rolls={source.kind === 'tc' ? source : undefined}
          />
        )}
      </Box>
    </Box>
  )
}

/** Whether its rotation was made for this team, or adapted from another's */
function RotationMark({
  row,
  nameOf,
}: {
  row: BestTeamRow
  nameOf: (k: CharacterKey) => string
}) {
  const { t } = useTranslation('juanlab')
  if (row.rotation.kind !== 'adapted')
    return (
      <Mark tone="plain" icon={<CheckRoundedIcon />}>
        {t('bestTeams.readyRotation')}
      </Mark>
    )
  return (
    <Tooltip
      arrow
      describeChild
      title={t('bestTeams.adaptedTip', {
        team: (row.rotation.adaptedFrom ?? []).map(nameOf).join(', '),
      })}
    >
      <span>
        <Mark tone="adapted" icon={<SwapHorizRoundedIcon />}>
          {t('bestTeams.adapted')}
        </Mark>
      </span>
    </Tooltip>
  )
}

/** Saves the row as a team: once, unless it fails */
function SaveButton({ row, onSave }: { row: BestTeamRow; onSave: Save }) {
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
      <Button
        size="small"
        variant="contained"
        color="secondary"
        disabled={state === 'saving' || state === 'saved'}
        startIcon={state === 'saved' ? <DrawnCheck /> : undefined}
        onClick={save}
      >
        {t('bestTeams.save')}
      </Button>
    </>
  )
}

/** A label. Only `warning` asks for something; `adapted` is dashed, as what is generated */
export function Mark({
  tone,
  icon,
  children,
}: {
  tone: 'plain' | 'adapted' | 'current' | 'warning'
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minHeight: 22,
        px: tone === 'adapted' || tone === 'current' ? 0.75 : 0,
        borderRadius: tokens.radius.control,
        fontSize: 12.5,
        fontWeight: 600,
        lineHeight: 1.3,
        color:
          tone === 'warning'
            ? 'warning.main'
            : tone === 'plain'
              ? 'text.secondary'
              : 'text.primary',
        ...(tone === 'current' && { bgcolor: tokens.raised, border: hairline }),
        ...(tone === 'adapted' && {
          border: `1px dashed ${tokens.hairlineStrong}`,
        }),
        '& svg': { fontSize: 15, flexShrink: 0 },
      }}
    >
      {icon}
      {children}
    </Box>
  )
}
