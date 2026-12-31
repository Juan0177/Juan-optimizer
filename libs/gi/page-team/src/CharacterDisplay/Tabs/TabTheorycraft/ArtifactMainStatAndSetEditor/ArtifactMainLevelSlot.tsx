import { DropdownButton, NumberInputLazy } from '@genshin-optimizer/common/ui'
import { getUnitStr } from '@genshin-optimizer/common/util'
import type {
  ArtifactRarity,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import { artMaxLevel, artSlotMainKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTcArtifactSlot } from '@genshin-optimizer/gi/db'
import { SlotIcon } from '@genshin-optimizer/gi/svgicons'
import { StatColoredWithUnit } from '@genshin-optimizer/gi/ui'
import {
  artFigureText,
  getMainStatDisplayValue,
} from '@genshin-optimizer/gi/util'
import { Box, InputAdornment, MenuItem, Typography } from '@mui/material'
import { useCallback, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../../BuildTcContext'
import { numSx } from '../../../../TeamOptimize/ui'
import { fieldSx, rowMenuSx } from '../fieldSx'

/** One piece: its main stat, rarity, level, and what the main stat comes to */
export function ArtifactMainLevelSlot({
  slotKey,
  disabled = false,
}: {
  slotKey: ArtifactSlotKey
  disabled?: boolean
}) {
  const { t } = useTranslation(['artifact', 'page_team'])
  const {
    buildTc: {
      artifact: { slots },
    },
    setBuildTc,
  } = useContext(BuildTcContext)
  const { level, statKey, rarity, isEmpty } = slots[slotKey]
  const keys = artSlotMainKeys[slotKey]
  const setSlot = useCallback(
    (action: Partial<BuildTcArtifactSlot>) => {
      setBuildTc((buildTc) => {
        const { isEmpty: _, ...slot } = buildTc.artifact.slots[slotKey]
        buildTc.artifact.slots[slotKey] = { ...slot, ...action }
      })
    },
    [setBuildTc, slotKey]
  )
  const setRarity = useCallback(
    (r: ArtifactRarity) => {
      const mLvl = artMaxLevel[r] ?? 0
      if (level > mLvl) setSlot({ rarity: r, level: mLvl })
      else setSlot({ rarity: r })
    },
    [level, setSlot]
  )
  const unit = getUnitStr(statKey)

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: '20px minmax(0, 1fr) 50px 50px 46px',
          sm: '22px minmax(0, 1fr) 58px 58px 52px',
        },
        alignItems: 'center',
        columnGap: { xs: 0.75, sm: 1 },
        minHeight: 38,
      }}
    >
      <Box
        title={t(`artifact:slotName.${slotKey}`)}
        sx={{ display: 'flex', color: 'text.secondary' }}
      >
        <SlotIcon slotKey={slotKey} iconProps={{ sx: { fontSize: 20 } }} />
      </Box>
      {keys.length === 1 ? (
        <Box sx={{ px: 1, fontSize: 13.5, fontWeight: 550 }}>
          <StatColoredWithUnit statKey={keys[0]} />
        </Box>
      ) : (
        <DropdownButton
          fullWidth
          size="small"
          variant="outlined"
          color="inherit"
          title={<StatColoredWithUnit statKey={statKey} />}
          disabled={disabled}
          sx={rowMenuSx}
        >
          {keys.map((msk) => (
            <MenuItem
              key={msk}
              disabled={statKey === msk}
              onClick={() => setSlot({ statKey: msk })}
            >
              <StatColoredWithUnit statKey={msk} />
            </MenuItem>
          ))}
        </DropdownButton>
      )}
      <DropdownButton
        size="small"
        variant="outlined"
        color="inherit"
        title={`${rarity}★`}
        disabled={disabled}
        sx={rowMenuSx}
      >
        {[5, 4, 3].map((r) => (
          <MenuItem
            key={r}
            disabled={rarity === r}
            onClick={() => setRarity(r as ArtifactRarity)}
          >
            {r}★
          </MenuItem>
        ))}
      </DropdownButton>
      <NumberInputLazy
        value={level}
        onChange={(l) => l !== level && setSlot({ level: l })}
        disabled={disabled}
        size="small"
        sx={fieldSx}
        inputProps={{
          max: artMaxLevel[rarity],
          min: 0,
          'aria-label': t('page_team:tc.level', 'Level'),
        }}
        InputProps={{
          startAdornment: <InputAdornment position="start">+</InputAdornment>,
        }}
      />
      <Typography
        sx={{ fontSize: 13.5, fontWeight: 600, textAlign: 'right', ...numSx }}
      >
        {artFigureText(
          isEmpty ? 0 : getMainStatDisplayValue(statKey, rarity, level),
          unit
        )}
        {unit}
      </Typography>
    </Box>
  )
}
