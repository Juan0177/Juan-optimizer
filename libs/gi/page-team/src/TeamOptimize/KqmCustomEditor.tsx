import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmBuildRollTotals } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  CharacterKey,
  KqmOwnRolls,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { kqmOwnRollsMax } from '@genshin-optimizer/gi/consts'
import type { KqmStandard, OwnRollsProblem } from '@genshin-optimizer/gi/solver'
import {
  KQM_SUBSTAT_MAX,
  KQM_SUBSTAT_ROLLS,
  kqmCustomOf,
  kqmOwnOf,
  kqmStandardOf,
  ownRollsProblem,
  ownRollsTotal,
  ownStatMax,
  sameKqmStandard,
} from '@genshin-optimizer/gi/solver'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { useCounted } from '@genshin-optimizer/gi/usage'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import RemoveIcon from '@mui/icons-material/Remove'
import TuneIcon from '@mui/icons-material/Tune'
import {
  Badge,
  Box,
  Button,
  IconButton,
  InputAdornment,
  InputBase,
  Menu,
  MenuItem,
  Popover,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mainStatCaption } from './format'
import { artifactStatValue } from './KqmBuildView'
import { MemberAvatar } from './MemberAvatar'
import {
  controlSx,
  FieldLabel,
  hairline,
  numSx,
  Segmented,
  tokens,
  type,
} from './ui'

/** The substats in the editor's order: crit, the scaling stats, EM and ER */
const SUBSTATS: readonly SubstatKey[] = [
  'critRate_',
  'critDMG_',
  'atk_',
  'atk',
  'hp_',
  'hp',
  'def_',
  'def',
  'eleMas',
  'enerRech_',
]

interface Draft {
  rolls: Partial<Record<SubstatKey, string>>
  highest: boolean
}

const draftOf = (subs: KqmOwnRolls['subs'], highest: boolean): Draft => ({
  rolls: Object.fromEntries(
    SUBSTATS.filter((k) => subs[k]).map((k) => [k, `${subs[k]}`])
  ),
  highest,
})

/** A typed count: 0 when blank, NaN when not a whole number */
const whole = (text: string | undefined) =>
  !text?.trim() ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : Number.NaN

/** A draft as Custom's rolls, and what is wrong with it (a substat typed wrong, or no fit) */
function readDraft(draft: Draft) {
  const subs: KqmOwnRolls['subs'] = {}
  let typo: SubstatKey | undefined
  for (const k of SUBSTATS) {
    const n = whole(draft.rolls[k])
    if (Number.isNaN(n)) typo ??= k
    else if (n) subs[k] = n
  }
  const own: KqmOwnRolls = {
    subs,
    ...(draft.highest && { highest: true as const }),
  }
  const problem = typo ? undefined : ownRollsProblem(own)
  return { own, typo, problem, ok: !typo && !problem }
}

/** Custom's rolls in a line: CR 10, CD 14, ATK% 6, ER 2 */
export function kqmOwnText(t: TFunction, own: KqmOwnRolls) {
  return SUBSTATS.filter((k) => own.subs[k])
    .map((k) => `${mainStatCaption(k, t)} ${own.subs[k]}`)
    .join(', ')
}

/** A Custom standard saved as wanted rolls in a few marks: 3L (3-liners), MAX, its set substats */
export function kqmCustomMarks(t: TFunction, standard: KqmStandard) {
  const custom = kqmCustomOf(standard)
  const own = kqmOwnOf(standard)
  if (!custom)
    return own?.highest ? [t('teamOpt.kqm.custom.markMax', 'MAX')] : []
  const limited = Object.keys(custom.limits ?? {}).length
  return [
    ...(custom.liners === 3 ? [t('teamOpt.kqm.custom.mark3', '3L')] : []),
    ...(custom.highest ? [t('teamOpt.kqm.custom.markMax', 'MAX')] : []),
    ...(limited
      ? [
          t('teamOpt.kqm.custom.markSet', {
            defaultValue: '{{count}} set',
            count: limited,
          }),
        ]
      : []),
  ]
}

/** A Custom standard's set substat rolls in words: CRIT Rate 10, ATK 0, ER 4–8, EM 2+ */
export function kqmCustomLimitsText(t: TFunction, standard: KqmStandard) {
  const limits = kqmCustomOf(standard)?.limits ?? {}
  return SUBSTATS.filter((k) => limits[k])
    .map((k) => {
      const { min, max } = limits[k]!
      const name = mainStatCaption(k, t)
      if (max === (min ?? 0)) return `${name} ${max}`
      if (max === undefined) return `${name} ${min}+`
      return `${name} ${min ?? 0}–${max}`
    })
    .join(', ')
}

