import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type {
  KqmResult,
  KqmTeamOption,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmSetsId,
  kqmTopTeams,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseIcon from '@mui/icons-material/Close'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Divider,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull, localizeDecimal } from './format'
import { KqmGearIcons } from './KqmBuildView'
import { kqmPicksOf } from './KqmComparison'
import { useLive } from './livePick'
import { MemberAvatar } from './MemberAvatar'
import {
  focusSx,
  numSx,
  quickSx,
  Segmented,
  SubsectionTitle,
  tokens,
  type,
} from './ui'

/** Rows on the page; all of them (at most `MAX`) in the window */
const SHOWN = 5
const MAX = 50

/** How far a team is from the best: −0.4%; under 0.1%, two decimals (−0.04%) */
function gap(ratio: number, locale?: string) {
  const pct = ratio * 100
  if (Math.abs(pct) >= 0.1 || pct === 0) return formatGain(ratio, locale)
  return localizeDecimal(
    `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(2)}%`,
    locale
  )
}

const gearId = (
  b: KqmTeamOption['builds'][CharacterKey] | undefined
): string =>
  b ? `${b.weapon.key}@${b.weapon.refinement}|${kqmSetsId(b.sets)}` : ''

/**
 * The run's team, then the best teams that change one member's weapon or sets, at a glance:
 * each member's weapon and sets, the team's DPS, and how far it is from the best. The first few
 * here, all of them (top 50) in a window. Picking one shows that team (as picking its equipment
 * in the inspector).
 */
export const KqmTopTeams = memo(function KqmTopTeams({
  result,
  rotationTime,
  disabled,
  onPick,
}: {
  result: KqmResult
  rotationTime?: number
  disabled?: boolean
  onPick: (option: KqmTeamOption) => void
}) {
  const options = useMemo(() => kqmTopTeams(result, MAX), [result])
  const members = result.optimized
  const picks = useLive(kqmPicksOf(result))
  const current = options.findIndex((o) =>
    members.every(
      (ck) => gearId(o.builds[ck]) === gearId(picks[ck] ?? result.builds[ck])
    )
  )
  return (
    <TopBuilds
      options={options}
      members={members}
      current={current}
      rotationTime={rotationTime}
      disabled={disabled}
      onPick={onPick}
    />
  )
})

/**
 * The table of `KqmTopTeams` for any ranked teams (Team optimize's too): the first few, all of
 * them (at most `MAX`) in a window
 */
export function TopBuilds<T extends BuildRow>({
  options,
  members,
  current,
  picked,
  rotationTime,
  disabled,
  onPick,
  inventory,
}: {
  /** Best first: the run's team, then the teams that change one member */
  options: T[]
  members: CharacterKey[]
  /** The row of the team shown now (−1: none) */
  current: number
  /** What is picked now, where `current` follows a click late: its row is marked until this changes */
  picked?: object
  rotationTime?: number
  disabled?: boolean
  onPick: (option: T) => void
  inventory?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  // (the teams below #1 as their change only, or with every member's gear and the change lit)
  const [allGear, setAllGear] = useState(false)
  const [clicked, setClicked] = useState<{ row: string; picked: object }>()
  if (options.length < 2) return null
  const shown =
    clicked && clicked.picked === picked
      ? options.find((o) => rowId(o) === clicked.row)
      : options[current]
  const title = t('teamOpt.kqm.topBuilds', 'Top builds')
  const rows = (list: T[], pick: (option: T) => void, bordered = true) => (
    <TeamRows
      options={list}
      members={members}
      current={shown ? list.indexOf(shown) : -1}
      rotationTime={rotationTime}
      disabled={disabled}
      inventory={inventory}
      onPick={(option) => {
        if (picked) setClicked({ row: rowId(option), picked })
        pick(option as T)
      }}
      allGear={allGear}
      bordered={bordered}
    />
  )
  const preview = options.slice(0, SHOWN)
  if (inventory) {
    const isPaired = (row: T) => (row.changedMembers?.length ?? 0) > 1
    if (!preview.some(isPaired)) {
      const bestPair = options.find(isPaired)
      if (bestPair) preview.push(bestPair)
    }
    if (current >= SHOWN && !preview.includes(options[current]))
      preview.push(options[current])
  }
  return (
    // (as tall as the card beside it: the table's box grows, its footer at the bottom)
    <Box
      component="section"
      aria-label={title}
      sx={{
        minWidth: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <SubsectionTitle
        info={
          inventory
            ? t(
                'teamOpt.result.topBuildsTip',
                'Weapon and artifact comparisons include coordinated changes across the team. Pick a row to preview the team.'
              )
            : t(
                'teamOpt.kqm.topBuildsTip',
                'The best builds, then the best that change one member’s weapon or artifact sets. Pick one to see it.'
              )
        }
        actions={
          <Segmented
            size="small"
            aria-label={t('teamOpt.kqm.topBuildsShow', 'Show')}
            value={allGear ? 'all' : 'changes'}
            onChange={(v) => setAllGear(v === 'all')}
            options={[
              {
                value: 'changes',
                label: t('teamOpt.kqm.topBuildsChanges', 'Changes'),
                tip: inventory
                  ? t(
                      'teamOpt.result.topBuildsChangesTip',
                      'Show the equipment that changes from the optimizer result'
                    )
                  : t(
                      'teamOpt.kqm.topBuildsChangesTip',
                      'Below #1, only the member each team changes'
                    ),
              },
              {
                value: 'all',
                label: t('teamOpt.kqm.topBuildsAllGear', 'All gear'),
                tip: t(
                  'teamOpt.kqm.topBuildsAllGearTip',
                  'Every member’s gear, the change lit in gold'
                ),
              },
            ]}
          />
        }
      >
        {title}
      </SubsectionTitle>
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          border: `1px solid ${tokens.hairlineStrong}`,
          borderRadius: tokens.radius.inset,
          overflow: 'hidden',
          minWidth: 0,
        }}
      >
        {rows(preview, onPick, false)}
        {options.length > SHOWN && (
          <Box
            sx={{
              mt: 'auto',
              borderTop: `1px solid ${tokens.hairline}`,
              display: 'flex',
              justifyContent: 'center',
              py: 0.5,
            }}
          >
            <Button
              size="small"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              sx={{ color: 'text.secondary', textTransform: 'none' }}
            >
              {t('teamOpt.kqm.topBuildsAll', {
                defaultValue: 'Show top {{count}}',
                count: options.length,
              })}
            </Button>
          </Box>
        )}
      </Box>
      {open && (
        <ModalWrapper
          open
          onClose={() => setOpen(false)}
          containerProps={{ maxWidth: 'lg' }}
          aria-label={title}
        >
          <CardThemed>
            <Box>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  px: 2.5,
                  pt: 2,
                  pb: 1.5,
                }}
              >
                <Typography component="h2" sx={{ ...type.title, flexGrow: 1 }}>
                  {t('teamOpt.kqm.topBuildsCount', {
                    defaultValue: 'Top {{count}} builds',
                    count: options.length,
                  })}
                </Typography>
                <IconButton
                  onClick={() => setOpen(false)}
                  aria-label={t('teamOpt.editor.close', 'Close')}
                >
                  <CloseIcon />
                </IconButton>
              </Box>
              <Divider />
              <Box sx={{ p: 2, maxHeight: '75vh', overflowY: 'auto' }}>
                {/* (a team picked here is shown on the page) */}
                {rows(options, (option) => {
                  onPick(option)
                  setOpen(false)
                })}
              </Box>
            </Box>
          </CardThemed>
        </ModalWrapper>
      )}
    </Box>
  )
}

