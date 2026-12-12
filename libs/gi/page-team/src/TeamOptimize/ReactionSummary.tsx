import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { alpha, Box, ButtonBase, Typography } from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AURA_NAME } from './auras'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { markSwatchSx, reactionColor, reactionName } from './reactions'
import type { AuraKey, ReactionAttack, ReactionRow } from './timelineModel'
import { damagingHits, reactionCounts, reactionSummary } from './timelineModel'
import { focusSx, numSx, quickSx, tokens } from './ui'

/** The aura an amplified hit needed, by the reaction and its element, as a miss names it */
const NEEDED: Record<string, Partial<Record<string, AuraKey>>> = {
  vaporize: { pyro: 'hydro', hydro: 'pyro' },
  melt: { pyro: 'cryo', cryo: 'pyro' },
  spread: { dendro: 'quicken' },
  aggravate: { electro: 'quicken' },
}

/** Whether a timeline's play has a reaction to sum up */
export const hasReactions = (sim: SimulationResult) =>
  reactionCounts(damagingHits(sim)).length > 0

/**
 * The reactions in the rotations a timeline shows: each one's count, damage and share of the
 * damage, and, open, its attacks (how many of their hits reacted, and why the others didn't) or
 * who set it off. `damage`: each hit's (absent: counts only).
 */
