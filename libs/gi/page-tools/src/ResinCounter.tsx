import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import { ImgIcon, NumberInputLazy } from '@genshin-optimizer/common/ui'
import { DAY_MS } from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import { RESIN_MAX } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { dateLocale } from '@genshin-optimizer/gi/i18n'
import { Box, Button, LinearProgress } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { clock, resinAt, withResin } from './clocks'
import { Figures, Panel } from './Panel'
import { useNow } from './useNow'

/** The most the game lets a player hold */
const RESIN_HELD_MAX = 2000
const STEPS = [-60, -40, -30, -20, -10, -1, 1, 60]

/** The player's resin, counted up from what it was when they set it */
export default function ResinCounter() {
  const { t, i18n } = useTranslation('ui')
  const database = useDatabase()
  const stored = useDataEntryBase(database.displayTool)
  const now = useNow()
  const count = resinAt(stored, now)
  const { resin, full, fullAt } = count
  const set = (to: number, options?: { spent: boolean }) =>
    database.displayTool.set(withResin(stored, to, Date.now(), options))
  // juanlab: data e ora nella lingua scelta nel sito (non in quella del browser)
  const fullTime = new Date(fullAt).toLocaleString(dateLocale(i18n.language), {
    // (within the week its day is enough)
    ...(Math.abs(now - fullAt) < 6 * DAY_MS
      ? { weekday: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  })
  return (
    <Panel
      title={t('tools.resin', 'Resin')}
      info={t(
        'tools.resinInfo',
        'Counts from the resin you set here, not from the game: the next one can come up to 8 minutes earlier than shown.'
      )}
    >
      <Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            fontSize: 24,
            fontWeight: 650,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <ImgIcon src={imgAssets.resin.fragile} size={1.6} />
          <NumberInputLazy
            value={resin}
            onChange={(to) => to !== resin && set(to)}
            size="small"
            inputProps={{
              min: 0,
              max: RESIN_HELD_MAX,
              'aria-label': t('tools.resinNow', 'Your resin'),
            }}
            sx={{
              width: 96,
              '& input': {
                py: 0.5,
                fontSize: 24,
                fontWeight: 650,
                textAlign: 'center',
              },
            }}
          />
          <Box component="span" sx={{ color: 'text.secondary' }}>
            / {RESIN_MAX}
          </Box>
        </Box>
        <LinearProgress
          variant="determinate"
          value={Math.min(100, (resin / RESIN_MAX) * 100)}
          aria-hidden
          sx={{
            mt: 1.5,
            height: 4,
            borderRadius: 2,
            bgcolor: 'divider',
            '& .MuiLinearProgress-bar': { bgcolor: 'text.secondary' },
          }}
        />
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        <Step onClick={() => set(0)} disabled={!resin}>
          0
        </Step>
        {STEPS.map((step) => (
          <Step
            key={step}
            onClick={() => set(resin + step, { spent: true })}
            disabled={step < 0 ? resin < -step : full}
          >
            {step < 0 ? `−${-step}` : `+${step}`}
          </Step>
        ))}
        <Step onClick={() => set(RESIN_MAX)} disabled={full}>
          {RESIN_MAX}
        </Step>
      </Box>
      <Figures
        figures={
          count.full
            ? [
                {
                  name: t('tools.resinFullSince', 'Full since'),
                  value: fullTime,
                },
              ]
            : [
                {
                  name: t('tools.resinNext', 'Next in'),
                  value: clock(count.nextAt - now),
                },
                {
                  name: t('tools.resinFullIn', 'Full in'),
                  value: clock(fullAt - now),
                },
                { name: t('tools.resinFullAt', 'Full at'), value: fullTime },
              ]
        }
      />
    </Panel>
  )
}

function Step(props: {
  onClick: () => void
  disabled: boolean
  children: string | number
}) {
  return (
    <Button
      size="small"
      variant="outlined"
      color="inherit"
      sx={{
        minWidth: 48,
        height: 32,
        px: 1,
        borderColor: 'divider',
        fontVariantNumeric: 'tabular-nums',
      }}
      {...props}
    />
  )
}
