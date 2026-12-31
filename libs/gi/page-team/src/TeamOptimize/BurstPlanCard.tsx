import type {
  BurstPlan,
  BurstSchedule,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { PlanBuilds } from '@genshin-optimizer/gi/rotation-search'
import { isOther } from '@genshin-optimizer/gi/rotation-search'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import { Box, Button, CircularProgress, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { PlanChanges } from './BurstPlanList'
import { BurstScheduleView } from './BurstSchedule'
import type { ComparedSteps, GearRow, PlanBurst } from './burstPlanView'
import { comparedSteps, gainOf, shortReasons, shownEr } from './burstPlanView'
import { useFailureText } from './failureText'
import { formatGain, formatRateFull, mainStatLabel } from './format'
import { KqmGearIcons } from './KqmBuildView'
import { MemberAvatar } from './MemberAvatar'
import { AnimatedNumber, workingSx } from './motion'
import { RotationView } from './RotationSearchRows'
import { shownLength } from './rotationLength'
import { FieldLabel, focusSx, hairline, numSx, type } from './ui'

/** What the plan shown is to the player */
export type PlanRole = 'yours' | 'bestOfThese' | 'best' | 'bestSoFar' | 'picked'

export const roleTitle = (t: TFunction, role: PlanRole): string =>
  ({
    yours: t('teamOpt.bursts.roleYours', 'As it is now'),
    bestOfThese: t('teamOpt.bursts.roleYoursBest', 'Best of these'),
    best: t('teamOpt.bursts.roleBest', 'Best'),
    bestSoFar: t('teamOpt.bursts.roleBestSoFar', 'Best so far'),
    picked: t('teamOpt.bursts.rolePicked', 'Your pick'),
  })[role]

/** A part of the card, under its label */
function Part({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Box sx={{ pt: 1.5, mt: 1.5, borderTop: hairline }}>
      <Box sx={{ mb: 0.75, display: 'flex', justifyContent: 'space-between' }}>
        {label}
      </Box>
      {children}
    </Box>
  )
}

/**
 * The plan looked at: its DPS and what it gains, in which rotations each Burst is used, everyone's
 * builds with what is new in them marked, and the rotation with its changed words marked
 */
export function BurstPlanCard({
  plan,
  role,
  builds,
  asIs,
  bursts,
  schedule,
  gear,
  quickEr,
  isFinding,
  yourWords,
  names,
  onBest,
}: {
  plan: BurstPlan
  role: PlanRole
  builds?: PlanBuilds
  /** The rotation's own builds */
  asIs?: PlanBuilds
  bursts: readonly PlanBurst[]
  schedule: BurstSchedule
  gear: readonly GearRow[]
  /** What everyone needs in it with the builds there are now (%), before it has its own */
  quickEr?: Partial<Record<CharacterKey, number>>
  /** Its builds are being found, or are to be next */
  isFinding: boolean
  yourWords: readonly RotationWordStep[]
  names: readonly RotationMember[]
  /** Shows the best one again */
  onBest?: () => void
}) {
  const { t } = useTranslation('page_team')
  const failureText = useFailureText()
  const written = useMemo((): Partial<ComparedSteps> &
    Pick<ComparedSteps, 'steps'> => {
    const steps = rotationWords(plan.text, names)
    return isOther(plan)
      ? { steps, isChanged: true }
      : comparedSteps(steps, yourWords)
  }, [plan, names, yourWords])
  const gain = plan.key ? gainOf(builds, asIs) : undefined
  const short = builds?.short && shortReasons(t, builds, names)
  const isCounted = !!builds?.shown && !short
  const isWinner = role === 'best' || role === 'bestOfThese'
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography
          sx={{
            ...type.label,
            flexGrow: 1,
            fontWeight: 600,
            lineHeight: '24px',
            ...(isWinner && { color: 'success.main' }),
          }}
        >
          {roleTitle(t, role)}
        </Typography>
        {onBest && (
          <Button
            size="small"
            color="inherit"
            onClick={onBest}
            sx={{
              my: -0.5,
              fontSize: 12.5,
              color: 'text.secondary',
            }}
          >
            {t('teamOpt.bursts.showBest', 'Show the best')}
          </Button>
        )}
      </Box>
      <Box
        component="h3"
        sx={{
          ...type.title,
          m: 0,
          mt: 0.25,
          display: 'flex',
          alignItems: 'center',
          minHeight: 24,
        }}
      >
        <PlanChanges plan={plan} names={names} withNames isTitle />
      </Box>
      <Box
        sx={{
          ...numSx,
          ...(isFinding && workingSx),
          mt: 1,
          minHeight: 32,
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 1,
          borderRadius: 1,
        }}
      >
        {isCounted ? (
          <>
            <Box component="span" sx={type.figure}>
              <AnimatedNumber
                value={builds.shown.dps}
                format={(dps) => formatRateFull(dps, 1)}
              />
            </Box>
            <Box
              component="span"
              sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary' }}
            >
              DPS
            </Box>
            {gain !== undefined && (
              <Box
                component="span"
                sx={{
                  fontSize: 15,
                  fontWeight: 650,
                  color: gain >= 5e-4 ? 'success.main' : 'text.secondary',
                }}
              >
                {formatGain(gain)}
              </Box>
            )}
            <Box component="span" sx={{ ...type.label, ml: 'auto' }}>
              {shownLength(builds.shown.time, builds.shown.pace).toFixed(1)} s
            </Box>
          </>
        ) : (
          <Box
            component="span"
            sx={{ fontSize: 13.5, lineHeight: 1.45, color: 'text.secondary' }}
          >
            {short
              ? short.join(' ')
              : builds?.failure
                ? failureText(builds.failure)
                : isFinding
                  ? t('teamOpt.bursts.finding', 'Finding its builds…')
                  : t('teamOpt.bursts.notCompared', 'DPS not compared yet')}
          </Box>
        )}
      </Box>
      {!!bursts.length && (
        <Part
          label={
            <Box component="span" sx={type.label}>
              {t('teamOpt.bursts.schedule', 'Bursts by rotation')}
            </Box>
          }
        >
          <BurstScheduleView bursts={bursts} schedule={schedule} />
        </Part>
      )}
      {gear.length ? (
        <Part
          label={
            <>
              <Box component="span" sx={type.label}>
                {t('teamOpt.bursts.builds', 'Builds')}
              </Box>
              <Box component="span" sx={type.label}>
                {t('teamOpt.search.erNeeded', 'ER needed')}
              </Box>
            </>
          }
        >
          {gear.map((row) => (
            <GearLine key={row.characterKey} row={row} />
          ))}
        </Part>
      ) : (
        quickEr && (
          <Part
            label={
              <FieldLabel
                tip={t(
                  'teamOpt.bursts.erNowTip',
                  'With the builds you have now. Its own builds can need a little more or less.'
                )}
              >
                {t('teamOpt.bursts.erNow', 'ER needed with your builds')}
              </FieldLabel>
            }
          >
            <Box
              sx={{
                ...numSx,
                display: 'flex',
                flexWrap: 'wrap',
                columnGap: 1.75,
                rowGap: 0.5,
                fontSize: 13,
              }}
            >
              {names.map(({ characterKey, name }) => {
                const er = shownEr(quickEr[characterKey])
                return er === undefined ? null : (
                  <Box
                    key={characterKey}
                    component="span"
                    aria-label={name}
                    title={name}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.625,
                    }}
                  >
                    <MemberAvatar characterKey={characterKey} size={20} />
                    {er}%
                  </Box>
                )
              })}
            </Box>
          </Part>
        )
      )}
      {!!plan.key && written.isChanged && (
        <Part
          label={
            <Box component="span" sx={type.label}>
              {t('teamOpt.bursts.rotation', 'Rotation')}
            </Box>
          }
        >
          <RotationView {...written} from={yourWords} compact small />
        </Part>
      )}
    </Box>
  )
}

