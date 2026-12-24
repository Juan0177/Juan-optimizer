import { Stack, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { ArtifactSetsEditor } from '../CharacterDisplay/Tabs/TabTheorycraft/ArtifactMainStatAndSetEditor/ArtifactSetsEditor'
import { TcWeaponFields } from './TcWeaponFields'
import { hairline, insetSx, type } from './ui'

export function DirectStatsEquipment() {
  const { t } = useTranslation('page_team')
  return (
    <Stack
      component="section"
      aria-labelledby="direct-stats-gear"
      spacing={1.5}
      sx={{ ...insetSx, p: { xs: 1.5, sm: 2 }, minWidth: 0 }}
    >
      <Typography component="h3" id="direct-stats-gear" sx={type.section}>
        {t('teamOpt.directStats.equipment', 'Equipment')}
      </Typography>
      <Stack spacing={1}>
        <Typography component="h4" sx={type.title}>
          {t('teamOpt.directStats.weapon', 'Weapon')}
        </Typography>
        <TcWeaponFields />
      </Stack>
      <Stack spacing={1} sx={{ borderTop: hairline, pt: 1.5 }}>
        <Typography component="h4" sx={type.title}>
          {t('teamOpt.directStats.sets', 'Artifact sets')}
        </Typography>
        <ArtifactSetsEditor />
      </Stack>
      <Typography sx={type.label}>
        {t(
          'teamOpt.directStats.effectsHint',
          'Weapon and set effects apply during the rotation.'
        )}
      </Typography>
    </Stack>
  )
}
