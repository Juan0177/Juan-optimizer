import {
  allRefinementKeys,
  allWeaponKeys,
  type RefinementKey,
  validateWeaponLevelAsc,
} from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import {
  getCharWeaponType,
  getWeaponStat,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import { WeaponLevelSelect } from '@genshin-optimizer/gi/ui'
import { Box, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../BuildTcContext'
import { ArtifactSetsEditor } from '../CharacterDisplay/Tabs/TabTheorycraft/ArtifactMainStatAndSetEditor/ArtifactSetsEditor'
import { CharacterWeaponPicker } from './KqmWeaponLock'
import { hairline, insetSx, numSx, type } from './ui'

export function DirectStatsEquipment() {
  const { t } = useTranslation('page_team')
  const {
    buildTc: { characterKey, weapon },
    setBuildTc,
  } = useContext(BuildTcContext)
  const weaponType = getCharWeaponType(characterKey)
  const weapons = useMemo(
    () =>
      allWeaponKeys
        .filter((key) => getWeaponStat(key)?.weaponType === weaponType)
        .map((key) => ({ key, refinement: 1 })),
    [weaponType]
  )
  const canRefine = weaponHasRefinement(weapon.key)
  const setWeapon = (fields: Partial<BuildTc['weapon']>) =>
    setBuildTc((build) => {
      build.weapon = { ...build.weapon, ...fields }
    })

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
        <CharacterWeaponPicker
          characterKey={characterKey}
          weapons={weapons}
          selected={weapon}
          onSelect={(key) => {
            if (!key) return
            setWeapon({
              key,
              ...validateWeaponLevelAsc(
                weapon.level,
                weapon.ascension,
                getWeaponStat(key).rarity
              ),
              refinement: weaponHasRefinement(key) ? weapon.refinement : 1,
            })
          }}
        />
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: canRefine
              ? 'minmax(110px, 1fr) minmax(103px, 0.52fr)'
              : '1fr',
            gap: 0.75,
          }}
        >
          <WeaponLevelSelect
            compact
            level={weapon.level}
            ascension={weapon.ascension}
            setBoth={setWeapon}
            useLow={!canRefine}
          />
          {canRefine && (
            <TextField
              size="small"
              select
              label={t('teamOpt.directStats.refinement', 'Refinement')}
              value={weapon.refinement}
              onChange={(event) =>
                setWeapon({
                  refinement: Number(event.target.value) as RefinementKey,
                })
              }
              sx={{ '& .MuiSelect-select': numSx }}
            >
              {allRefinementKeys.map((refinement) => (
                <MenuItem key={refinement} value={refinement}>
                  R{refinement}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Box>
      </Stack>
      <Stack spacing={1} sx={{ borderTop: hairline, pt: 1.5 }}>
        <Typography component="h4" sx={type.title}>
          {t('teamOpt.directStats.sets', 'Artifact sets')}
        </Typography>
        <ArtifactSetsEditor compact />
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