/** A member's builds in a plan: weapon and sets, other main stats or artifacts, and its ER */
function GearLine({ row }: { row: GearRow }) {
  const { t } = useTranslation('page_team')
  const { characterKey, name, gear, mains, newArtifacts } = row
  const er = shownEr(row.er)
  const before = shownEr(row.erBefore)
  const isMoved = er !== undefined && before !== undefined && er !== before
  const slotTitle = {
    sands: t('teamOpt.bursts.sands', 'Sands'),
    goblet: t('teamOpt.bursts.goblet', 'Goblet'),
    circlet: t('teamOpt.bursts.circlet', 'Circlet'),
  }
  const notes = [
    ...(newArtifacts
      ? [
          t('teamOpt.bursts.newArtifacts', {
            defaultValue_one: '{{count}} artifact changes',
            defaultValue_other: '{{count}} artifacts change',
            count: newArtifacts,
          }),
        ]
      : []),
    ...mains.map(({ slot, from, to }) =>
      t('teamOpt.bursts.mainChange', {
        defaultValue: '{{slot}} {{from}} → {{to}}',
        slot: slotTitle[slot],
        from: mainStatLabel(from),
        to: mainStatLabel(to),
      })
    ),
  ]
  return (
    <Box
      role="group"
      aria-label={name}
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto auto minmax(0, 1fr) auto',
        alignItems: 'center',
        columnGap: 1,
        minHeight: 38,
        py: 0.375,
      }}
    >
      <Box component="span" title={name} sx={{ display: 'inline-flex' }}>
        <MemberAvatar characterKey={characterKey} size={24} />
      </Box>
      {gear?.weapon ? (
        <KqmGearIcons
          characterKey={characterKey}
          build={{ weapon: gear.weapon, sets: gear.sets }}
          size={28}
          fresh={{ weapon: row.isNewWeapon, sets: row.areNewSets }}
        />
      ) : (
        <span />
      )}
      <Box
        component="span"
        sx={{
          ...numSx,
          display: 'grid',
          fontSize: 11.5,
          lineHeight: 1.3,
          color: 'text.secondary',
        }}
      >
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </Box>
      <Box
        component="span"
        sx={{ ...numSx, fontSize: 13, whiteSpace: 'nowrap' }}
      >
        {isMoved && (
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {before} →{' '}
          </Box>
        )}
        {er === undefined ? (
          <Box component="span" sx={{ color: 'text.secondary' }}>
            –
          </Box>
        ) : (
          <Box component="span" sx={{ fontWeight: isMoved ? 650 : 500 }}>
            {er}%
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** What comparing the ways ticked is called */
export const compareText = (t: TFunction, ways: number): string =>
  t('teamOpt.bursts.compareWays', {
    defaultValue_one: 'Compare this way',
    defaultValue_other: 'Compare {{count}} ways',
    count: ways,
  })

/** What is to be done next */
export interface MainAction {
  label: string
  /** Not to be pressed yet, being done, or done */
  state?: 'off' | 'busy' | 'done'
  onClick?: () => void
}

/** The one main button: compare, then use the plan shown with its builds */
export function BurstPlanAction({
  label,
  state,
  isWide,
  onClick,
}: MainAction & { isWide: boolean }) {
  if (state === 'done')
    return (
      <Box
        sx={{
          height: 40,
          px: 1,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          fontSize: 13.5,
          fontWeight: 600,
          color: 'success.main',
          whiteSpace: 'nowrap',
          ...(isWide && { flex: '1 1 auto', justifyContent: 'center' }),
        }}
      >
        <CheckRoundedIcon sx={{ fontSize: 18 }} />
        {label}
      </Box>
    )
  const isBusy = state === 'busy'
  return (
    <Button
      variant="contained"
      color="inherit"
      aria-busy={isBusy || undefined}
      aria-label={isBusy ? label : undefined}
      disabled={state === 'off'}
      onClick={isBusy ? undefined : onClick}
      sx={[
        {
          ...focusSx,
          height: 40,
          px: 2,
          fontSize: 14,
          fontWeight: 650,
          whiteSpace: 'nowrap',
          ...(isWide && { flex: '1 1 auto' }),
          ...(isBusy && { pointerEvents: 'none' }),
        },
        giCtaSx,
      ]}
    >
      {isBusy ? (
        <CircularProgress aria-hidden size={18} thickness={5} color="inherit" />
      ) : (
        label
      )}
    </Button>
  )
}
