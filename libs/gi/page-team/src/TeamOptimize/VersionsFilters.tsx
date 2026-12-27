import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import SearchIcon from '@mui/icons-material/Search'
import SortRoundedIcon from '@mui/icons-material/SortRounded'
import SubjectRoundedIcon from '@mui/icons-material/SubjectRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  TextField,
  Tooltip,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import {
  focusSx,
  hairline,
  memberName,
  numSx,
  quickSx,
  selectedSx,
  tokens,
} from './ui'

export type VersionSort = 'dps' | 'original'

const controlSx = {
  height: { xs: 40, sm: 34 },
  px: { xs: 1, sm: 1.35 },
  minWidth: 0,
  flexShrink: 0,
  fontSize: 13,
  fontWeight: 600,
  color: 'text.secondary',
  borderColor: tokens.hairlineStrong,
} as const

/** A switch of the list: its icon alone on a phone */
function Toggle({
  on,
  icon,
  label,
  tip,
  onClick,
}: {
  on: boolean
  icon: ReactNode
  label: string
  tip: string
  onClick: () => void
}) {
  return (
    <Tooltip arrow describeChild title={tip}>
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        aria-pressed={on}
        aria-label={label}
        startIcon={icon}
        onClick={onClick}
        sx={{
          ...controlSx,
          '& .MuiButton-startIcon': {
            mr: { xs: 0, sm: 0.75 },
            ml: { xs: 0, sm: -0.25 },
            '& > *': { fontSize: '17px !important' },
          },
          ...(on && {
            color: giTokens.goldLight,
            borderColor: alpha(giTokens.gold, 0.5),
            bgcolor: alpha(giTokens.gold, 0.12),
          }),
        }}
      >
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          {label}
        </Box>
      </Button>
    </Tooltip>
  )
}

