import { CardThemed } from '@genshin-optimizer/common/ui'
import { isCounted, setCounted } from '@genshin-optimizer/gi/usage'
import { FormControlLabel, Switch, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Whether this browser's visits are counted (libs/gi/usage), and what that means */
export function UsageCard() {
  const { t } = useTranslation('settings')
  const [on, setOn] = useState(isCounted)
  return (
    <CardThemed bgt="light" sx={{ px: 2, py: 1.25 }}>
      <FormControlLabel
        control={
          <Switch
            checked={on}
            onChange={(_, next) => {
              setCounted(next)
              setOn(next)
            }}
          />
        }
        label={t('usage.label', 'Count my visits')}
      />
      <Typography variant="body2" color="text.secondary">
        {t(
          'usage.detail',
          'Tells the developer which pages and features are used, and of errors, so they can be fixed. No cookies, no ID for you, and nothing of your data or what you type.'
        )}
      </Typography>
    </CardThemed>
  )
}
