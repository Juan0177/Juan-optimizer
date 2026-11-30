import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import {
  CardThemed,
  DropdownButton,
  ImgIcon,
} from '@genshin-optimizer/common/ui'
import { artifactDefIcon } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey, SetNum } from '@genshin-optimizer/gi/consts'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import {
  ArtifactSetName,
  ArtifactSetTooltip,
  SetEffectDisplay,
} from '@genshin-optimizer/gi/ui'
import ClearIcon from '@mui/icons-material/Clear'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import InfoIcon from '@mui/icons-material/Info'
import {
  Box,
  Button,
  ButtonGroup,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useCallback, useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../../BuildTcContext'

export function ArtifactSetEditor({
  setKey,
  remaining,
  disabled = false,
  compact = false,
}: {
  setKey: ArtifactSetKey
  remaining: number
  disabled?: boolean
  compact?: boolean
}) {
  const { t } = useTranslation(['page_team', 'page_character'])
  const {
    buildTc: {
      artifact: { sets },
    },
    setBuildTc,
  } = useContext(BuildTcContext)
  const value = sets[setKey]
  const setValue = useCallback(
    (value: 1 | 2 | 4) => {
      setBuildTc((buildTc) => {
        buildTc.artifact.sets[setKey] = value
      })
    },
    [setBuildTc, setKey]
  )
  const deleteValue = useCallback(() => {
    setBuildTc((buildTc) => {
      const { [setKey]: _, ...rest } = buildTc.artifact.sets
      buildTc.artifact.sets = rest
    })
  }, [setBuildTc, setKey])
  const artifactSheet = getArtSheet(setKey)

  /* Assumes that all conditionals are from 4-Set. needs to change if there are 2-Set conditionals */
  const condNums = useMemo(() => {
    if (!value || value < 2) return []
    return Object.keys(artifactSheet.setEffects).filter(
      (setNumKey) =>
        +setNumKey <= value &&
        artifactSheet.setEffects[setNumKey]?.document.some(
          (doc) => 'states' in doc
        )
    )
  }, [artifactSheet, value])

  const tiers = Object.keys(artifactSheet.setEffects)
    .map(Number)
    .filter((tier): tier is 1 | 2 | 4 => tier === 1 || tier === 2 || tier === 4)
  if (compact)
    return (
      <Stack
        direction="row"
        alignItems="center"
        spacing={0.75}
        sx={{
          minWidth: 0,
          minHeight: 45,
          px: 0.75,
          py: 0.5,
          borderRadius: 1.5,
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <ArtifactSetTooltip setKey={setKey} numInSet={value}>
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.75}
            tabIndex={0}
            sx={{ flex: 1, minWidth: 0 }}
          >
            <Box
              component="img"
              src={artifactDefIcon(setKey)}
              alt=""
              sx={{ width: 25, height: 25, flexShrink: 0 }}
            />
            <Typography
              variant="body2"
              sx={{
                fontWeight: 550,
                fontSize: 13,
                lineHeight: 1.35,
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: 2,
                overflow: 'hidden',
              }}
            >
              <ArtifactSetName setKey={setKey} />
            </Typography>
          </Stack>
        </ArtifactSetTooltip>
        {tiers.length > 1 ? (
          <TextField
            select
            size="small"
            value={value ?? ''}
            onChange={(event) =>
              setValue(Number(event.target.value) as 1 | 2 | 4)
            }
            disabled={disabled}
            SelectProps={{
              inputProps: {
                'aria-label': t('teamOpt.directStats.setPieces', 'Set pieces'),
              },
            }}
            sx={{
              flexShrink: 0,
              '& .MuiSelect-select': {
                fontSize: 12,
                px: 0.75,
                py: 0.5,
                fontWeight: 600,
              },
            }}
          >
            {tiers.map((tier) => (
              <MenuItem
                key={tier}
                value={tier}
                disabled={tier > remaining + (value ?? 0)}
              >
                {t('teamOpt.directStats.pieces', '{{count}} pc', {
                  count: tier,
                })}
              </MenuItem>
            ))}
          </TextField>
        ) : (
          <Typography
            sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}
          >
            {t('teamOpt.directStats.pieces', '{{count}} pc', { count: value })}
          </Typography>
        )}
        <IconButton
          size="small"
          onClick={deleteValue}
          disabled={disabled}
          aria-label={t('teamOpt.directStats.removeSet', 'Remove artifact set')}
          sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
        >
          <CloseRoundedIcon sx={{ fontSize: 17 }} />
        </IconButton>
      </Stack>
    )

  return (
    <CardThemed bgt="light">
      <Box display="flex">
        <ArtifactSetTooltip setKey={setKey} numInSet={value}>
          <Box flexGrow={1} p={1} display="flex" gap={1} alignItems="center">
            <ImgIcon size={2} src={artifactDefIcon(setKey)} />
            <Box>
              <ArtifactSetName setKey={setKey} />
            </Box>
            <InfoIcon {...iconInlineProps} />
          </Box>
        </ArtifactSetTooltip>
        <ButtonGroup>
          <DropdownButton
            size="small"
            title={
              <Box whiteSpace="nowrap">
                {t('page_character:tabTheorycraft.setPieces', {
                  defaultValue: '{{count}}-set',
                  count: value ?? 0,
                })}
              </Box>
            }
            disabled={disabled}
          >
            {tiers.map((setKey) => (
              <MenuItem
                key={setKey}
                disabled={value === setKey || setKey > remaining + (value ?? 0)}
                onClick={() => setValue(setKey as 1 | 2 | 4)}
              >
                {t('page_character:tabTheorycraft.setPieces', {
                  defaultValue: '{{count}}-set',
                  count: setKey,
                })}
              </MenuItem>
            ))}
          </DropdownButton>
          <Button
            color="error"
            size="small"
            onClick={deleteValue}
            disabled={disabled}
          >
            <ClearIcon />
          </Button>
        </ButtonGroup>
      </Box>
      {!!condNums.length && (
        <Stack spacing={1} sx={{ p: 1 }}>
          {condNums.map((setNumKey) => (
            <SetEffectDisplay
              key={setNumKey}
              setKey={setKey}
              setNumKey={Number.parseInt(setNumKey) as SetNum}
              hideHeader
              disabled={disabled}
            />
          ))}
        </Stack>
      )}
    </CardThemed>
  )
}
