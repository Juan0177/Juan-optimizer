import {
  InfoTooltipInline,
  useAutocompleteTexts,
} from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import {
  MAX_COMBO_POOL,
  suggestedPoolAdditions,
} from '@genshin-optimizer/gi/team-play'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  CharacterSingleSelectionModal,
  selectableCharacterKeys,
} from '@genshin-optimizer/gi/ui'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import SearchIcon from '@mui/icons-material/Search'
import {
  Autocomplete,
  alpha,
  Box,
  Button,
  ButtonBase,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { Suspense, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ComboPartPill } from './ComboPartPill'
import { MemberAvatar } from './MemberAvatar'
import { ConstellationPill, SignaturePill } from './memberOptions'
import {
  focusSx,
  hairline,
  memberName,
  numSx,
  quickSx,
  selectedSx,
  tokens,
  type,
} from './ui'
import type { ComboPool } from './useComboPool'

/** A character of the pool: in every team or not, and what to compare it at */
function PoolCharacter({
  characterKey,
  name,
  pool,
  isAdded,
  isAuto,
  familyHint,
  canBeMain,
  disabled,
}: {
  characterKey: CharacterKey
  name: string
  pool: ComboPool
  /** Not one of the original's members */
  isAdded: boolean
  /** Rotations are looked for: it needs no step of its own */
  isAuto: boolean
  familyHint?: string
  canBeMain: boolean
  disabled: boolean
}) {
  const { t } = useTranslation('page_team')
  const { cons, sig } = pool.investments
  const isLocked = pool.locked.includes(characterKey)
  const usual = pool.usualCons(characterKey)
  return (
    <Box
      sx={(theme) => ({
        ...quickSx,
        display: 'flex',
        alignItems: 'center',
        gap: 0.625,
        minWidth: 0,
        minHeight: 44,
        pl: 0.875,
        pr: 0.5,
        borderRadius: tokens.radius.inset,
        border: hairline,
        bgcolor: tokens.inset,
        ...(isLocked && selectedSx(theme)),
      })}
    >
      <MemberAvatar characterKey={characterKey} size={28} />
      <Typography
        noWrap
        title={name}
        sx={{ fontSize: 13.5, fontWeight: 600, flex: 1, minWidth: 0 }}
      >
        {name}
      </Typography>
      {isAdded && !isAuto && (
        <ComboPartPill
          characterKey={characterKey}
          name={name}
          part={pool.steps[characterKey] ?? ''}
          own={characterKey in pool.parts}
          familyHint={familyHint}
          canBeMain={canBeMain}
          disabled={disabled}
          onChange={(part) => pool.setPart(characterKey, part)}
        />
      )}
      <ConstellationPill
        small
        characterKey={characterKey}
        usual={usual}
        values={cons[characterKey] ?? [usual]}
        own={characterKey in cons}
        disabled={disabled}
        onToggle={(n) => pool.toggleCons(characterKey, n)}
      />
      <SignaturePill
        small
        characterKey={characterKey}
        values={sig[characterKey] ?? [undefined]}
        own={characterKey in sig}
        disabled={disabled}
        onToggle={(r) => pool.toggleSig(characterKey, r)}
      />
      <Tooltip
        arrow
        title={
          isLocked
            ? t(
                'teamOpt.versions.unlockChar',
                'Locked in every team — click to unlock'
              )
            : pool.canLock
              ? t(
                  'teamOpt.versions.lockChar',
                  'Flex — click to keep in every team'
                )
              : t('teamOpt.versions.lockMax', 'Leave at least one flex slot')
        }
      >
        <span>
          <IconButton
            size="small"
            disabled={disabled || (!isLocked && !pool.canLock)}
            onClick={() => pool.toggleLock(characterKey)}
            aria-pressed={isLocked}
            aria-label={
              isLocked
                ? t('teamOpt.versions.unlockCharShort', 'Unlock {{name}}', {
                    name,
                  })
                : t('teamOpt.versions.lockCharShort', 'Lock {{name}}', { name })
            }
            sx={{ color: isLocked ? giTokens.goldLight : 'text.secondary' }}
          >
            {isLocked ? (
              <LockRoundedIcon sx={{ fontSize: 16 }} />
            ) : (
              <LockOpenRoundedIcon sx={{ fontSize: 16 }} />
            )}
          </IconButton>
        </span>
      </Tooltip>
      <IconButton
        size="small"
        disabled={disabled || pool.pool.length < 2}
        onClick={() => pool.remove(characterKey)}
        aria-label={t('teamOpt.versions.removeChar', 'Remove {{name}}', {
          name,
        })}
        sx={{ ml: -0.5, color: 'text.secondary' }}
      >
        <CloseIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  )
}

/** The characters to combine: the original's, up to 8 with others by name or a teammate a click away */
export function ComboPoolGrid({
  pool,
  rootMembers,
  mainDps,
  isAuto,
  familyHints,
  disabled,
}: {
  pool: ComboPool
  rootMembers: readonly CharacterKey[]
  mainDps?: CharacterKey
  isAuto: boolean
  familyHints: Partial<Record<CharacterKey, string>>
  disabled: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const autocompleteTexts = useAutocompleteTexts()
  const { gender } = useDBMeta()
  const database = useDatabase()
  const [isPicking, setIsPicking] = useState(false)
  const [typed, setTyped] = useState('')
  const { pool: keys, canAdd } = pool
  const add = (key: CharacterKey) => {
    pool.add(key)
    setTyped('')
  }
  const teammates = useMemo(
    () => (canAdd ? suggestedPoolAdditions(keys, mainDps, 6) : []),
    [canAdd, keys, mainDps]
  )
  const options = useMemo(
    () =>
      selectableCharacterKeys
        .filter((key) => !keys.includes(key))
        .map((key) => ({
          key,
          label: memberName(t, key, gender),
          rank:
            (database.charMeta.get(key).favorite ? 2 : 0) +
            (database.chars.get(key) ? 1 : 0),
        }))
        .sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label)),
    [database, keys, t, gender]
  )
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
        <Typography
          sx={{
            ...type.title,
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            '& .MuiSvgIcon-root': { fontSize: 16, color: 'text.secondary' },
          }}
        >
          {t('page_team:teamOpt.versions.poolTitle', 'Characters')}
          <InfoTooltipInline
            title={t(
              'page_team:teamOpt.versions.poolInfo',
              'Every team these characters can make becomes a variant. Lock those that are in all of them. Tick several constellations or refinements of a character to get a variant for each.'
            )}
          />
        </Typography>
        <Typography sx={{ ...type.label, ...numSx }}>
          {keys.length} / {MAX_COMBO_POOL}
        </Typography>
        {pool.isChanged && (
          <Button
            size="small"
            color="inherit"
            disabled={disabled}
            onClick={pool.reset}
            sx={{ ml: 'auto', minHeight: 26, py: 0, color: 'text.secondary' }}
          >
            {t('page_team:teamOpt.versions.resetPool', 'Reset')}
          </Button>
        )}
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'repeat(2, minmax(0, 1fr))',
          },
          gap: 0.875,
        }}
      >
        {keys.map((key) => (
          <PoolCharacter
            key={key}
            characterKey={key}
            name={memberName(t, key, gender)}
            pool={pool}
            isAdded={!rootMembers.includes(key)}
            isAuto={isAuto}
            familyHint={familyHints[key]}
            canBeMain={!mainDps || !pool.locked.includes(mainDps)}
            disabled={disabled}
          />
        ))}
      </Box>
      {canAdd && (
        <Box sx={{ mt: 1.25, display: 'grid', gap: 1 }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Autocomplete
              {...autocompleteTexts}
              size="small"
              disabled={disabled}
              options={options}
              value={null}
              inputValue={typed}
              onInputChange={(_, value, reason) => {
                if (reason !== 'reset') setTyped(value)
              }}
              onChange={(_, option) => {
                if (option) add(option.key)
              }}
              getOptionLabel={(o) => o.label}
              isOptionEqualToValue={(a, b) => a.key === b.key}
              blurOnSelect={false}
              clearOnBlur={false}
              noOptionsText={t(
                'page_team:teamOpt.versions.noCharFound',
                'No matching character'
              )}
              renderOption={({ key: _, ...props }, option) => (
                <Box
                  component="li"
                  key={option.key}
                  {...props}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    py: '5px !important',
                  }}
                >
                  <MemberAvatar characterKey={option.key} size={24} />
                  <Typography
                    sx={(theme) => ({
                      fontSize: 13.5,
                      fontWeight: 550,
                      color:
                        theme.palette[getCharEle(option.key)]?.main ??
                        'text.primary',
                    })}
                  >
                    {option.label}
                  </Typography>
                </Box>
              )}
              renderInput={(params) => (
                <TextField
                  {...params}
                  placeholder={t(
                    'page_team:teamOpt.versions.addPoolPlaceholder',
                    'Add character by name...'
                  )}
                  InputProps={{
                    ...params.InputProps,
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon
                          sx={{ fontSize: 18, color: 'text.disabled' }}
                        />
                      </InputAdornment>
                    ),
                  }}
                  sx={{
                    '& .MuiInputBase-root': {
                      height: { xs: 40, sm: 36 },
                      fontSize: { xs: 16, sm: 13.5 },
                    },
                  }}
                />
              )}
              sx={{ flex: 1, minWidth: 0 }}
            />
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              disabled={disabled}
              startIcon={<AddIcon />}
              onClick={() => setIsPicking(true)}
              sx={{
                height: { xs: 40, sm: 36 },
                px: 1.5,
                flexShrink: 0,
                borderColor: tokens.hairlineStrong,
              }}
            >
              {t('page_team:teamOpt.versions.browseChars', 'Browse')}
            </Button>
          </Box>
          {teammates.length > 0 && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 0.625,
              }}
            >
              <Typography sx={{ ...type.label, fontSize: 12, mr: 0.25 }}>
                {t(
                  'page_team:teamOpt.versions.quickAddLabel',
                  'Common teammates'
                )}
              </Typography>
              {teammates.map((key) => (
                <ButtonBase
                  key={key}
                  disabled={disabled}
                  onClick={() => add(key)}
                  sx={{
                    ...focusSx,
                    ...quickSx,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    height: { xs: 32, sm: 26 },
                    pl: 0.375,
                    pr: 0.875,
                    borderRadius: tokens.radius.pill,
                    border: hairline,
                    color: 'text.secondary',
                    fontSize: 12,
                    fontWeight: 550,
                    '&:hover': {
                      borderColor: tokens.hairlineStrong,
                      bgcolor: alpha(giTokens.parchment, 0.05),
                      color: 'text.primary',
                    },
                  }}
                >
                  <MemberAvatar characterKey={key} size={18} />
                  <span>{memberName(t, key, gender)}</span>
                  <AddIcon sx={{ fontSize: 13, opacity: 0.65 }} />
                </ButtonBase>
              ))}
            </Box>
          )}
        </Box>
      )}
      <Suspense fallback={false}>
        <CharacterSingleSelectionModal
          show={isPicking}
          onHide={() => setIsPicking(false)}
          onSelect={(key) => {
            setIsPicking(false)
            add(key)
          }}
          teamKeys={[...keys]}
        />
      </Suspense>
    </Box>
  )
}
