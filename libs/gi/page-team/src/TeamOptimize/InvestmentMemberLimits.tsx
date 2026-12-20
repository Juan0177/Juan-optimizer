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
  height: 30,
  width: '100%',
  fontSize: 12.5,
  '& .MuiSelect-select': {
    py: 0.25,
    pl: 1,
    display: 'flex',
    alignItems: 'center',
    gap: 0.75,
    minWidth: 0,
  },
} as const

/** The grid columns of the Options dialog's member rows (and their header) */
export const limitColumns = {
  xs: 'minmax(0, 1fr) minmax(0, 1fr)',
  sm: 'minmax(170px, 1fr) 104px minmax(200px, 260px) 104px',
} as const

/**
 * A member's limits in the investment comparison (Options), as three cells of its row: the
 * highest constellation pulled for, the 5★ weapon its refinements are pulled on (its signature
 * unless another is chosen) and the highest refinement; "—" where one doesn't apply
 */
export function InvestmentLimitCells({
  characterKey,
  baseCons,
  baseSig,
  consAllowed,
  withSig,
  weaponsOn,
  weapon,
  cap,
  disabled,
  onCap,
  onWeapon,
}: {
  characterKey: CharacterKey
  baseCons: number
  baseSig: number
  /** Whether its constellations are pulled for (a 5★, or a 4★ with 4★ constellations on) */
  consAllowed: boolean
  /** Whether it can be pulled a weapon for (one is left to refine) */
  withSig: boolean
  /** Whether the comparison pulls weapon refinements now (off: its weapon and limit kept, dimmed) */
  weaponsOn: boolean
  weapon?: WeaponKey
  cap: InvestmentCap
  /** Left out of the comparison: shown, not changed */
  disabled?: boolean
  onCap: (cap: InvestmentCap) => void
  onWeapon: (weapon: WeaponKey | undefined) => void
}) {
  const { t } = useTranslation('page_team')
  const showCons = consAllowed && baseCons < MAX_CONS
  const choices = withSig ? pullWeaponChoices(characterKey) : []
  const showRefinement = withSig && !!weapon && baseSig < 5
  const weaponDisabled = disabled || !weaponsOn
  const upTo = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => from + i + 1)
  const none = (
    <Typography component="span" sx={{ ...type.label, fontSize: 12, pl: 1 }}>
      —
    </Typography>
  )
  return (
    <>
      <Box sx={{ minWidth: 0 }}>
        {showCons ? (
          <Select
            size="small"
            disabled={disabled}
            value={cap.cons ?? MAX_CONS}
            onChange={(e) => onCap({ ...cap, cons: Number(e.target.value) })}
            inputProps={{
              'aria-label': t(
                'teamOpt.invest.upToCons',
                'Highest constellation'
              ),
            }}
            sx={{ ...selectSx, ...numSx }}
          >
            {upTo(baseCons, MAX_CONS).map((c) => (
              <MenuItem key={c} value={c} sx={{ fontSize: 12.5 }}>
                {t('teamOpt.invest.upToC', { defaultValue: 'Up to C{{c}}', c })}
              </MenuItem>
            ))}
          </Select>
        ) : (
          none
        )}
      </Box>
      {/* (on a phone: under the constellation and refinement limits, the row's whole width) */}
      <Box
        sx={{
          minWidth: 0,
          gridColumn: { xs: '1 / -1', sm: 'auto' },
          order: { xs: 1, sm: 0 },
        }}
      >
        {choices.length ? (
          <Select
            size="small"
            disabled={weaponDisabled}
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
                    sx={{ width: 20, height: 20, flexShrink: 0 }}
                  />
                  <Box
                    component="span"
                    sx={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <WeaponName weaponKey={key as WeaponKey} />
                  </Box>
                </>
              ) : (
                t('teamOpt.invest.noWeapon', 'No weapon')
              )
            }
            sx={selectSx}
            MenuProps={{ slotProps: { paper: { sx: { maxHeight: 360 } } } }}
          >
            <MenuItem value="" sx={{ fontSize: 12.5 }}>
              {t('teamOpt.invest.noWeapon', 'No weapon')}
            </MenuItem>
            {choices.map((key) => (
              <MenuItem
                key={key}
                value={key}
                sx={{ fontSize: 12.5, gap: 0.75 }}
              >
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
        ) : (
          none
        )}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        {showRefinement ? (
          <Select
            size="small"
            disabled={weaponDisabled}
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
                {t('teamOpt.invest.upToR', { defaultValue: 'Up to R{{r}}', r })}
              </MenuItem>
            ))}
          </Select>
        ) : (
          none
        )}
      </Box>
    </>
  )
}