/** What is wrong with Custom's rolls, in words */
function problemText(t: TFunction, problem: OwnRollsProblem) {
  switch (problem.kind) {
    case 'stat':
      return t('teamOpt.kqm.custom.statMax', {
        defaultValue: '{{stat}}: {{max}} at most on five artifacts',
        stat: mainStatCaption(problem.key, t),
        max: problem.max,
      })
    case 'total':
      return t('teamOpt.kqm.custom.totalMax', {
        defaultValue: '{{total}} rolls: five artifacts hold {{max}}',
        total: problem.total,
        max: problem.max,
      })
    default:
      return t(
        'teamOpt.kqm.custom.noFit',
        'These rolls do not fit on five artifacts: a piece has 4 substats and 5 upgrades, and no substat on its main stat'
      )
  }
}

/** A named standard the editor can take a member back to */
export interface KqmPreset {
  standard: KqmStandard
  name: string
  /** What its artifacts are */
  detail: string
}

/**
 * A member's Custom artifacts in its row: its rolls in all, and its editor on a click (before it
 * has rolls of its own: its standard's name, `label`)
 */
export function KqmCustomField({
  characterKey,
  standard,
  label,
  build,
  tip,
  presets,
  onChange,
}: {
  characterKey: CharacterKey
  standard: KqmStandard
  label: string
  /** The member's build in the last run: where its rolls can start */
  build?: KqmBuild
  /** What its artifacts are, on hover (not while the editor is open) */
  tip?: ReactNode
  /** The named standards its editor can take it back to */
  presets?: readonly KqmPreset[]
  onChange: (standard: KqmStandard) => void
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const field = useRef<HTMLDivElement>(null)
  const own = kqmOwnOf(standard)
  const marks = kqmCustomMarks(t, standard)
  const total = own ? ownRollsTotal(own) : undefined
  const open = () => setAnchor(field.current)
  return (
    <>
      <Tooltip arrow title={anchor ? '' : (tip ?? '')}>
        <TextField
          ref={field}
          size="small"
          fullWidth
          value={
            total === undefined
              ? label
              : t('teamOpt.kqm.custom.rollsShort', {
                  defaultValue: '{{count}} rolls',
                  count: total,
                })
          }
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              open()
            }
          }}
          inputProps={{
            readOnly: true,
            'aria-haspopup': 'dialog',
            'aria-label': [
              t('teamOpt.kqm.custom.open', {
                defaultValue: '{{character}} substat rolls',
                character: characterKey,
              }),
              ...marks,
            ].join(' · '),
          }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end" sx={{ ml: 0.5 }}>
                <Badge variant="dot" color="primary" invisible={!marks.length}>
                  <TuneIcon
                    sx={{ fontSize: 17, color: 'text.secondary', mr: 0.25 }}
                  />
                </Badge>
              </InputAdornment>
            ),
          }}
          sx={{
            '& .MuiInputBase-root': {
              fontSize: 14,
              pl: { xs: 1, sm: 1.25 },
              pr: 0.75,
              cursor: 'pointer',
            },
            '& .MuiInputBase-input': {
              py: 0.875,
              px: 0,
              minWidth: '2.5ch',
              cursor: 'pointer',
              textOverflow: 'ellipsis',
              ...numSx,
            },
          }}
        />
      </Tooltip>
      {anchor && (
        <Popover
          open
          anchorEl={anchor}
          onClose={() => setAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          transitionDuration={{ enter: 120, exit: 80 }}
          PaperProps={{
            role: 'dialog',
            'aria-label': t('teamOpt.kqm.custom.title', {
              defaultValue: 'Custom artifacts for {{character}}',
              character: characterKey,
            }),
            sx: {
              width: 340,
              maxWidth: 'calc(100vw - 24px)',
              maxHeight: 'min(640px, calc(100vh - 32px))',
              display: 'flex',
              flexDirection: 'column',
              bgcolor: tokens.raised,
              backgroundImage: 'none',
              border: hairline,
              borderRadius: 1,
              overflow: 'hidden',
            },
          }}
        >
          <KqmCustomEditor
            characterKey={characterKey}
            standard={standard}
            build={build}
            presets={presets}
            onChange={onChange}
            onClose={() => setAnchor(null)}
          />
        </Popover>
      )}
    </>
  )
}

