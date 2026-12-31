import type { BurstPlan } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type {
  KnownPlan,
  PlanBuilds,
} from '@genshin-optimizer/gi/rotation-search'
import { isOther, isReadyPlan } from '@genshin-optimizer/gi/rotation-search'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { alpha, Box, Button, ButtonBase, IconButton } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WayTick } from './BurstTable'
import {
  cadenceText,
  changedBursts,
  gainOf,
  planText,
  shortNeeds,
} from './burstPlanView'
import { formatGain, formatRateFull } from './format'
import { MemberAvatar } from './MemberAvatar'
import { workingSx } from './motion'
import { mono } from './RotationInline'
import { cutSx, RotationView, useListMotion } from './RotationSearchRows'
import { shownLength } from './rotationLength'
import { focusSx, hairline, numSx, quickSx, selectedSx, tokens } from './ui'

/** Rows at first; the others with "Show all" */
const SHOWN = 8

/** What a plan changes: each member with how often it uses its Burst then */
export function PlanChanges({
  plan,
  names,
  withNames,
  isTitle,
}: {
  plan: BurstPlan
  names: readonly RotationMember[]
  /** The members by name too, not only their faces */
  withNames?: boolean
  isTitle?: boolean
}) {
  const { t } = useTranslation('page_team')
  const changes = changedBursts(plan, names)
  if (!changes.length)
    return (
      <Box
        component="span"
        sx={{ fontSize: isTitle ? 15 : 13.5, fontWeight: isTitle ? 650 : 600 }}
      >
        {planText(t, plan, names)}
      </Box>
    )
  return (
    <Box
      component="span"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.25,
        rowGap: 0.375,
        minWidth: 0,
        fontSize: isTitle ? 15 : 13,
        fontWeight: 400,
        lineHeight: isTitle ? '24px' : '20px',
      }}
    >
      {changes.map(({ characterKey, name, every, instead }) => (
        <Box
          key={characterKey}
          component="span"
          title={name}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            minWidth: 0,
          }}
        >
          <MemberAvatar characterKey={characterKey} size={isTitle ? 22 : 20} />
          <span>
            {withNames && (
              <Box component="span" sx={{ fontWeight: isTitle ? 650 : 600 }}>
                {name}{' '}
              </Box>
            )}
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {cadenceText(t, every)}
              {instead && (
                <>
                  {', '}
                  <Box component="span" sx={{ fontFamily: mono, fontSize: 12 }}>
                    {instead}
                  </Box>
                  {withNames && ` ${t('teamOpt.bursts.insteadOf', 'instead')}`}
                </>
              )}
            </Box>
          </span>
        </Box>
      ))}
    </Box>
  )
}

/** A way that is to be compared and has no builds yet */
export interface OpenWay {
  plan: BurstPlan
  state: 'selected' | 'finding' | 'next' | 'stopped'
}

/**
 * Every plan with builds of its own, the best first, then the ways to compare next: picking one
 * shows it
 */
