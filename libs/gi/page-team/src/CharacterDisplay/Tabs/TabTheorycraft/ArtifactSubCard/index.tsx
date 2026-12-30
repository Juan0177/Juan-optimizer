import { DropdownButton } from '@genshin-optimizer/common/ui'
import type {
  ArtifactRarity,
  SubstatTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  artSubstatRollData,
  substatTypeKeys,
} from '@genshin-optimizer/gi/consts'
import { getSubstatValue } from '@genshin-optimizer/gi/util'
import TuneIcon from '@mui/icons-material/Tune'
import { Box, Button, MenuItem, Tooltip, Typography } from '@mui/material'
import { useCallback, useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactBenchmarks } from '../../../../Benchmark/ArtifactBenchmarks'
import { tcGear } from '../../../../Benchmark/rating'
import { BuildTcContext } from '../../../../BuildTcContext'
import { hairline, numSx, Panel, type } from '../../../../TeamOptimize/ui'
import { gearNoteSx } from '../../TabOverview/gearNoteSx'
import { rowMenuSx } from '../fieldSx'
import { ArtifactAllSubstatEditor } from './ArtifactAllSubstatEditor'
import { ArtifactSubstatEditor, substatRowSx } from './ArtifactSubstatEditor'

/** The build's substats: each one's total or rolls, typed or stepped */
export function ArtifactSubCard({
  maxTotalRolls,
  disabled = false,
}: {
  maxTotalRolls: number
  disabled?: boolean
}) {
  const { t } = useTranslation('page_character')
  const { buildTc, setBuildTc } = useContext(BuildTcContext)
  const {
    type: substatsType,
    stats: substats,
    rarity,
  } = buildTc.artifact.substats
  const gear = useMemo(() => tcGear(buildTc), [buildTc])
  const setSubstatsType = useCallback(
    (t: SubstatTypeKey) => {
      setBuildTc((charTC) => {
        charTC.artifact.substats.type = t
      })
    },
    [setBuildTc]
  )
  const setRarity = useCallback(
    (r: ArtifactRarity) => {
      setBuildTc((charTC) => {
        charTC.artifact.substats.rarity = r
      })
    },
    [setBuildTc]
  )

  const rv =
    Object.entries(substats).reduce(
      (t, [k, v]) => t + v / getSubstatValue(k),
      0
    ) * 100
  const rolls = Object.entries(substats).reduce(
    (t, [k, v]) => t + v / getSubstatValue(k, rarity, substatsType),
    0
  )
  /** Per-substat sliders and roll limits (the limits only matter to "Best roll distribution") */
  const [detailed, setDetailed] = useState(false)
  const { high, numUpgrades } = artSubstatRollData[rarity]
  const over = rolls > (high + numUpgrades) * 5
  return (
    <Panel
      title={t('tabTheorycraft.substats', 'Substats')}
      info={t(
        'tabTheorycraft.substatsInfo',
        'What the substats of the five artifacts add up to. Type a total, or add and take away rolls.'
      )}
      actions={
        <Tooltip
          arrow
          placement="top"
          title={t('tabTheorycraft.rollsHeld', {
            defaultValue: 'These artifacts hold up to {{value}} rolls',
            value: maxTotalRolls,
          })}
        >
          <Typography
            component="span"
            sx={{
              ...type.label,
              ...numSx,
              color: over ? 'error.main' : 'text.secondary',
            }}
          >
            {t('tabTheorycraft.rollsUsed', {
              defaultValue: '{{rolls}} rolls · RV {{rv}}%',
              rolls: rolls.toFixed(0),
              rv: rv.toFixed(),
            })}
          </Typography>
        </Tooltip>
      }
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
        <DropdownButton
          size="small"
          variant="outlined"
          color="inherit"
          sx={{ ...rowMenuSx, flex: '1 1 150px' }}
          title={t(`tabTheorycraft.substatType.${substatsType}`)}
          disabled={disabled}
        >
          {substatTypeKeys.map((st) => (
            <MenuItem
              key={st}
              disabled={substatsType === st}
              onClick={() => setSubstatsType(st)}
            >
              {t(`tabTheorycraft.substatType.${st}`)}
            </MenuItem>
          ))}
        </DropdownButton>
        <DropdownButton
          size="small"
          variant="outlined"
          color="inherit"
          sx={rowMenuSx}
          title={`${rarity}★`}
          disabled={disabled}
        >
          {([5, 4, 3] as const).map((r) => (
            <MenuItem
              key={r}
              disabled={rarity === r}
              onClick={() => setRarity(r)}
            >
              {r}★
            </MenuItem>
          ))}
        </DropdownButton>
        <Tooltip
          arrow
          describeChild
          placement="top"
          title={t(
            'tabTheorycraft.fineTuneHint',
            'Sliders, the all-substats row and the roll limit of each substat (what "Best roll distribution" may add)'
          )}
        >
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            startIcon={<TuneIcon />}
            onClick={() => setDetailed((d) => !d)}
            aria-pressed={detailed}
            sx={{
              height: 32,
              ...(detailed && { borderColor: 'primary.main' }),
            }}
          >
            {t('tabTheorycraft.fineTune', 'Sliders & limits')}
          </Button>
        </Tooltip>
      </Box>
      {detailed && <ArtifactAllSubstatEditor disabled={disabled} />}
      <Box
        aria-hidden
        sx={{
          ...substatRowSx,
          py: 0.5,
          borderBottom: hairline,
          '& > span': { ...type.label, textAlign: 'right' },
        }}
      >
        <span />
        <span>{t('tabTheorycraft.columnTotal', 'Total')}</span>
        <Box component="span" sx={{ '&&': { textAlign: 'center' } }}>
          {t('tabTheorycraft.columnRolls', 'Rolls')}
        </Box>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'block' } }}>
          RV
        </Box>
      </Box>
      <Box sx={{ pt: 0.5 }}>
        {Object.keys(substats).map((k) => (
          <ArtifactSubstatEditor
            key={k}
            statKey={k}
            disabled={disabled}
            detailed={detailed}
          />
        ))}
      </Box>
      {/* (the rolls above are of the size chosen there, not average ones) */}
      {gear && (
        <ArtifactBenchmarks gear={gear} perStat={false} sx={gearNoteSx} />
      )}
    </Panel>
  )
}
