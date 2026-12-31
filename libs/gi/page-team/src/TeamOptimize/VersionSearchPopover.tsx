import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { likelyMain } from '@genshin-optimizer/engine/optimizers/rotation'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Popover,
  Typography,
} from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { searchesSeconds } from './kqmVersionQueue'
import type { VersionSearch } from './kqmVersionSearch'
import { memberNamesOf } from './memberNames'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import { MainDpsSetting, TimeLimitSetting } from './SearchSettings'
import { hairline, numSx, tokens, type } from './ui'
import { aboutTime } from './VersionSearchStatus'
import { hasRotation } from './versionRows'
import { SEARCH_SECONDS, useSearchSeconds } from './versionSearchTime'

/** What a search does, for an ⓘ */
export function useVersionSearchInfo() {
  const { t } = useTranslation('page_team')
  return t(
    'teamOpt.versions.findInfo',
    'It plays thousands of rotations with the main DPS on the field, works out how each good one begins, and keeps the best with builds of its own. The rotation a team has now stays when nothing beats it. It goes on in the background: you can keep working.'
  )
}

/** Starts the search for one team's best rotation, or for each of several */
export function VersionSearchPopover({
  anchor,
  ids,
  originalId,
  onStart,
  onClose,
}: {
  anchor: HTMLElement
  /** The teams it is for, without the original when that is up to the player (`originalId`) */
  ids: readonly string[]
  originalId?: string
  onStart: (ids: string[], search: VersionSearch) => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const info = useVersionSearchInfo()
  const [seconds, setSeconds] = useSearchSeconds()
  // (the original's own rotation stays unless another is asked for)
  const [withOriginal, setWithOriginal] = useState(
    () => !!originalId && !hasRotation(database, originalId)
  )
  const teams = originalId && withOriginal ? [originalId, ...ids] : [...ids]
  const single = !originalId && ids.length === 1 ? ids[0] : undefined
  const { names, likely } = useMemo(() => {
    if (!single) return { names: [], likely: undefined }
    const names = memberNamesOf(teamOptMembers(database, single), i18n, gender)
    const { text } = writtenRotationOf(database, kqmRotationId(single))
    return { names, likely: likelyMain(text, names) }
  }, [database, single, i18n, gender])
  const [main, setMain] = useState(likely)
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={onClose}
      anchorOrigin={{
        vertical: single ? 'bottom' : 'top',
        horizontal: 'right',
      }}
      transformOrigin={{
        vertical: single ? 'top' : 'bottom',
        horizontal: 'right',
      }}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-label': t(
            'teamOpt.versions.findRotation',
            'Find its best rotation'
          ),
          sx: {
            my: 0.75,
            p: 2,
            width: 340,
            maxWidth: 'calc(100vw - 24px)',
            bgcolor: tokens.raised,
            backgroundImage: 'none',
            border: hairline,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.75,
          },
        },
      }}
    >
      <Typography
        component="h3"
        sx={{
          ...type.title,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          '& .MuiSvgIcon-root': { fontSize: 17, color: 'text.secondary' },
        }}
      >
        {single
          ? t('teamOpt.versions.findRotation', 'Find its best rotation')
          : t('teamOpt.versions.findEach', 'Find each team’s best rotation')}
        <InfoTooltipInline title={info} />
      </Typography>
      {main && <MainDpsSetting names={names} main={main} onMain={setMain} />}
      <TimeLimitSetting
        label={
          single
            ? undefined
            : t('teamOpt.versions.timePerTeam', 'Time limit per team')
        }
        budget={seconds}
        budgets={SEARCH_SECONDS}
        onBudget={setSeconds}
      />
      {originalId && (
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={withOriginal}
              onChange={(_, checked) => setWithOriginal(checked)}
            />
          }
          label={t(
            'teamOpt.versions.findOriginal',
            'Look for the original’s too'
          )}
          sx={{
            my: -0.75,
            columnGap: 0.5,
            '& .MuiFormControlLabel-label': type.body,
          }}
        />
      )}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography sx={{ ...type.label, ...numSx }}>
          {aboutTime(t, searchesSeconds(teams.length, seconds))}
        </Typography>
        <Button
          variant="contained"
          startIcon={<AutoFixHighIcon sx={{ fontSize: '17px !important' }} />}
          disabled={!teams.length}
          onClick={() => {
            onStart(teams, { seconds, ...(main && { main }) })
            onClose()
          }}
          sx={giCtaSx}
        >
          {single
            ? t('teamOpt.versions.findOne', 'Find rotation')
            : t('teamOpt.versions.findSeveral', {
                defaultValue_one: 'Find {{count}} rotation',
                defaultValue_other: 'Find {{count}} rotations',
                count: teams.length,
              })}
        </Button>
      </Box>
    </Popover>
  )
}
