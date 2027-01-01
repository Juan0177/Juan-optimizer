import type {
  BurstPace,
  BurstPaces,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { BurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded'
import { Box, Popover, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { TimingButton } from './RotationTiming'
import { Setting } from './SearchSettings'
import { Segmented, type } from './ui'

const paceOf = (every: number | undefined): BurstPace | undefined =>
  every === 1 ? 'every' : every === 2 ? 'other' : undefined

/** How often each member uses its Burst in the rotations a search finds; not set: as it finds best */
export function BurstPaceSetting({
  names,
  paces,
  fixed = {},
  onPaces,
  disabled,
}: {
  names: readonly RotationMember[]
  paces: BurstPaces
  /** Set by hand on the ER calculator: those are played so whatever a search writes */
  fixed?: BurstEvery
  onPaces: (paces: BurstPaces) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const title = t('teamOpt.search.bursts', 'Bursts')
  const label: Record<BurstPace | 'auto', string> = {
    auto: t('teamOpt.search.burstsAuto', 'Auto'),
    every: t('teamOpt.search.burstsEvery', 'Every rotation'),
    other: t('teamOpt.search.burstsOther', 'Every other'),
  }
  const isFixed = (key: CharacterKey) => fixed[key] !== undefined
  const set = (['every', 'other'] as const).flatMap((pace) => {
    const whose = names.filter(
      ({ characterKey: key }) => !isFixed(key) && paces[key] === pace
    )
    return whose.length
      ? [`${label[pace]}: ${whose.map(({ name }) => name).join(', ')}`]
      : []
  })
  const setPace = (key: CharacterKey, pace: BurstPace | 'auto') => {
    const { [key]: _, ...others } = paces
    onPaces(pace === 'auto' ? others : { ...others, [key]: pace })
  }
  return (
    <Setting label={title}>
      <TimingButton
        variant="field"
        opens="dialog"
        Icon={AutoAwesomeRoundedIcon}
        label={set[0] ?? label.auto}
        aside={set[1]}
        name={title}
        edited={!!set.length}
        open={!!anchor}
        disabled={disabled}
        onClick={setAnchor}
      />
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
              width: 440,
              maxWidth: 'calc(100vw - 32px)',
              mt: 0.5,
              p: 2,
              display: 'grid',
              gap: 1.25,
            },
          },
        }}
      >
        <Typography sx={{ ...type.label, whiteSpace: 'normal' }}>
          {t(
            'teamOpt.search.burstsTip',
            'How often each character uses its Burst in the rotations it finds. Auto: as often as deals the most.'
          )}
        </Typography>
        {names.map(({ characterKey: key, name }) => (
          <Box
            key={key}
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '26px minmax(0, 1fr)',
                sm: '26px minmax(0, 1fr) auto',
              },
              alignItems: 'center',
              columnGap: 1,
              rowGap: 0.75,
              // (on phones the choices take the line below the name)
              '& > [role=radiogroup]': {
                gridColumn: { xs: '1 / -1', sm: 'auto' },
              },
            }}
          >
            <MemberAvatar characterKey={key} size={26} />
            <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>
              {name}
            </Typography>
            <Segmented
              size="small"
              fullWidth
              value={isFixed(key) ? paceOf(fixed[key]) : (paces[key] ?? 'auto')}
              onChange={(pace) => setPace(key, pace)}
              aria-label={name}
              options={(['auto', 'every', 'other'] as const).map((pace) => ({
                value: pace,
                label: label[pace],
                disabled: isFixed(key),
                tip: isFixed(key)
                  ? t(
                      'teamOpt.search.burstsFixed',
                      'Set by hand on the ER calculator'
                    )
                  : undefined,
              }))}
            />
          </Box>
        ))}
      </Popover>
    </Setting>
  )
}
