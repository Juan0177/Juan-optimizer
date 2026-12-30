import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import { Box, ButtonBase, Popover, Tooltip, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RotationDps } from './draftPlay'
import { formatGain, formatRateFull } from './format'
import { MemberAvatar } from './MemberAvatar'
import { RotationView } from './RotationSearchRows'
import { shownLength } from './rotationLength'
import { focusSx, hairline, numSx, tokens, type } from './ui'
import type { TabDps } from './useDraftDps'
import { useDraftDps } from './useDraftDps'
import { useWrittenPace } from './useWrittenPace'

const dpsOf = ({ evaluation, seconds }: RotationDps, key?: CharacterKey) =>
  (key ? (evaluation.members[key] ?? 0) : evaluation.total) / seconds

/** (less than what is shown of it: the same) */
const gainColor = (gain: number) =>
  gain >= 5e-4 ? 'success.main' : gain <= -5e-4 ? 'error.light' : undefined

/**
 * The DPS of the rotation being written, and how it compares with the tab's own: in all, by member
 * and in length. An unchanged one has the tab's own number, also where its attacks were changed by
 * hand.
 */
export function DraftDps({
  play,
  result,
  isChanged,
  isPending: isStale,
  isKqm,
  length,
  savedText,
  tab,
}: Pick<Parameters<typeof useDraftDps>[0], 'play' | 'result' | 'isKqm'> & {
  /** What is written is not the tab's own rotation */
  isChanged: boolean
  /** `result` is not of what is written now */
  isPending: boolean
  /** The draft's length as shown (s) */
  length: number
  savedText: string
  /** None: it has no rotation yet, or (KQM) no result to go by */
  tab: TabDps | undefined
}) {
  const { t } = useTranslation('page_team')
  const { names } = play
  const written = useDraftDps({
    play,
    result,
    isKqm,
    isEnabled: isChanged && !isStale,
    states: tab?.states,
    kqmRun: tab?.kqmRun,
  })
  const savedPace = useWrittenPace({
    teamId: play.teamId,
    members: play.members,
    seconds: tab?.seconds ?? 0,
    enabled: isChanged && !isKqm && !!tab,
  })
  const savedSteps = useMemo(
    () => rotationWords(savedText, names),
    [savedText, names]
  )
  const dps = (isChanged && written.dps) || tab
  const saved = dps !== tab && tab?.evaluation.total ? tab : undefined
  if (!dps?.evaluation.total) return null
  return (
    <Readout
      dps={dps}
      length={length}
      saved={saved}
      savedLength={saved && shownLength(saved.seconds, saved.pace ?? savedPace)}
      savedSteps={savedSteps}
      isPending={isStale || (isChanged && written.isPending)}
      names={names}
      tip={
        isKqm
          ? t(
              'teamOpt.writer.dpsTipKqm',
              'Team DPS of the rotation as written here, with the KQM builds shown'
            )
          : t(
              'teamOpt.writer.dpsTip',
              'Team DPS of the rotation as written here, with the gear equipped now'
            )
      }
    />
  )
}

function Readout({
  dps,
  length,
  saved,
  savedLength,
  savedSteps,
  isPending,
  names,
  tip,
}: {
  dps: RotationDps
  length: number
  saved: RotationDps | undefined
  savedLength: number | undefined
  savedSteps: Parameters<typeof RotationView>[0]['steps']
  /** Another play of what is written is worked out: `dps` is the last one's */
  isPending: boolean
  names: readonly RotationMember[]
  tip: string
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const title = t('teamOpt.writer.compareSaved', 'Draft and saved rotation')
  const gain = saved && dpsOf(dps) / dpsOf(saved) - 1
  return (
    <Box
      aria-busy={isPending || undefined}
      sx={{
        display: 'flex',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        columnGap: 1,
        rowGap: 0.25,
        opacity: isPending ? 0.5 : 1,
        transition: `opacity .2s ${tokens.ease}`,
      }}
    >
      <Tooltip arrow describeChild title={tip}>
        <Typography sx={type.figure} data-testid="draft-dps">
          {formatRateFull(dpsOf(dps), undefined)}
          <Box component="span" sx={{ fontSize: 15, fontWeight: 500, ml: 0.5 }}>
            DPS
          </Box>
        </Typography>
      </Tooltip>
      {saved && gain !== undefined && (
        <>
          <ButtonBase
            aria-haspopup="dialog"
            aria-expanded={!!anchor}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{
              ...type.label,
              ...numSx,
              ...focusSx,
              alignSelf: 'center',
              gap: 0.5,
              pl: 1,
              pr: 0.5,
              minHeight: 28,
              borderRadius: tokens.radius.control,
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
              '&:hover': { color: 'text.primary' },
            }}
          >
            <Box
              component="span"
              sx={{
                fontWeight: 700,
                color: gainColor(gain) ?? 'text.primary',
              }}
            >
              {formatGain(gain)}
            </Box>
            {t('teamOpt.writer.vsSaved', 'vs saved')}
            <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />
          </ButtonBase>
          <Popover
            open={!!anchor}
            anchorEl={anchor}
            onClose={() => setAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
            slotProps={{
              paper: {
                role: 'dialog',
                'aria-label': title,
                sx: {
                  width: 460,
                  maxWidth: 'calc(100vw - 32px)',
                  mt: 0.5,
                  p: 2,
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr)',
                  gap: 1.5,
                },
              },
            }}
          >
            <Comparison
              dps={dps}
              length={length}
              saved={saved}
              savedLength={savedLength ?? saved.seconds}
              names={names}
              title={title}
            />
            {!!savedSteps.length && (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr)',
                  gap: 0.5,
                  pt: 1.5,
                  borderTop: hairline,
                }}
              >
                <Typography sx={type.label}>
                  {t('teamOpt.writer.savedRotation', 'Saved rotation')}
                </Typography>
                <RotationView steps={savedSteps} compact small />
              </Box>
            )}
          </Popover>
        </>
      )}
    </Box>
  )
}

