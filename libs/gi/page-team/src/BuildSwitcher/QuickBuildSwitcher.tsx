import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { artifactAsset, weaponAsset } from '@genshin-optimizer/gi/assets'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Drawer,
  InputAdornment,
  MenuItem,
  MenuList,
  Popover,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Fragment, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { focusSx, hairline, numSx, tokens, type } from '../TeamOptimize/ui'
import { BuildKindIcon, buildKindLabel } from './buildKinds'
import {
  type BuildOption,
  filterOptions,
  isTcKind,
  type MemberBuildOptions,
  memberBuildOptions,
} from './buildOptions'

/** More builds than this: a search field first */
const SEARCH_FROM = 6

/**
 * The builds a member can switch to, one tap each: Equipped, the saved builds (this team's first),
 * then the theorycraft ones. A popover by the button, or a sheet from the bottom on phones.
 */
export function QuickBuildSwitcher({
  teamId,
  teamCharId,
  anchorEl,
  open,
  onClose,
  footer,
}: {
  teamId: string
  teamCharId: string
  anchorEl: HTMLElement | null
  open: boolean
  onClose: () => void
  /** Actions under the list (Manage builds, Enter stats) */
  footer?: ReactNode
}) {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const content = open && (
    <SwitcherContent
      teamId={teamId}
      teamCharId={teamCharId}
      onClose={onClose}
      footer={footer}
      phone={phone}
    />
  )
  return phone ? (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          bgcolor: tokens.raised,
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          maxHeight: '82vh',
          pb: 'env(safe-area-inset-bottom)',
        },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 36,
          height: 4,
          borderRadius: 1,
          bgcolor: alpha(giTokens.parchment, 0.25),
          mx: 'auto',
          mt: 1,
        }}
      />
      {content}
    </Drawer>
  ) : (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{
        paper: {
          sx: {
            mt: 0.75,
            width: 380,
            maxWidth: 'calc(100vw - 24px)',
            maxHeight: 'min(560px, calc(100vh - 96px))',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: tokens.radius.inset,
            bgcolor: tokens.raised,
            border: `1px solid ${tokens.hairlineStrong}`,
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
          },
        },
      }}
    >
      {content}
    </Popover>
  )
}