/**
 * The teams as a table: the members head its columns (their portraits, once), each row their
 * weapons and sets, the team's DPS and how far it is from the best. The member a team changes is in
 * full and outlined; the others, as in the best team, faint. Rows share their columns (a subgrid),
 * so every member's gear lines up down the table.
 */
type BuildRow = KqmTeamOption & {
  changedMembers?: CharacterKey[]
  disabled?: boolean
  rank?: number
  rotationTime?: number
  id?: string
}

const changedIn = ({ changedMembers, changed }: BuildRow) =>
  changedMembers ?? (changed ? [changed] : [])
const rowId = (option: BuildRow) =>
  option.id ??
  (changedIn(option)
    .map((ck) => `${ck}|${gearId(option.builds[ck])}`)
    .join(';') ||
    'best')

function TeamRows({
  options,
  members,
  current,
  rotationTime,
  disabled,
  inventory,
  onPick,
  allGear,
  bordered = true,
}: {
  /** Every member's gear (the change lit), not only the change */
  allGear?: boolean
  /** Its own border (the page's sits in a box with a footer) */
  bordered?: boolean
  options: BuildRow[]
  members: CharacterKey[]
  /** The row of the team shown now (−1: none) */
  current: number
  rotationTime?: number
  disabled?: boolean
  inventory?: boolean
  onPick: (option: BuildRow) => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('sm'))
  // (a phone: smaller icons and gaps, so the table and its DPS column fit without scrolling)
  const icon = narrow ? 22 : 34
  const rateOf = (option: BuildRow | undefined) =>
    (option?.total ?? 0) / (option?.rotationTime ?? rotationTime ?? 1)
  const best = rateOf(options[0])
  const unit = rotationTime
    ? t('teamOpt.kqm.teamDps', 'team DPS')
    : t('teamOpt.kqm.teamDmg', 'team DMG')
  // (the members share the width: each column at least its gear, the rest spread evenly, so the
  // gear sits under its member's portrait across the table, not bunched at the left)
  const columns = `24px repeat(${members.length}, minmax(max-content, 1fr)) auto`
  const rowSx = {
    gridColumn: '1 / -1',
    display: 'grid',
    gridTemplateColumns: 'subgrid',
    alignItems: 'center',
    px: { xs: 0.75, sm: 1.5 },
  } as const
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: columns,
        columnGap: { xs: 0.5, sm: 1.5 },
        ...(bordered && {
          border: `1px solid ${tokens.hairlineStrong}`,
          borderRadius: tokens.radius.inset,
        }),
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      {/* the head: the members, once (a picture of the columns: each row's button names its team) */}
      <Box
        aria-hidden
        sx={{
          ...rowSx,
          py: { xs: 0.75, sm: 1 },
          borderBottom: `1px solid ${tokens.hairline}`,
          bgcolor: alpha(theme.palette.text.primary, 0.02),
        }}
      >
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary', ...numSx }}>
          #
        </Typography>
        {members.map((ck) => (
          <Box key={ck} sx={{ display: 'flex', justifyContent: 'center' }}>
            <MemberAvatar characterKey={ck} size={narrow ? icon - 2 : icon} />
          </Box>
        ))}
        <Typography
          sx={{
            fontSize: 11.5,
            color: 'text.secondary',
            textAlign: 'right',
            whiteSpace: 'nowrap',
          }}
        >
          {narrow
            ? rotationTime
              ? t('teamOpt.kqm.dps', 'DPS')
              : t('teamOpt.kqm.dmg', 'DMG')
            : unit}
        </Typography>
      </Box>
      {options.map((option, i) => {
        const selected = i === current
        const value = formatRateFull(
          option.total,
          option.rotationTime ?? rotationTime,
          i18n?.language
        )
        const rank = option.rank ?? i + 1
        const changedMembers = changedIn(option)
        return (
          <ButtonBase
            key={rowId(option)}
            aria-pressed={selected}
            aria-label={t('teamOpt.kqm.topBuildLabel', {
              defaultValue: 'Rank {{rank}}: {{value}} {{unit}}',
              rank,
              value,
              unit,
            })}
            disabled={disabled || option.disabled}
            onClick={() => onPick(option)}
            sx={(theme) => ({
              ...rowSx,
              py: { xs: 0.75, sm: 1 },
              textAlign: 'left',
              borderTop: i ? `1px solid ${tokens.hairline}` : undefined,
              bgcolor: selected
                ? alpha(theme.palette.primary.main, 0.1)
                : 'transparent',
              boxShadow: selected
                ? `inset 2px 0 0 ${theme.palette.primary.main}`
                : undefined,
              ...quickSx,
              ...focusSx,
              '&:hover': {
                bgcolor: selected
                  ? alpha(theme.palette.primary.main, 0.14)
                  : alpha(theme.palette.text.primary, 0.035),
              },
              '&.Mui-disabled': { opacity: 0.6 },
            })}
          >
            <Typography
              sx={{
                fontSize: 12.5,
                fontWeight: 600,
                color: selected ? 'primary.main' : 'text.secondary',
                ...numSx,
              }}
            >
              {rank}
            </Typography>
            {members.map((ck) => {
              const build = option.builds[ck]
              const changed = changedMembers.includes(ck)
              return (
                // (the column spreads; the highlight hugs the member's gear)
                <Box
                  key={ck}
                  sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  {changedMembers.length > 0 && !changed && !allGear ? (
                    // a member as in the best team (#1, above): a quiet dash, so the change stands out
                    <Tooltip
                      arrow
                      title={
                        inventory
                          ? t(
                              'teamOpt.result.sameAsOptimizer',
                              'Same as the optimizer result'
                            )
                          : t('teamOpt.kqm.sameAsBest', 'Same as #1')
                      }
                    >
                      <Box
                        sx={(theme) => ({
                          width: 18,
                          height: 2,
                          my: 1.5,
                          borderRadius: 1,
                          bgcolor: alpha(theme.palette.text.primary, 0.2),
                        })}
                      />
                    </Tooltip>
                  ) : (
                    <Box
                      data-changed={changed || undefined}
                      sx={{
                        display: 'inline-flex',
                        p: { xs: 0.375, sm: 0.625 },
                        borderRadius: tokens.radius.inset,
                        ...quickSx,
                        // the member this team changes, against the best one: lit in gold
                        ...(changed && {
                          bgcolor: alpha(giTokens.gold, 0.16),
                          boxShadow: `inset 0 0 0 1.5px ${alpha(giTokens.gold, 0.9)}, 0 0 0 3px ${alpha(giTokens.gold, 0.1)}, 0 6px 18px ${alpha(giTokens.gold, 0.14)}`,
                        }),
                      }}
                    >
                      {build && (
                        <KqmGearIcons
                          characterKey={ck}
                          build={build}
                          size={icon}
                        />
                      )}
                    </Box>
                  )}
                </Box>
              )
            })}
            <Box sx={{ textAlign: 'right', ...numSx }}>
              <Typography
                sx={{
                  fontSize: { xs: 13, sm: 14.5 },
                  fontWeight: 650,
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                }}
              >
                {value}
              </Typography>
              {i > 0 && (
                <Typography
                  sx={{
                    fontSize: 11.5,
                    lineHeight: 1.3,
                    color: 'text.secondary',
                  }}
                >
                  {gap(rateOf(option) / best - 1, i18n?.language)}
                </Typography>
              )}
            </Box>
          </ButtonBase>
        )
      })}
    </Box>
  )
}