export function BurstPlanList({
  known,
  open,
  asIs,
  shown,
  names,
  isWide,
  running,
  disabled,
  onPick,
  onRemove,
  onLeaveOut,
}: {
  known: readonly KnownPlan[]
  open: readonly OpenWay[]
  /** The rotation's own builds: what the others are compared with */
  asIs?: PlanBuilds
  /** The plan looked at (`BurstPlan.key`) */
  shown: string
  names: readonly RotationMember[]
  isWide: boolean
  /** More of them are being compared */
  running?: boolean
  disabled?: boolean
  onPick: (plan: BurstPlan) => void
  /** Takes another rotation out again */
  onRemove: (text: string) => void
  /** Takes a way out of those to compare; undefined: everything is compared */
  onLeaveOut?: (plan: BurstPlan) => void
}) {
  const { t } = useTranslation('page_team')
  const [isAll, setAll] = useState(false)
  // (those without builds come last, and only fill the list when it has no others)
  const areFolded = running || known.some(isReadyPlan)
  const isListed = (own: KnownPlan, i: number) =>
    isAll ||
    // (the rotation as it is and the one looked at always have their rows)
    !own.plan.key ||
    own.plan.key === shown ||
    (i < SHOWN && (isReadyPlan(own) || !areFolded))
  const rows = known.flatMap((own, i) =>
    isListed(own, i) ? [{ own, rank: i + 1 }] : []
  )
  const hidden = known.filter((own, i) => !isListed(own, i))
  const next = open.slice(0, SHOWN)
  const list = useRef<HTMLDivElement>(null)
  useListMotion(
    list,
    [...rows.map(({ own }) => own), ...next].map((o) => o.plan.key).join('\n')
  )
  return (
    <Box>
      <Box
        ref={list}
        role="radiogroup"
        aria-label={t('teamOpt.bursts.ranked', 'Compared, best first')}
        sx={{ position: 'relative' }}
      >
        {rows.map(({ own, rank }) => (
          <PlanRow
            key={own.plan.key}
            known={own}
            rank={isReadyPlan(own) ? rank : undefined}
            asIs={asIs}
            isShown={own.plan.key === shown}
            names={names}
            isWide={isWide}
            disabled={disabled}
            onPick={() => onPick(own.plan)}
            onRemove={
              isOther(own.plan) ? () => onRemove(own.plan.text) : undefined
            }
          />
        ))}
        {next.map(({ plan, state }) => (
          <OpenRow
            key={plan.key}
            plan={plan}
            state={state}
            isShown={plan.key === shown}
            names={names}
            isWide={isWide}
            disabled={disabled}
            onPick={() => onPick(plan)}
            onLeaveOut={onLeaveOut && (() => onLeaveOut(plan))}
          />
        ))}
      </Box>
      {open.length > next.length && (
        <Box
          sx={{
            ...numSx,
            px: 1,
            py: 0.75,
            fontSize: 12.5,
            color: 'text.secondary',
          }}
        >
          {t('teamOpt.bursts.moreOpen', {
            defaultValue: 'and {{count}} more',
            count: open.length - next.length,
          })}
        </Box>
      )}
      {!!hidden.length && (
        <Button
          size="small"
          color="inherit"
          onClick={() => setAll(true)}
          sx={{ mt: 0.5, fontSize: 12.5, color: 'text.secondary', ...numSx }}
        >
          {hidden.every(({ builds }) => builds.short)
            ? t('teamOpt.bursts.showOutOfReach', {
                defaultValue: 'Show {{count}} out of reach',
                count: hidden.length,
              })
            : t('teamOpt.bursts.showAll', {
                defaultValue: 'Show all {{count}}',
                count: known.length,
              })}
        </Button>
      )}
    </Box>
  )
}