function SwitcherContent({
  teamId,
  teamCharId,
  onClose,
  footer,
  phone,
}: {
  teamId: string
  teamCharId: string
  onClose: () => void
  footer?: ReactNode
  /** (a phone: the search waits for a tap, its keyboard would cover the list) */
  phone: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const [query, setQuery] = useState('')
  const listRef = useRef<HTMLUListElement>(null)
  const options = useMemo(
    () => memberBuildOptions(database, teamId, teamCharId),
    [database, teamId, teamCharId]
  )
  if (!options)
    return (
      <Typography role="status" sx={{ ...type.label, px: 2, py: 1.5 }}>
        {t(
          'buildStudio.missing',
          'This member is no longer in the team, or its character was removed.'
        )}
      </Typography>
    )
  const all = [options.equipped, ...options.saved, ...options.tc]
  const searching = all.length > SEARCH_FROM
  const kindLabel = (kind: BuildOption['kind']) => buildKindLabel(t, kind)
  const shown = new Set(
    filterOptions(all, query, kindLabel).map((option) => option.key)
  )
  const pick = (option: BuildOption) => {
    if (!option.active)
      database.teams.setLoadoutDatum(teamId, teamCharId, option.datum)
    onClose()
  }
  const groups: {
    key: string
    /** (none for Equipped: its row says it) */
    label?: string
    tip?: string
    options: BuildOption[]
  }[] = [
    { key: 'equipped', options: [options.equipped] },
    {
      key: 'saved',
      label: t('buildSwitch.saved', 'Saved builds'),
      tip: t(
        'buildSwitch.savedTip',
        'Builds you saved: from your own artifacts and weapon, or from rolls and typed-in stats. Using one doesn’t change what any character has equipped.'
      ),
      // (the theorycraft ones after the ones of the character's own gear)
      options: [...options.saved, ...options.tc],
    },
  ]
  const visible = groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) => shown.has(option.key)),
    }))
    .filter((group) => group.options.length)

  return (
    <>
      <Box
        sx={{
          px: 1.75,
          pt: 1.5,
          pb: 1,
          display: 'grid',
          gap: 1,
          borderBottom: hairline,
        }}
      >
        <Typography sx={{ ...type.title, fontSize: 14 }}>
          <SwitcherName characterKey={options.characterKey} />
        </Typography>
        {searching && (
          <TextField
            autoFocus={!phone}
            size="small"
            placeholder={t('buildSwitch.search', 'Search builds')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                listRef.current
                  ?.querySelector<HTMLElement>('[role="menuitem"]')
                  ?.focus()
              } else if (e.key === 'Enter') {
                const first = all.find((option) => shown.has(option.key))
                if (first) {
                  e.preventDefault()
                  pick(first)
                }
              }
            }}
            inputProps={{
              'aria-label': t('buildSwitch.search', 'Search builds'),
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 18 }} />
                </InputAdornment>
              ),
            }}
            sx={{
              '& .MuiOutlinedInput-root': {
                bgcolor: tokens.inset,
                borderRadius: tokens.radius.control,
                fontSize: 13.5,
              },
            }}
          />
        )}
      </Box>
      <MenuList
        ref={listRef}
        autoFocusItem={!searching || phone}
        dense
        aria-label={t('buildSwitch.list', 'Builds')}
        sx={{ overflowY: 'auto', py: 0.5, flex: '1 1 auto' }}
      >
        {visible.flatMap((group) => [
          group.label ? (
            <GroupLabel key={`label-${group.key}`} tip={group.tip ?? ''}>
              {group.label}
            </GroupLabel>
          ) : null,
          ...group.options.map((option) => (
            <OptionRow
              key={option.key}
              option={option}
              characterKey={options.characterKey}
              onPick={() => pick(option)}
            />
          )),
        ])}
        {!!query && !shown.size && (
          <Typography
            role="status"
            sx={{ ...type.label, px: 2, py: 1.5, display: 'block' }}
          >
            {t('buildSwitch.noMatch', 'No build matches')}
          </Typography>
        )}
      </MenuList>
      {footer && (
        <Box
          sx={{
            borderTop: hairline,
            px: 1,
            py: 0.75,
            display: 'flex',
            gap: 0.5,
            flexWrap: 'wrap',
          }}
        >
          {footer}
        </Box>
      )}
    </>
  )
}

function SwitcherName({
  characterKey,
}: {
  characterKey: MemberBuildOptions['characterKey']
}) {
  const { gender } = useDBMeta()
  return <CharacterName characterKey={characterKey} gender={gender} />
}

function GroupLabel({ children, tip }: { children: ReactNode; tip: string }) {
  return (
    <Box
      component="li"
      role="presentation"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1.75,
        pt: 1,
        pb: 0.375,
        ...type.label,
        fontSize: 12,
      }}
    >
      {children}
      <InfoTooltipInline title={tip} />
    </Box>
  )
}

