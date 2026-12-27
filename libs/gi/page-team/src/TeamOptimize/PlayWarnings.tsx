import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import type { writtenWaits } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import HourglassBottomRoundedIcon from '@mui/icons-material/HourglassBottomRounded'
import TimerOffRoundedIcon from '@mui/icons-material/TimerOffRounded'
import { alpha, Box, type SvgIconProps, Typography } from '@mui/material'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { localizeDecimal } from './format'
import { MemberAvatar } from './MemberAvatar'
import { leftOutRuns, leftOutTitle } from './playerSkillText'
import { staminaWaitsText } from './staminaWaits'
import { numSx, tokens, type } from './ui'

/** What goes wrong each time the rotation is played, above its timeline: which actions, and why */
function PlayWarning({
  Icon,
  title,
  actions,
  hint,
  tip,
}: {
  Icon: ComponentType<SvgIconProps>
  title: string
  actions: {
    key: string
    characterKey: CharacterKey
    text: string
    note?: string
    seconds?: number
  }[]
  hint: string
  tip: string
}) {
  const { i18n } = useTranslation() // juanlab: i secondi nella lingua del sito
  return (
    <Box
      role="status"
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 0.75,
        px: 1.5,
        py: 1,
        mb: 1.25,
        borderRadius: tokens.radius.inset,
        bgcolor: alpha(theme.palette.warning.main, 0.07),
        border: `1px solid ${alpha(theme.palette.warning.main, 0.22)}`,
      })}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          color: 'warning.main',
        }}
      >
        <Icon sx={{ fontSize: 18 }} />
        <Typography
          sx={{ fontSize: 13.5, fontWeight: 650, color: 'inherit', ...numSx }}
        >
          {title}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, minWidth: 0 }}>
        {actions.map(({ key, characterKey, text, note, seconds }) => (
          <Box
            key={key}
            component="span"
            sx={(theme) => ({
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.625,
              pl: 0.375,
              pr: 0.875,
              minHeight: 24,
              borderRadius: tokens.radius.pill,
              fontSize: 12.5,
              fontWeight: 600,
              bgcolor: alpha(theme.palette.warning.main, 0.1),
              boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.28)}`,
            })}
          >
            <MemberAvatar characterKey={characterKey} size={18} />
            <Box
              component="span"
              sx={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {text}
            </Box>
            {note && <Box component="span">{note}</Box>}
            {seconds !== undefined && (
              <Box
                component="span"
                sx={{
                  color: 'text.secondary',
                  whiteSpace: 'nowrap',
                  ...numSx,
                }}
              >
                {/* juanlab: "19,8 s" in italiano */}
                {localizeDecimal(seconds.toFixed(1), i18n?.language)} s
              </Box>
            )}
          </Box>
        ))}
      </Box>
      <Typography
        sx={{
          ...type.label,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          ml: { sm: 'auto' },
        }}
      >
        {hint}
        <InfoTooltipInline title={tip} />
      </Typography>
    </Box>
  )
}

/**
 * What the rotation waits for each time it is played (an action not ready when the rotation
 * reaches it, or a swap), as gcsim warns of it: the time per rotation, then each wait
 */
export function WaitsWarning({
  waited: { waits, seconds },
}: {
  waited: NonNullable<ReturnType<typeof writtenWaits>>
}) {
  const { t, i18n } = useTranslation('page_team')
  const onCooldown = waits.some((w) => !w.stamina)
  return (
    <PlayWarning
      Icon={HourglassBottomRoundedIcon}
      title={t('teamOpt.writer.waitsTitle', {
        defaultValue: 'Waits {{seconds}} s per rotation',
        seconds: localizeDecimal(seconds.toFixed(1), i18n?.language), // juanlab
      })}
      actions={waits.map((w) => ({
        key: w.label,
        characterKey: w.characterKey,
        text: w.action ?? t('teamOpt.writer.waitsSwap', 'swap'),
        note: w.stamina ? t('teamOpt.frames.stamina', 'Stamina') : undefined,
        seconds: w.seconds,
      }))}
      hint={
        onCooldown
          ? t('teamOpt.writer.waitsShortHint', 'Not ready in time')
          : t('teamOpt.writer.waitsStaminaHint', 'Not enough Stamina')
      }
      tip={[
        onCooldown &&
          t(
            'teamOpt.writer.waitsTip',
            'Played back to back, an action can still be on cooldown when the rotation reaches it again (a Burst used late in one rotation and early in the next): the team stands idle until it is ready. The time per rotation includes the waits, so they lower DPS. Use it later in the rotation, make the rotation longer, or write E? / Q? (or Q?/N4) to skip or replace it when not ready. The timeline shows each wait hatched, where it happens.'
          ),
        waits.some((w) => w.stamina) && staminaWaitsText(t),
      ]
        .filter(Boolean)
        .join(' ')}
    />
  )
}

/** What the rotation leaves out at its player skill: written for a stance that is over by then */
export function LeftOutWarning({ sim }: { sim: SimulationResult }) {
  const { t } = useTranslation('page_team')
  const { count, runs } = leftOutRuns(sim)
  if (!count) return null
  const [stance, ...others] = new Set(runs.map((run) => run.stance))
  return (
    <PlayWarning
      Icon={TimerOffRoundedIcon}
      title={leftOutTitle(t, count)}
      actions={runs.map(({ characterKey, actions }, i) => ({
        key: String(i),
        characterKey,
        text: actions.map((a) => a.text).join(' '),
      }))}
      hint={
        stance && !others.length
          ? t('teamOpt.writer.leftOutStance', {
              defaultValue: 'Skipped: {{stance}} ends first',
              stance,
            })
          : t(
              'teamOpt.writer.leftOutHint',
              'Skipped: their stance or Burst ends first'
            )
      }
      tip={t(
        'teamOpt.writer.leftOutTip',
        'At this player skill each press comes a little later, so the stance or Burst these are written for ends before you get to them. They are skipped, as you would in game rather than attack without it, and the time and DPS are without them. Write fewer actions into it, or let Search rotations find what fits this player skill.'
      )}
    />
  )
}
