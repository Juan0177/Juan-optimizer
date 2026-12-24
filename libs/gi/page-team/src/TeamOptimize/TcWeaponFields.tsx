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
import { Box, MenuItem, Stack, TextField } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../BuildTcContext'
import { CharacterWeaponPicker } from './KqmWeaponLock'
import { numSx } from './ui'

/** A typed-in build's weapon, its level and refinement */
export function TcWeaponFields({ disabled = false }: { disabled?: boolean }) {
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
      component="fieldset"
      disabled={disabled}
      spacing={1}
      sx={{ border: 0, p: 0, m: 0, minWidth: 0, opacity: disabled ? 0.6 : 1 }}
    >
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
          level={weapon.level}
          ascension={weapon.ascension}
          setBoth={setWeapon}
          useLow={!canRefine}
          disabled={disabled}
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
            disabled={disabled}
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
  )
}