export function ReactionSummary({
  sim,
  damage,
}: {
  sim: SimulationResult
  damage?: (hit: SimHit) => number | undefined
}) {
  const { t } = useTranslation('page_team')
  const rows = useMemo(
    () => reactionSummary(sim, damagingHits(sim), damage),
    [sim, damage]
  )
  const total = useMemo(
    () =>
      damage
        ? damagingHits(sim).reduce((sum, h) => sum + (damage(h) ?? 0), 0)
        : 0,
    [sim, damage]
  )
  const [open, setOpen] = useState<string | undefined>(
    () => rows.find((r) => !r.own)?.key
  )
  if (!rows.length) return null
  const figures = total > 0
  const top = Math.max(...rows.map((r) => r.damage), 1)
  return (
    <Box
      sx={{
        borderRadius: tokens.radius.inset,
        border: `1px solid ${tokens.hairlineStrong}`,
        overflow: 'hidden',
      }}
    >
      {rows.map((row, i) => {
        const expanded = open === row.key
        const share = figures ? (100 * row.damage) / total : 0
        return (
          <Box
            key={row.key}
            sx={{ borderTop: i ? `1px solid ${tokens.hairline}` : 'none' }}
          >
            <ButtonBase
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? undefined : row.key)}
              sx={(theme) => ({
                width: '100%',
                display: 'grid',
                gridTemplateColumns: figures
                  ? {
                      xs: 'minmax(0, 1fr) 44px 64px',
                      sm: 'minmax(0, 1.2fr) 56px 80px minmax(0, 1fr)',
                    }
                  : 'minmax(0, 1fr) 56px',
                alignItems: 'center',
                gap: 1.5,
                px: 1.5,
                py: 1,
                textAlign: 'left',
                bgcolor: expanded ? tokens.raised : 'transparent',
                ...quickSx,
                ...focusSx,
                '&:hover': { bgcolor: tokens.hover },
                '& .swatch': markSwatchSx(
                  theme.palette,
                  row,
                  reactionColor(theme.palette, row) ??
                    theme.palette.text.primary
                ),
              })}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  minWidth: 0,
                }}
              >
                <Box
                  component="span"
                  sx={{ display: 'inline-flex', flexShrink: 0 }}
                >
                  {row.elements.map((element) => (
                    <ElementIcon
                      key={element}
                      ele={element as ElementWithPhyKey}
                      iconProps={{
                        sx: { fontSize: 15, color: `${element}.main` },
                      }}
                    />
                  ))}
                </Box>
                <span className="swatch" />
                <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 650 }}>
                  {reactionName(t, row)}
                </Typography>
              </Box>
              <Typography sx={{ fontSize: 13, ...numSx }}>
                {row.count}
              </Typography>
              {figures && (
                <Typography sx={{ fontSize: 13, ...numSx }}>
                  {formatDamage(row.damage)}
                </Typography>
              )}
              {figures && (
                <Box
                  sx={{
                    display: { xs: 'none', sm: 'flex' },
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <Meter
                    value={row.damage / top}
                    color={(palette) => reactionColor(palette, row)}
                  />
                  <Typography
                    sx={{
                      fontSize: 12.5,
                      color: 'text.secondary',
                      width: 44,
                      textAlign: 'right',
                      ...numSx,
                    }}
                  >
                    {share.toFixed(1)}%
                  </Typography>
                </Box>
              )}
            </ButtonBase>
            {expanded && (
              <Box sx={{ px: 1.5, pb: 1.25, pt: 0.5, bgcolor: tokens.raised }}>
                {row.attacks.length > 0
                  ? row.attacks.map((attack) => (
                      <AttackLine
                        key={`${attack.characterKey}|${attack.label}`}
                        row={row}
                        attack={attack}
                      />
                    ))
                  : row.triggers.map((by) => (
                      <Line
                        key={by.characterKey}
                        characterKey={by.characterKey}
                        name={t('teamOpt.timeline.reactionSetOff', {
                          defaultValue: '{{count}} set off',
                          count: by.count,
                        })}
                        value={figures ? by.damage / row.damage : undefined}
                        row={row}
                        figure={figures ? formatDamage(by.damage) : undefined}
                      />
                    ))}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** An amplifying reaction's attack: its hits that reacted, and why the others didn't */
function AttackLine({
  row,
  attack,
}: {
  row: ReactionRow
  attack: ReactionAttack
}) {
  const { t } = useTranslation('page_team')
  const needed = NEEDED[row.key]?.[attack.element]
  const auraName =
    needed && t(`teamOpt.timeline.aura.${needed}`, AURA_NAME[needed])
  const why = [
    attack.noAura > 0 &&
      t('teamOpt.timeline.reactionNoAura', {
        defaultValue: '{{count}} found no {{aura}} on the enemy',
        count: attack.noAura,
        aura: auraName,
      }),
    attack.other > 0 &&
      t('teamOpt.timeline.reactionOther', {
        defaultValue:
          '{{count}} found it but didn’t react (element on cooldown, or another reaction took it)',
        count: attack.other,
      }),
  ].filter(Boolean)
  return (
    <Line
      characterKey={attack.characterKey}
      name={attack.label}
      value={attack.reacted / Math.max(1, attack.hits)}
      row={row}
      figure={`${attack.reacted} / ${attack.hits}`}
      note={why.join(' · ')}
    />
  )
}

function Line({
  characterKey,
  name,
  value,
  row,
  figure,
  note,
}: {
  characterKey: ReactionAttack['characterKey']
  name: string
  value?: number
  row: ReactionRow
  figure?: string
  note?: string
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: '22px minmax(0, 1fr) auto',
          sm: '22px minmax(0, 1fr) minmax(100px, 200px) 72px',
        },
        alignItems: 'center',
        columnGap: 1.25,
        py: 0.5,
      }}
    >
      <MemberAvatar characterKey={characterKey} size={22} />
      <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>
        {name}
      </Typography>
      <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
        {value !== undefined && (
          <Meter
            value={value}
            color={(palette) => reactionColor(palette, row)}
          />
        )}
      </Box>
      <Typography
        sx={{ fontSize: 12.5, textAlign: 'right', ...numSx }}
        color="text.secondary"
      >
        {figure}
      </Typography>
      {note && (
        <Typography
          sx={{ gridColumn: '2 / -1', fontSize: 12, color: 'text.secondary' }}
        >
          {note}
        </Typography>
      )}
    </Box>
  )
}

function Meter({
  value,
  color,
}: {
  value: number
  color: (palette: unknown) => string | undefined
}) {
  return (
    <Box
      sx={(theme) => ({
        flex: 1,
        height: 6,
        borderRadius: 3,
        bgcolor: alpha(theme.palette.text.primary, 0.08),
        overflow: 'hidden',
        '& > span': {
          display: 'block',
          height: '100%',
          borderRadius: 3,
          bgcolor: color(theme.palette) ?? theme.palette.text.primary,
        },
      })}
    >
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </Box>
  )
}
