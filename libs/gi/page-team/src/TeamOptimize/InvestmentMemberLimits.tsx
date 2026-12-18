import { weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys, signatureWeapons } from '@genshin-optimizer/gi/consts'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { WeaponName } from '@genshin-optimizer/gi/ui'
import { Box, MenuItem, Select, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { type InvestmentCap, MAX_CONS } from './consInvestment'
import { numSx, type } from './ui'

/** The 5★ weapons a member can pull for: its signature first, then the others of its type */
export function pullWeaponChoices(characterKey: CharacterKey): WeaponKey[] {
  const weaponType = getCharWeaponType(characterKey)
  const signature = signatureWeapons[characterKey]
  const others = allWeaponKeys.filter(
    (key) =>
      key !== signature &&
      getWeaponStat(key).rarity === 5 &&
      getWeaponStat(key).weaponType === weaponType
  )
  return signature ? [signature, ...others] : others
}

const selectSx = {
  height: 26,
  fontSize: 12,
  '& .MuiSelect-select': { py: 0.25, pl: 1, display: 'flex', gap: 0.5 },
} as const

/**
 * A member's limits in the investment comparison (Options): the highest constellation pulled for,
 * the 5★ weapon its refinements are pulled on (its signature unless another is chosen), and the
 * highest refinement
 */
export function InvestmentMemberLimits({
  characterKey,
  baseCons,
  baseSig,
  consAllowed,
  withSig,
  weapon,
  cap,
  onCap,
  onWeapon,
}: {
  characterKey: CharacterKey
  baseCons: number
  baseSig: number
  /** Whether its constellations are pulled for (a 5★, or a 4★ with 4★ constellations on) */
  consAllowed: boolean
  /** Whether weapon refinements are pulled for */
  withSig: boolean
  weapon?: WeaponKey
  cap: InvestmentCap
  onCap: (cap: InvestmentCap) => void
  onWeapon: (weapon: WeaponKey | undefined) => void
}) {
  const { t } = useTranslation('page_team')
  const showCons = consAllowed && baseCons < MAX_CONS
  const choices = withSig ? pullWeaponChoices(characterKey) : []
  const showRefinement = !!weapon && baseSig < 5
  if (!showCons && !choices.length) return null
  const upTo = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => from + i + 1)
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.75,
        pl: 3.75,
        pb: 0.5,
      }}
    >
      <Typography component="span" sx={{ ...type.label, fontSize: 11.5 }}>
        {t('teamOpt.invest.upTo', 'Up to')}
      </Typography>
      {showCons && (
        <Select
          size="small"
          value={cap.cons ?? MAX_CONS}
          onChange={(e) => onCap({ ...cap, cons: Number(e.target.value) })}
          inputProps={{
            'aria-label': t('teamOpt.invest.upToCons', 'Highest constellation'),
          }}
          sx={{ ...selectSx, ...numSx }}
        >
          {upTo(baseCons, MAX_CONS).map((c) => (
            <MenuItem key={c} value={c} sx={{ fontSize: 12.5 }}>
              C{c}
            </MenuItem>
          ))}
        </Select>
      )}
      {!!choices.length && (
        <Select
          size="small"
          displayEmpty
          value={weapon ?? ''}
          onChange={(e) =>
            onWeapon((e.target.value as WeaponKey | '') || undefined)
          }
          inputProps={{
            'aria-label': t('teamOpt.invest.pullWeapon', 'Weapon to pull'),
          }}
          renderValue={(key) =>
            key ? (
              <>
                <Box
                  component="img"
                  src={weaponAsset(key as WeaponKey, true)}
                  alt=""
                  sx={{ width: 18, height: 18 }}
                />
                <Box
                  component="span"
                  sx={{
                    maxWidth: 120,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  <WeaponName weaponKey={key as WeaponKey} />
                </Box>
              </>
            ) : (
              t('teamOpt.invest.noWeapon', 'No weapon')
            )
          }
          sx={{ ...selectSx, maxWidth: 176 }}
          MenuProps={{ slotProps: { paper: { sx: { maxHeight: 320 } } } }}
        >
          <MenuItem value="" sx={{ fontSize: 12.5 }}>
            {t('teamOpt.invest.noWeapon', 'No weapon')}
          </MenuItem>
          {choices.map((key) => (
            <MenuItem key={key} value={key} sx={{ fontSize: 12.5, gap: 0.75 }}>
              <Box
                component="img"
                src={weaponAsset(key, true)}
                alt=""
                sx={{ width: 20, height: 20 }}
              />
              <WeaponName weaponKey={key} />
              {key === signatureWeapons[characterKey] && (
                <Typography
                  component="span"
                  sx={{ ...type.label, fontSize: 11, ml: 'auto', pl: 1 }}
                >
                  {t('teamOpt.invest.signature', 'Signature')}
                </Typography>
              )}
            </MenuItem>
          ))}
        </Select>
      )}
      {showRefinement && (
        <Select
          size="small"
          value={cap.refinement ?? 5}
          onChange={(e) =>
            onCap({ ...cap, refinement: Number(e.target.value) })
          }
          inputProps={{
            'aria-label': t(
              'teamOpt.invest.upToRefinement',
              'Highest refinement'
            ),
          }}
          sx={{ ...selectSx, ...numSx }}
        >
          {upTo(baseSig, 5).map((r) => (
            <MenuItem key={r} value={r} sx={{ fontSize: 12.5 }}>
              R{r}
            </MenuItem>
          ))}
        </Select>
      )}
    </Box>
  )
}
