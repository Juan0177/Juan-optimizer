import { statName, weaponStatTexts } from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../BuildTcContext'
import { TcWeaponFields } from '../../../TeamOptimize/TcWeaponFields'
import { numSx, Panel, type } from '../../../TeamOptimize/ui'

/** The build's weapon, and the stats it gives at its level */
export function WeaponEditorCard({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation('page_team')
  const {
    buildTc: { weapon },
  } = useContext(BuildTcContext)
  return (
    <Panel
      title={t('teamOpt.directStats.weapon', 'Weapon')}
      actions={weaponStatTexts(weapon).map(({ key, text }) => (
        <Typography key={key} component="span" sx={{ ...type.label, ...numSx }}>
          {statName(key)}{' '}
          <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
            {text}
          </Box>
        </Typography>
      ))}
    >
      <TcWeaponFields disabled={disabled} />
    </Panel>
  )
}