/** Over the list of variants: its search, order and switches, and the characters to narrow it to */
export function VersionsFilters({
  query,
  onQuery,
  sort,
  onSort,
  showRotations,
  onShowRotations,
  selecting,
  onSelecting,
  characters,
  picked,
  onPick,
  onClear,
}: {
  query: string
  onQuery: (query: string) => void
  sort: VersionSort
  onSort: (sort: VersionSort) => void
  showRotations: boolean
  onShowRotations: () => void
  selecting: boolean
  onSelecting: () => void
  /** Those in some of the teams, not all */
  characters: readonly { key: CharacterKey; count: number }[]
  picked: readonly CharacterKey[]
  onPick: (key: CharacterKey) => void
  onClear: () => void
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const [sortAnchor, setSortAnchor] = useState<HTMLElement | null>(null)
  const sorts: Record<VersionSort, string> = {
    dps: t('page_team:teamOpt.versions.sortDpsFull', 'Best DPS'),
    original: t(
      'page_team:teamOpt.versions.sortOriginalFirst',
      'Original first'
    ),
  }
  const placeholder = t(
    'page_team:teamOpt.versions.searchPlaceholder',
    'Search character or name...'
  )
  return (
    <Box
      sx={{
        px: { xs: 1.5, sm: 3 },
        py: 1.25,
        borderBottom: hairline,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        flexShrink: 0,
      }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 1 } }}
      >
        <TextField
          size="small"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={placeholder}
          inputProps={{ 'aria-label': placeholder }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 17, color: 'text.disabled' }} />
              </InputAdornment>
            ),
            endAdornment: query ? (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  onClick={() => onQuery('')}
                  aria-label={t(
                    'page_team:teamOpt.versions.clearSearch',
                    'Clear search'
                  )}
                  sx={{ p: 0.25 }}
                >
                  <CloseIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          }}
          sx={{
            flex: 1,
            minWidth: 0,
            '& .MuiInputBase-root': {
              height: { xs: 40, sm: 34 },
              fontSize: { xs: 16, sm: 13.5 },
            },
            '& .MuiInputBase-input': { textOverflow: 'ellipsis' },
          }}
        />
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<SortRoundedIcon sx={{ fontSize: '16px !important' }} />}
          endIcon={
            <KeyboardArrowDownRoundedIcon
              sx={{ fontSize: '16px !important', ml: -0.5 }}
            />
          }
          onClick={(e) => setSortAnchor(e.currentTarget)}
          aria-haspopup="menu"
          sx={{
            ...controlSx,
            '& .MuiButton-startIcon': { display: { xs: 'none', sm: 'flex' } },
          }}
        >
          {sorts[sort]}
        </Button>
        <Menu
          anchorEl={sortAnchor}
          open={!!sortAnchor}
          onClose={() => setSortAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {(['dps', 'original'] as const).map((key) => (
            <MenuItem
              key={key}
              dense
              selected={sort === key}
              onClick={() => {
                onSort(key)
                setSortAnchor(null)
              }}
            >
              {sorts[key]}
            </MenuItem>
          ))}
        </Menu>
        <Toggle
          on={showRotations}
          icon={<SubjectRoundedIcon />}
          label={t('page_team:teamOpt.versions.rotationsToggle', 'Rotations')}
          tip={
            showRotations
              ? t('page_team:teamOpt.versions.hideRotations2', 'Hide rotations')
              : t('page_team:teamOpt.versions.showRotations2', 'Show rotations')
          }
          onClick={onShowRotations}
        />
        <Toggle
          on={selecting}
          icon={<ChecklistRoundedIcon />}
          label={
            selecting
              ? t('page_team:teamOpt.versions.selectDone', 'Done')
              : t('page_team:teamOpt.versions.selectBtn', 'Select')
          }
          tip={
            selecting
              ? t(
                  'page_team:teamOpt.versions.doneSelecting',
                  'Exit selection mode'
                )
              : t(
                  'page_team:teamOpt.versions.selectSeveral',
                  'Select several to run, find rotations for, or delete'
                )
          }
          onClick={onSelecting}
        />
      </Box>

      {characters.length > 0 && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.625,
            overflowX: 'auto',
            mx: { xs: -1.5, sm: 0 },
            px: { xs: 1.5, sm: 0 },
            // (a finger or the wheel moves it: no bar under it on a phone)
            scrollbarWidth: { xs: 'none', sm: 'thin' },
            '&::-webkit-scrollbar': { height: 4, display: { xs: 'none' } },
            '&::-webkit-scrollbar-thumb': {
              bgcolor: tokens.hairlineStrong,
              borderRadius: 4,
            },
          }}
        >
          {characters.map(({ key, count }) => {
            const isPicked = picked.includes(key)
            return (
              <ButtonBase
                key={key}
                aria-pressed={isPicked}
                onClick={() => onPick(key)}
                sx={(theme) => ({
                  ...focusSx,
                  ...quickSx,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
                  height: { xs: 32, sm: 28 },
                  pl: 0.5,
                  pr: 1,
                  flexShrink: 0,
                  borderRadius: tokens.radius.pill,
                  border: hairline,
                  bgcolor: tokens.inset,
                  color: 'text.secondary',
                  fontSize: 12.5,
                  fontWeight: 550,
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    borderColor: tokens.hairlineStrong,
                    color: 'text.primary',
                  },
                  ...(isPicked && {
                    ...selectedSx(theme),
                    color: giTokens.goldLight,
                    fontWeight: 650,
                  }),
                })}
              >
                <MemberAvatar characterKey={key} size={20} />
                <span>{memberName(t, key, gender)}</span>
                <Box
                  component="span"
                  sx={{ ...numSx, opacity: 0.6, fontSize: 11.5 }}
                >
                  {count}
                </Box>
              </ButtonBase>
            )
          })}
          {(!!query.trim() || picked.length > 0) && (
            <Button
              size="small"
              color="inherit"
              onClick={onClear}
              sx={{
                minHeight: 26,
                minWidth: 0,
                px: 1,
                fontSize: 12.5,
                flexShrink: 0,
                color: 'text.secondary',
              }}
            >
              {t('page_team:teamOpt.versions.clearFilters', 'Clear')}
            </Button>
          )}
        </Box>
      )}
    </Box>
  )
}