const cellSx = { ...numSx, fontSize: 13, textAlign: 'right' } as const

function Comparison({
  dps,
  length,
  saved,
  savedLength,
  names,
  title,
}: {
  dps: RotationDps
  length: number
  saved: RotationDps
  savedLength: number
  names: readonly RotationMember[]
  title: string
}) {
  const { t } = useTranslation('page_team')
  const row = (
    key: string,
    label: ReactNode,
    from: string,
    to: string,
    change: ReactNode,
    color?: string
  ) => (
    <Box component="tr" key={key} sx={{ display: 'contents' }}>
      <Box
        component="th"
        scope="row"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          minWidth: 0,
          fontSize: 13,
          fontWeight: 600,
          textAlign: 'left',
        }}
      >
        {label}
      </Box>
      <Box component="td" sx={{ ...cellSx, color: 'text.secondary' }}>
        {from}
      </Box>
      <Box component="td" sx={{ ...cellSx, fontWeight: 600 }}>
        {to}
      </Box>
      <Box component="td" sx={{ ...cellSx, color: color ?? 'text.secondary' }}>
        {change}
      </Box>
    </Box>
  )
  const dpsRow = (key: string, label: ReactNode, member?: CharacterKey) => {
    const [from, to] = [dpsOf(saved, member), dpsOf(dps, member)]
    const gain = from ? to / from - 1 : Number.NaN
    return row(
      key,
      label,
      formatRateFull(from, undefined),
      formatRateFull(to, undefined),
      from || to ? formatGain(gain) : formatGain(0),
      gainColor(gain)
    )
  }
  const longer = length - savedLength
  return (
    <Box
      component="table"
      aria-label={title}
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto auto auto',
        alignItems: 'center',
        columnGap: { xs: 1.25, sm: 2 },
        rowGap: 0.75,
        '& thead, & tbody': { display: 'contents' },
      }}
    >
      <thead>
        <Box component="tr" sx={{ display: 'contents' }}>
          <Box component="th" />
          {[
            t('teamOpt.writer.colSaved', 'Saved'),
            t('teamOpt.writer.colDraft', 'Draft'),
            t('teamOpt.writer.colChange', 'Change'),
          ].map((label) => (
            <Box
              component="th"
              scope="col"
              key={label}
              sx={{ ...type.label, textAlign: 'right' }}
            >
              {label}
            </Box>
          ))}
        </Box>
      </thead>
      <tbody>
        {dpsRow('team', t('teamOpt.result.dps', 'Team DPS'))}
        {names.map(({ characterKey, name }) =>
          dpsRow(
            characterKey,
            <>
              <MemberAvatar characterKey={characterKey} size={22} />
              <Typography noWrap sx={{ fontSize: 13, fontWeight: 500 }}>
                {name}
              </Typography>
            </>,
            characterKey
          )
        )}
        {row(
          'length',
          t('teamOpt.writer.length', 'Rotation length'),
          `${savedLength.toFixed(1)} s`,
          `${length.toFixed(1)} s`,
          `${longer < -0.05 ? '−' : longer > 0.05 ? '+' : '±'}${Math.abs(longer).toFixed(1)} s`
        )}
      </tbody>
    </Box>
  )
}