/** A substat's rolls with − and + (whole, from 0 to its most) */
function RollStepper({
  value,
  max,
  error,
  label,
  onText,
}: {
  value: string
  max: number
  error: boolean
  label: string
  onText: (text: string) => void
}) {
  const n = whole(value)
  const step = (d: number) =>
    onText(`${Math.min(max, Math.max(0, (Number.isNaN(n) ? 0 : n) + d))}`)
  const button = (d: number, icon: ReactNode, name: string) => (
    <IconButton
      size="small"
      tabIndex={-1}
      aria-label={name}
      onClick={() => step(d)}
      disabled={d < 0 ? !(n > 0) : n >= max}
      sx={{
        p: 0.375,
        borderRadius: 1,
        color: 'text.secondary',
        '&:hover': { color: 'text.primary' },
      }}
    >
      {icon}
    </IconButton>
  )
  return (
    <Box
      className={error ? 'Mui-error' : undefined}
      sx={(theme) => ({
        ...controlSx(theme),
        display: 'inline-flex',
        alignItems: 'center',
        px: 0.25,
        '&:focus-within': {
          boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}`,
        },
      })}
    >
      {button(-1, <RemoveIcon sx={{ fontSize: 16 }} />, `${label} −1`)}
      <InputBase
        value={value}
        error={error}
        placeholder="0"
        onChange={(e) => onText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            step(e.key === 'ArrowUp' ? 1 : -1)
          }
        }}
        inputProps={{
          inputMode: 'numeric',
          'aria-label': label,
          style: { textAlign: 'center', padding: 0 },
        }}
        sx={{ width: 34, fontSize: 14, fontWeight: 600, ...numSx }}
      />
      {button(1, <AddIcon sx={{ fontSize: 16 }} />, `${label} +1`)}
    </Box>
  )
}

/** The editor: each substat's rolls, and the roll value */
function KqmCustomEditor({
  characterKey,
  standard,
  build,
  presets,
  onChange,
  onClose,
}: {
  characterKey: CharacterKey
  standard: KqmStandard
  build?: KqmBuild
  presets?: readonly KqmPreset[]
  onChange: (standard: KqmStandard) => void
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  useCounted('kqm-artifacts')
  const [presetMenu, setPresetMenu] = useState<HTMLElement | null>(null)
  const own = kqmOwnOf(standard)
  const fromRun = build ? kqmBuildRollTotals(build) : undefined
  const [draft, setDraft] = useState(() =>
    draftOf(
      own?.subs ?? fromRun ?? {},
      own?.highest ??
        (!!kqmCustomOf(standard)?.highest || standard === 'perfect')
    )
  )
  const read = readDraft(draft)
  const total = ownRollsTotal(read.own)
  // (each change kept at once when the rolls can be; wrong ones stay here, marked, until put right)
  const update = (next: Draft) => {
    setDraft(next)
    const { own: rolls, ok } = readDraft(next)
    const value = kqmStandardOf(rolls)
    if (ok && !sameKqmStandard(value, standard)) onChange(value)
  }
  const setRolls = (k: SubstatKey, text: string) =>
    update({ ...draft, rolls: { ...draft.rolls, [k]: text } })
  const value = draft.highest ? KQM_SUBSTAT_MAX : KQM_SUBSTAT_ROLLS
  const wrongStat =
    read.typo ?? (read.problem?.kind === 'stat' ? read.problem.key : undefined)
  const status = read.typo
    ? t('teamOpt.kqm.custom.typo', {
        defaultValue: '{{stat}}: a whole number of rolls',
        stat: mainStatCaption(read.typo, t),
      })
    : read.problem
      ? problemText(t, read.problem)
      : t('teamOpt.kqm.custom.ownSummary', {
          defaultValue: '{{total}} of {{max}} rolls',
          total,
          max: kqmOwnRollsMax,
        })
  const sameAsRun =
    !!fromRun &&
    SUBSTATS.every((k) => (read.own.subs[k] ?? 0) === (fromRun[k] ?? 0))
  return (
    <>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1.5,
          py: 1,
          borderBottom: hairline,
        }}
      >
        <MemberAvatar characterKey={characterKey} size={26} />
        <Typography sx={{ ...type.title, flex: 1 }}>
          {t('teamOpt.kqm.custom.heading', 'Custom artifacts')}
        </Typography>
        {!!presets?.length && (
          <>
            <Button
              size="small"
              color="inherit"
              aria-haspopup="menu"
              onClick={(e) => setPresetMenu(e.currentTarget)}
              sx={{
                minWidth: 0,
                py: 0,
                fontSize: 12.5,
                color: 'text.secondary',
              }}
            >
              {t('teamOpt.kqm.custom.preset', 'Use a preset')}
            </Button>
            <Menu
              anchorEl={presetMenu}
              open={!!presetMenu}
              onClose={() => setPresetMenu(null)}
            >
              {presets.map((preset) => (
                <MenuItem
                  key={preset.name}
                  onClick={() => {
                    setPresetMenu(null)
                    onClose()
                    onChange(preset.standard)
                  }}
                  sx={{ display: 'block', maxWidth: 360, whiteSpace: 'normal' }}
                >
                  <Box component="span" sx={{ display: 'block' }}>
                    {preset.name}
                  </Box>
                  <Box
                    component="span"
                    sx={{ ...type.label, display: 'block' }}
                  >
                    {preset.detail}
                  </Box>
                </MenuItem>
              ))}
            </Menu>
          </>
        )}
        <IconButton
          size="small"
          onClick={onClose}
          aria-label={t('teamOpt.kqm.custom.close', 'Close')}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      <Box sx={{ overflowY: 'auto', px: 1.5, pt: 1, pb: 1.25 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            mb: 0.75,
          }}
        >
          <FieldLabel
            tip={t(
              'teamOpt.kqm.custom.ownTip',
              'Each substat’s rolls on the five artifacts, lines and upgrades together. KQM keeps them as set and searches the sets, main stats and weapons around them, skipping main stats that leave no room for them. Each piece holds 4 substats (never its main stat) and 5 upgrades on them, a 4★ piece 3; rolls not set here are on stats nobody counts.'
            )}
          >
            {t('teamOpt.kqm.custom.substats', 'Substat rolls')}
          </FieldLabel>
          <Box sx={{ flex: 1 }} />
          {fromRun && !sameAsRun && (
            <Button
              size="small"
              onClick={() =>
                update({ ...draft, ...draftOf(fromRun, draft.highest) })
              }
              sx={{ minWidth: 0, py: 0, fontSize: 12.5 }}
            >
              {t('teamOpt.kqm.custom.fromRun', 'From the last run')}
            </Button>
          )}
          {total > 0 && (
            <Button
              size="small"
              color="inherit"
              onClick={() => update({ ...draft, rolls: {} })}
              sx={{
                minWidth: 0,
                py: 0,
                fontSize: 12.5,
                color: 'text.secondary',
              }}
            >
              {t('teamOpt.kqm.custom.clear', 'Clear')}
            </Button>
          )}
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto 58px',
            alignItems: 'center',
            columnGap: 1,
            rowGap: 0.5,
          }}
        >
          {SUBSTATS.map((k) => {
            const n = whole(draft.rolls[k])
            const name = mainStatCaption(k, t)
            const wrong = wrongStat === k
            return (
              <Box key={k} sx={{ display: 'contents' }}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    minWidth: 0,
                    fontSize: 13.5,
                    color: wrong
                      ? 'error.main'
                      : n
                        ? 'text.primary'
                        : 'text.secondary',
                    '& svg': { fontSize: 15, flexShrink: 0 },
                  }}
                >
                  <StatIcon statKey={k} />
                  <Box
                    component="span"
                    sx={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {name}
                  </Box>
                </Box>
                <RollStepper
                  value={draft.rolls[k] ?? ''}
                  max={ownStatMax(k)}
                  error={wrong}
                  label={t('teamOpt.kqm.custom.statRolls', {
                    defaultValue: '{{stat}} rolls',
                    stat: name,
                  })}
                  onText={(text) => setRolls(k, text)}
                />
                <Typography
                  component="span"
                  sx={{
                    ...type.label,
                    fontSize: 12.5,
                    textAlign: 'right',
                    ...numSx,
                  }}
                >
                  {n > 0 ? `+${artifactStatValue(k, n * value[k])}` : ''}
                </Typography>
              </Box>
            )
          })}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            mt: 1.5,
            pt: 1.25,
            borderTop: hairline,
          }}
        >
          <FieldLabel
            tip={t(
              'teamOpt.kqm.custom.valueTip',
              'Average: KQM’s average roll (CRIT Rate 3.31%, CRIT DMG 6.62%). Max: every roll at its highest value (3.89%, 7.77%).'
            )}
          >
            {t('teamOpt.kqm.custom.value', 'Roll value')}
          </FieldLabel>
          <Segmented
            size="small"
            value={draft.highest ? 'max' : 'avg'}
            aria-label={t('teamOpt.kqm.custom.value', 'Roll value')}
            options={[
              { value: 'avg', label: t('teamOpt.kqm.custom.avg', 'Average') },
              { value: 'max', label: t('teamOpt.kqm.custom.max', 'Max') },
            ]}
            onChange={(v) => update({ ...draft, highest: v === 'max' })}
          />
        </Box>
      </Box>
      <Box
        role="status"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1.5,
          py: 1,
          borderTop: hairline,
          fontSize: 12.5,
          ...numSx,
          color: read.ok ? 'text.secondary' : 'error.main',
        }}
      >
        <Box sx={{ flex: 1 }}>{status}</Box>
        {/* (a standard not yet its own rolls: kept on the first change, or here as they are) */}
        {!own && read.ok && (
          <Button
            size="small"
            variant="contained"
            onClick={() => onChange(kqmStandardOf(read.own))}
            sx={{ py: 0.25, fontSize: 12.5, flexShrink: 0 }}
          >
            {t('teamOpt.kqm.custom.use', 'Use these')}
          </Button>
        )}
      </Box>
    </>
  )
}