function OptionRow({
  option,
  characterKey,
  onPick,
}: {
  option: BuildOption
  characterKey: MemberBuildOptions['characterKey']
  onPick: () => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const name =
    option.kind === 'equipped'
      ? t('buildSwitch.equippedName', 'Equipped')
      : option.name || buildKindLabel(t, option.kind)
  const traveler =
    option.kind === 'equipped' &&
    charKeyToLocCharKey(characterKey) === 'Traveler'
  return (
    <MenuItem
      onClick={onPick}
      selected={option.active}
      aria-current={option.active ? 'true' : undefined}
      sx={(theme) => ({
        mx: 0.75,
        my: 0.125,
        px: 1,
        py: 0.75,
        minHeight: 44,
        gap: 1.25,
        borderRadius: tokens.radius.control,
        alignItems: 'center',
        whiteSpace: 'normal',
        ...focusSx,
        '&.Mui-selected, &.Mui-selected:hover': {
          bgcolor: alpha(theme.palette.primary.main, 0.1),
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.45)}`,
        },
        '&:hover': { bgcolor: alpha(giTokens.parchment, 0.05) },
      })}
    >
      <BuildKindIcon kind={option.kind} sx={{ fontSize: 18, flexShrink: 0 }} />
      <Box sx={{ minWidth: 0, flex: 1, display: 'grid', gap: 0.25 }}>
        <Typography
          noWrap
          title={option.description || undefined}
          sx={{ fontSize: 13.5, fontWeight: option.active ? 650 : 550 }}
        >
          {name}
        </Typography>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            flexWrap: 'wrap',
            minHeight: 18,
            ...type.label,
            fontSize: 11.5,
          }}
        >
          <GearIcons option={option} />
          {/* (a theorycraft one: only where it came from, its icon says the rest) */}
          {isTcKind(option.kind) && option.kind !== 'tc' && (
            <span>{buildKindLabel(t, option.kind)}</span>
          )}
          {(option.kind === 'saved' || option.kind === 'equipped') &&
            option.pieces < 5 && (
              <Box component="span" sx={numSx}>
                {t('buildSwitch.pieces', {
                  defaultValue: '{{count}}/5 artifacts',
                  count: option.pieces,
                })}
              </Box>
            )}
          {traveler && (
            <span>
              {t('buildSwitch.travelerShared', 'Shared by every Traveler')}
            </span>
          )}
          {option.own && (
            <span>{t('buildSwitch.ownBuild', 'This team’s')}</span>
          )}
          {option.otherTeams > 0 && (
            <Box component="span" sx={numSx}>
              {t('buildSwitch.otherTeams', {
                defaultValue_one: 'Also on {{count}} team',
                defaultValue_other: 'Also on {{count}} teams',
                count: option.otherTeams,
              })}
            </Box>
          )}
        </Box>
      </Box>
      {!!option.conflicts.length && (
        <Tooltip
          arrow
          title={
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              <Box sx={{ fontWeight: 650 }}>
                {option.conflicts.map((key, i) => (
                  <Fragment key={key}>
                    {i > 0 && ', '}
                    <CharacterName characterKey={key} gender={gender} />
                  </Fragment>
                ))}
              </Box>
              {t(
                'buildSwitch.conflictTip',
                'Uses a piece of this build in this team: one character can wear it. Team optimize keeps it on the first member.'
              )}
            </Box>
          }
        >
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.25,
              px: 0.75,
              py: 0.125,
              borderRadius: tokens.radius.pill,
              fontSize: 11,
              fontWeight: 600,
              color: 'warning.light',
              bgcolor: (theme) => alpha(theme.palette.warning.main, 0.12),
              flexShrink: 0,
            }}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 13 }} />
            {option.conflicts.length === 1 ? (
              <CharacterName
                characterKey={option.conflicts[0]}
                gender={gender}
              />
            ) : (
              option.conflicts.length
            )}
          </Box>
        </Tooltip>
      )}
      <Box sx={{ width: 18, flexShrink: 0, display: 'flex' }}>
        {option.active && (
          <CheckRoundedIcon sx={{ fontSize: 18, color: 'primary.main' }} />
        )}
      </Box>
    </MenuItem>
  )
}

/** The build's weapon and its sets of 2 or more, as small icons */
export function GearIcons({ option }: { option: BuildOption }) {
  if (!option.weaponKey && !option.sets.length) return null
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
    >
      {option.weaponKey && (
        <Box
          component="img"
          src={weaponAsset(option.weaponKey, true)}
          alt=""
          sx={{ width: 18, height: 18, objectFit: 'contain' }}
        />
      )}
      {option.sets.map(({ setKey, count }) => (
        <Box
          key={setKey}
          component="span"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.125 }}
        >
          <Box
            component="img"
            src={artifactAsset(setKey, 'flower')}
            alt=""
            sx={{ width: 18, height: 18, objectFit: 'contain' }}
          />
          <Box component="span" sx={{ ...numSx, fontWeight: 600 }}>
            {count}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
