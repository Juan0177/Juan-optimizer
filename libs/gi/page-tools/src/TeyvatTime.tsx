import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import { SolidToggleButtonGroup } from '@genshin-optimizer/common/ui'
import { RESIN_RECH_MS } from '@genshin-optimizer/gi/consts'
import type { TimeZoneKey } from '@genshin-optimizer/gi/db'
import { timeZones } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { dateLocale } from '@genshin-optimizer/gi/i18n'
import { Box, ToggleButton, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { clock, serverClock } from './clocks'
import { Figures, Panel } from './Panel'
import { useNow } from './useNow'

/** The clock of a server and its daily reset */
export default function TeyvatTime() {
  const { t, i18n } = useTranslation('ui')
  const database = useDatabase()
  const { timeZoneKey } = useDataEntryBase(database.displayTool)
  const { time, untilReset } = serverClock(useNow(), timeZones[timeZoneKey])
  // juanlab: il nome del server tradotto ("Europe" è "Europa" in italiano)
  const zoneName = (key: TimeZoneKey) =>
    t(`tools.time.zone.${key.split(',')[0]}`, key)
  return (
    <Panel
      title={t('tools.serverTime', 'Server time')}
      end={
        <SolidToggleButtonGroup
          quiet
          exclusive
          size="small"
          value={timeZoneKey}
          aria-label={t('tools.server', 'Server')}
          onChange={(_, zone: TimeZoneKey | null) =>
            zone && database.displayTool.set({ timeZoneKey: zone })
          }
        >
          {(Object.keys(timeZones) as TimeZoneKey[]).map((zone) => (
            <ToggleButton key={zone} value={zone}>
              {zoneName(zone)}
            </ToggleButton>
          ))}
        </SolidToggleButtonGroup>
      }
    >
      <Box>
        <Typography
          sx={{
            fontSize: 40,
            fontWeight: 650,
            lineHeight: 1.15,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {/* juanlab: ora e data nella lingua scelta nel sito */}
          {time.toLocaleTimeString(dateLocale(i18n.language), {
            timeZone: 'UTC',
          })}
        </Typography>
        <Typography sx={{ mt: 0.5, fontSize: 14, color: 'text.secondary' }}>
          {time.toLocaleDateString(dateLocale(i18n.language), {
            timeZone: 'UTC',
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Typography>
      </Box>
      <Figures
        figures={[
          {
            name: t('tools.dailyReset', 'Daily reset in'),
            value: clock(untilReset),
          },
          {
            name: t('tools.resinUntilReset', 'Resin until then'),
            value: Math.floor(untilReset / RESIN_RECH_MS),
          },
        ]}
      />
    </Panel>
  )
}
