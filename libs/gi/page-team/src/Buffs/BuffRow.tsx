import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { MemberPageState } from '@genshin-optimizer/engine/team'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { stateAt } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { alpha, Box, Divider, Skeleton, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { isValidElement, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { BuffEffect } from '../TeamOptimize/buffs'
import { buffEffects } from '../TeamOptimize/buffs'
import {
  EffectText,
  itemLabel,
  ResonanceName,
  talentLabel,
} from '../TeamOptimize/buffText'
import { numSx } from '../TeamOptimize/ui'
import { BuffStateControl, canReset, ResetState } from './BuffStateControl'
import type { BuffEntry } from './entries'

/** Tells effect names apart: a sheet names some with an element, by its translation key */
const nameKey = (name: ReactNode) =>
  isValidElement(name)
    ? JSON.stringify(name.props, (key, value) =>
        key === '_owner' ? undefined : value
      )
    : String(name)

/** What `entry` gives in `value`, each effect once (a kit can list one in several places) */
export function effectsOf(
  entry: BuffEntry,
  value: string,
  data: UIData | undefined
): BuffEffect[] {
  const seen = new Set<string>()
  return buffEffects(stateAt(entry.fields, value), data).filter((effect) => {
    const key = `${nameKey(effect.name)}:${String(effect.value)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** What a buff is from, short: "Skill", "A1", a weapon, a set, "Geo Resonance" */
export function BuffSource({ entry }: { entry: BuffEntry }) {
  const { t } = useTranslation('page_team')
  if (entry.talent === 'skill') return <>{t('buffs.skill', 'Skill')}</>
  if (entry.talent === 'burst') return <>{t('buffs.burst', 'Burst')}</>
  return (
    <>
      {talentLabel(t, entry.talent, entry.owner) ??
        (entry.item && itemLabel({ owner: entry.owner, path: [entry.item] })) ??
        (entry.element && <ResonanceName element={entry.element} />) ??
        entry.title}
    </>
  )
}

/** A buff to set: when it counts and its state, what it gives now, and what that is worth */
export function BuffRow({
  entry,
  state,
  onChange,
  data,
  settling,
  worth,
  forTarget,
  disabled,
}: {
  entry: BuffEntry
  state: MemberPageState
  onChange: (value: string) => void
  /** Its owner's, which its effects are read from */
  data: UIData | undefined
  /** Just changed: `data` still has it in its state before */
  settling: boolean
  /** What it adds to the damage at best, as a part of it (undefined: being worked out; null: untold) */
  worth: number | undefined | null
  /** For the member's optimization target, not the team's damage */
  forTarget?: boolean
  disabled: boolean
}) {
  const nameId = useId()
  const on = !!state.value
  const effects = useMemo(() => {
    const effects = state.value ? effectsOf(entry, state.value, data) : []
    // (whether it stacks is only known once it is counted)
    return settling
      ? effects.map((effect) => ({ ...effect, struck: false }))
      : effects
  }, [entry, state.value, data, settling])
  const reset = canReset(state) && state.byHand
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: '36px minmax(0, 1fr)',
        columnGap: 1.75,
      }}
    >
      <BuffIcon entry={entry} on={on} />
      <Box sx={{ minWidth: 0 }}>
        <Box
          sx={{
            display: 'flex',
            // (a state with a long name goes under the text, as wide as it)
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            columnGap: 2,
            rowGap: 1.25,
          }}
        >
          <SuspenseTooltip
            arrow
            placement="top-start"
            title={<BuffTip entry={entry} />}
          >
            <Box
              id={nameId}
              sx={{ flex: '999 1 132px', minWidth: 0, cursor: 'help' }}
            >
              <Box
                sx={{
                  fontSize: 14,
                  fontWeight: 600,
                  lineHeight: '20px',
                  color: on ? 'text.primary' : 'text.secondary',
                }}
              >
                <BuffSource entry={entry} />
              </Box>{' '}
              {entry.label && (
                <Box
                  sx={{
                    mt: 0.25,
                    fontSize: 12.5,
                    lineHeight: '18px',
                    color: 'text.secondary',
                    opacity: on ? 1 : 0.8,
                  }}
                >
                  {entry.label}
                </Box>
              )}
            </Box>
          </SuspenseTooltip>
          <BuffStateControl
            labelledBy={nameId}
            options={entry.states}
            state={state}
            onChange={onChange}
            disabled={disabled}
          />
        </Box>
        {!!effects.length && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
            {effects.map((effect) => (
              <Box key={effect.key} sx={effect.value ? effectSx : lineSx}>
                <EffectText effect={effect} />
              </Box>
            ))}
          </Box>
        )}
        {(worth !== null || reset) && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 1,
              minHeight: 18,
              mt: 1.25,
              ...lineSx,
            }}
          >
            {worth === undefined ? (
              <Skeleton width={132} />
            ) : (
              <Worth
                worth={worth}
                several={entry.states.length > 1}
                forTarget={forTarget}
              />
            )}
            {reset && (
              <ResetState
                disabled={disabled}
                onClick={() => onChange(state.automatic.value)}
              />
            )}
          </Box>
        )}
      </Box>
    </Box>
  )
}

const lineSx = {
  fontSize: 12.5,
  lineHeight: '18px',
  color: 'text.secondary',
} as const
const effectSx = {
  display: 'inline-flex',
  alignItems: 'center',
  minWidth: 0,
  maxWidth: '100%',
  minHeight: 24,
  px: 1,
  py: 0.25,
  borderRadius: '6px',
  bgcolor: alpha(giTokens.parchment, 0.055),
  fontSize: 12.5,
  lineHeight: '18px',
  '& span': { whiteSpace: 'normal' },
} as const

/** What a buff is worth, its figure standing out */
function Worth({
  worth,
  several,
  forTarget,
}: {
  worth: number | null
  several: boolean
  forTarget?: boolean
}) {
  const { t } = useTranslation('page_team')
  if (worth === null) return <span />
  const figure = changeText(worth)
  const said = (forTarget ? targetWorth : teamWorth)(t, worth, several)
  const [before, after] = said.split(figure)
  return (
    <Box component="span" sx={numSx}>
      {before}
      {after !== undefined && (
        <Box
          component="span"
          sx={{
            fontWeight: 650,
            color: worth > 0 ? 'success.light' : 'error.light',
          }}
        >
          {figure}
        </Box>
      )}
      {after}
    </Box>
  )
}

/** Less of the damage than this is nothing */
export const COUNTS = 0.0005

const teamWorth = (
  t: TFunction<'page_team'>,
  worth: number,
  several: boolean
) =>
  !several
    ? t('buffs.worth', {
        defaultValue: '{{change}} team DPS when on',
        change: changeText(worth),
      })
    : worth > 0
      ? t('buffs.worthUpTo', {
          defaultValue: 'Up to {{change}} team DPS',
          change: changeText(worth),
        })
      : t('buffs.worthDownTo', {
          defaultValue: 'Down to {{change}} team DPS',
          change: changeText(worth),
        })

const targetWorth = (
  t: TFunction<'page_team'>,
  worth: number,
  several: boolean
) =>
  Math.abs(worth) < COUNTS
    ? t('buffs.targetNone', 'No effect on the target')
    : !several
      ? t('buffs.targetWorth', {
          defaultValue: '{{change}} for the target when on',
          change: changeText(worth),
        })
      : worth > 0
        ? t('buffs.targetUpTo', {
            defaultValue: 'Up to {{change}} for the target',
            change: changeText(worth),
          })
        : t('buffs.targetDownTo', {
            defaultValue: 'Down to {{change}} for the target',
            change: changeText(worth),
          })

const percent = new Intl.NumberFormat('en', {
  style: 'percent',
  signDisplay: 'always',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const changeText = (worth: number) => percent.format(worth).replace('-', '−')

export function BuffIcon({
  entry,
  on,
  small,
}: {
  entry: BuffEntry
  on: boolean
  /** In a line of text */
  small?: boolean
}) {
  const size = small ? 20 : 36
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        overflow: 'hidden',
        borderRadius: small ? 1 : 1.25,
        fontSize: 13,
        bgcolor: small ? undefined : alpha(giTokens.parchment, 0.06),
        opacity: on ? 1 : 0.5,
        '& img': { width: size - 4, height: size - 4, objectFit: 'contain' },
        // (the sheets draw a resonance's or the Moonsign's icon once per member that has it)
        '& svg': small ? { width: 18, height: 18 } : { width: 22, height: 22 },
        '& svg ~ svg, & img ~ img': { display: 'none' },
      }}
    >
      {entry.img ? <img src={entry.img} alt="" loading="lazy" /> : entry.icon}
    </Box>
  )
}

export function BuffTip({ entry }: { entry: BuffEntry }) {
  return (
    <Box sx={{ maxWidth: 360, maxHeight: '50vh', overflowY: 'auto', p: 0.25 }}>
      <Typography sx={{ fontSize: 13.5, fontWeight: 650 }}>
        {entry.title ?? <BuffSource entry={entry} />}
      </Typography>
      {entry.label && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {entry.label}
        </Typography>
      )}
      {entry.description && (
        <>
          <Divider sx={{ my: 0.75 }} />
          <Box sx={{ fontSize: 13, lineHeight: 1.45 }}>{entry.description}</Box>
        </>
      )}
    </Box>
  )
}