/** The frame of a row of the list: what it shows, picked by a click, and a cross at its end */
function ListRow({
  id,
  isShown,
  label,
  disabled,
  columns,
  isWide,
  onPick,
  cross,
  children,
}: {
  /** `BurstPlan.key` */
  id: string
  isShown: boolean
  label: string
  disabled?: boolean
  columns: string
  isWide: boolean
  onPick: () => void
  cross?: { label: string; onClick: () => void }
  children: ReactNode
}) {
  return (
    <Box
      data-key={id || 'yours'}
      sx={{
        display: 'flex',
        alignItems: 'center',
        borderTop: hairline,
        '&:first-of-type': { borderTopColor: 'transparent' },
      }}
    >
      <ButtonBase
        role="radio"
        aria-checked={isShown}
        aria-label={label}
        disabled={disabled}
        onClick={onPick}
        sx={(theme) => ({
          ...quickSx,
          ...focusSx,
          ...numSx,
          flexGrow: 1,
          minWidth: 0,
          my: 0.25,
          minHeight: 40,
          px: 1,
          py: 0.5,
          display: 'grid',
          gridTemplateColumns: columns,
          columnGap: isWide ? 1.25 : 1,
          alignItems: 'center',
          textAlign: 'left',
          borderRadius: tokens.radius.inset,
          ...(isShown && selectedSx(theme)),
          '&:hover': {
            bgcolor: isShown
              ? alpha(theme.palette.primary.main, 0.14)
              : alpha(giTokens.parchment, 0.035),
          },
        })}
      >
        {children}
      </ButtonBase>
      {cross && (
        <IconButton
          size="small"
          disabled={disabled}
          onClick={cross.onClick}
          aria-label={cross.label}
          sx={{ ml: 0.25, color: 'text.secondary' }}
        >
          <CloseRoundedIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
    </Box>
  )
}

/** What a plan is: the Bursts it changes, or the other rotation it plays */
function PlanWords({
  plan,
  names,
  isWide,
}: {
  plan: BurstPlan
  names: readonly RotationMember[]
  isWide: boolean
}) {
  const steps = useMemo(
    () => (isOther(plan) ? rotationWords(plan.text, names) : undefined),
    [plan, names]
  )
  return steps ? (
    <Box sx={cutSx}>
      <RotationView steps={steps} compact small oneLine />
    </Box>
  ) : (
    <PlanChanges plan={plan} names={names} withNames={isWide} />
  )
}

/** A way to compare, before it has builds */
function OpenRow({
  plan,
  state,
  isShown,
  names,
  isWide,
  disabled,
  onPick,
  onLeaveOut,
}: OpenWay & {
  isShown: boolean
  names: readonly RotationMember[]
  isWide: boolean
  disabled?: boolean
  onPick: () => void
  onLeaveOut?: () => void
}) {
  const { t } = useTranslation('page_team')
  const text = {
    selected: t('teamOpt.bursts.waySelected', 'Selected'),
    finding: t('teamOpt.bursts.findingBuilds', 'Finding builds'),
    next: t('teamOpt.bursts.wayNext', 'Next'),
    stopped: t('teamOpt.bursts.wayStopped', 'Not compared'),
  }[state]
  return (
    <ListRow
      id={plan.key}
      isShown={isShown}
      label={`${planText(t, plan, names)}, ${text}`}
      disabled={disabled}
      columns={isWide ? '20px minmax(0, 1fr) auto' : '18px minmax(0, 1fr) auto'}
      isWide={isWide}
      onPick={onPick}
      cross={
        onLeaveOut && {
          label: t('teamOpt.bursts.leaveOut', 'Leave this way out'),
          onClick: onLeaveOut,
        }
      }
    >
      <WayTick state={state === 'selected' ? 'on' : 'asked'} size={16} />
      <PlanWords plan={plan} names={names} isWide={isWide} />
      <Box
        component="span"
        sx={{
          ...(state === 'finding' && workingSx),
          px: 0.5,
          borderRadius: 0.75,
          fontSize: 12.5,
          lineHeight: '20px',
          whiteSpace: 'nowrap',
          color: 'text.secondary',
        }}
      >
        {text}
      </Box>
    </ListRow>
  )
}

function PlanRow({
  known: { plan, builds },
  rank,
  asIs,
  isShown,
  names,
  isWide,
  disabled,
  onPick,
  onRemove,
}: {
  known: KnownPlan
  rank?: number
  asIs?: PlanBuilds
  isShown: boolean
  names: readonly RotationMember[]
  isWide: boolean
  disabled?: boolean
  onPick: () => void
  onRemove?: () => void
}) {
  const { t } = useTranslation('page_team')
  const isYours = !plan.key
  const gain = isYours ? undefined : gainOf(builds, asIs)
  const isCounted = !!builds.shown && !builds.short
  const dps = isCounted ? formatRateFull(builds.shown.dps, 1) : undefined
  const note = isYours
    ? t('teamOpt.bursts.nowRow', 'now')
    : gain !== undefined
      ? formatGain(gain)
      : ''
  const needs = builds.short && shortNeeds(t, builds.short, names)
  const nothing = builds.short
    ? t('teamOpt.bursts.outOfReach', 'Out of reach')
    : t('teamOpt.bursts.noBuilds', 'No builds')
  return (
    <ListRow
      id={plan.key}
      isShown={isShown}
      label={[
        planText(t, plan, names),
        dps ? `${dps} DPS` : nothing,
        needs,
        note,
      ]
        .filter(Boolean)
        .join(', ')}
      disabled={disabled}
      columns={
        !isWide
          ? '18px minmax(0, 1fr) auto'
          : isCounted
            ? '20px minmax(0, 1fr) 44px 92px 52px'
            : '20px auto minmax(0, 1fr)'
      }
      isWide={isWide}
      onPick={onPick}
      cross={
        onRemove && {
          label: t('teamOpt.bursts.removeOther', 'Remove this rotation'),
          onClick: onRemove,
        }
      }
    >
      <Box
        component="span"
        sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}
      >
        {rank ?? '–'}
      </Box>
      <PlanWords plan={plan} names={names} isWide={isWide} />
      {isWide && isCounted && (
        <Box
          component="span"
          sx={{ fontSize: 12, textAlign: 'right', color: 'text.secondary' }}
        >
          {shownLength(builds.shown?.time, builds.shown?.pace)?.toFixed(1)} s
        </Box>
      )}
      {isCounted ? (
        <Box
          component="span"
          sx={{
            display: isWide ? 'contents' : 'grid',
            textAlign: 'right',
            whiteSpace: 'nowrap',
          }}
        >
          <Box component="span" sx={{ fontSize: 13.5, fontWeight: 600 }}>
            {dps}
            <Box
              component="span"
              sx={{ fontSize: 11, fontWeight: 400, color: 'text.secondary' }}
            >
              {' '}
              DPS
            </Box>
          </Box>
          <Box
            component="span"
            sx={{
              fontSize: isWide ? 13.5 : 12.5,
              fontWeight: isYours ? 500 : 650,
              color:
                gain !== undefined && gain >= 5e-4
                  ? 'success.main'
                  : 'text.secondary',
            }}
          >
            {note}
          </Box>
        </Box>
      ) : (
        <Box
          component="span"
          title={isWide ? needs : undefined}
          sx={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            textAlign: 'right',
            fontSize: 12.5,
            color: 'text.secondary',
          }}
        >
          {[nothing, isWide && needs].filter(Boolean).join(': ')}
        </Box>
      )}
    </ListRow>
  )
}
