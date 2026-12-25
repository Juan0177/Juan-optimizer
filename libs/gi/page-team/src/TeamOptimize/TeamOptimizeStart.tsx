import {
  type RotationTemplate,
  templatesForTeam,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import SyncAltRoundedIcon from '@mui/icons-material/SyncAltRounded'
import { alpha, Box, ButtonBase, Tooltip, Typography } from '@mui/material'
import { type ReactNode, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import {
  ease,
  finePointer,
  pressSx,
  reducedMotion,
  riseInSx,
  spotlightSx,
  trackPointer,
} from './motion'
import { TemplateCards } from './RotationTemplates'
import { focusSx, hairline, quickSx, tokens, type } from './ui'
import { GCSIM_BLUE, GcsimMark } from './WriterToolbar'

/** Whether this tab has moved from the start screen to manual attack entry. */
export function useManualStart(teamId: string, kqm: boolean) {
  const database = useDatabase()
  const document =
    useTeam(teamId)?.rotationDocuments?.[kqm ? 'kqm' : 'inventory']
  const chooseManual = useCallback(() => {
    database.teams.setRotationField(
      kqm ? `${teamId}_kqm` : teamId,
      'Manual',
      '1'
    )
  }, [database, kqm, teamId])
  return { manual: document?.Manual === '1', chooseManual }
}

/** The tiles' picture area (shorter on phones, where the tiles stack) */
const PREVIEW_HEIGHT = { xs: 92, sm: 112 }

/**
 * The rotation before it has anything in it: the ways to start, each a tile with a small picture
 * of what it gives (rotations found and ranked; a written line of the team's actions; the members'
 * attack rows). Finding one opens the search (`search` draws its tile, given what opens it), writing
 * opens the writer, and adding attacks shows the members' attack lists (remembered). Under them, the
 * built-in templates for the team's main DPS (one opens in the writer). `onGcsim`: the writer,
 * importing a gcsim config. `copy`: the other tab's rotation, when it has one. `footer`: Import.
 */
export function TeamOptimizeStart({
  members,
  search,
  onWrite,
  onTemplate,
  onStarter,
  onManual,
  onGcsim,
  copy,
  footer,
  disabled,
}: {
  members: CharacterKey[]
  search?: (tile: (open: () => void) => ReactNode) => ReactNode
  onWrite: () => void
  onTemplate: (template: RotationTemplate) => void
  onStarter: () => void
  onManual: () => void
  onGcsim?: () => void
  /** The other tab's rotation, copied here */
  copy?: { label: string; tip: string; onClick: () => void }
  footer?: ReactNode
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const templates = useMemo(() => templatesForTeam(members), [members])
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        pt: { xs: 1, sm: 1.5 },
        pb: { xs: 2.5, sm: 4 },
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
          },
          gap: 1.5,
          width: '100%',
          maxWidth: 620,
        }}
      >
        {search?.((open) => (
          <Tile
            wide
            delay={0}
            label={t('teamOpt.start.search', 'Find the best rotation')}
            note={t(
              'teamOpt.start.searchNote',
              'Pick your main DPS. It plays thousands of rotations and finds builds for the best ones.'
            )}
            onClick={open}
            disabled={disabled}
          >
            <RankedRotations members={members} />
          </Tile>
        ))}
        <Tile
          delay={search ? 50 : 0}
          label={t('teamOpt.start.write', 'Write rotation')}
          tip={t(
            'teamOpt.start.writeTip',
            'Type it the way players do ("Bennett E Q -> …"): the attacks, hits and timing come from each kit.'
          )}
          onClick={onWrite}
          disabled={disabled}
        >
          <WrittenLine members={members} />
        </Tile>
        <Tile
          delay={search ? 100 : 70}
          label={t('teamOpt.start.manual', 'Add attacks')}
          tip={t(
            'teamOpt.start.manualTip',
            'Pick each member’s talents and how often they hit, by hand.'
          )}
          onClick={onManual}
          disabled={disabled}
        >
          <AttackRows members={members} />
        </Tile>
      </Box>
      {copy && <CopyStrip {...copy} disabled={disabled} />}
      {onGcsim && <GcsimStrip onClick={onGcsim} disabled={disabled} />}
      {!disabled && (
        <TemplateCards
          templates={templates}
          team={members}
          onPick={onTemplate}
          onStarter={onStarter}
        />
      )}
      {footer && <Box sx={{ mt: 2 }}>{footer}</Box>}
    </Box>
  )
}

function Tile({
  wide,
  delay,
  label,
  note,
  tip,
  onClick,
  disabled,
  children,
}: {
  /** The way to start most teams want: across both columns, in gold */
  wide?: boolean
  /** It comes in after this long (ms) */
  delay: number
  label: string
  /** Under its label */
  note?: string
  tip?: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  const gold = giTokens.gold
  return (
    <Tooltip arrow title={tip ?? ''} placement="top" enterDelay={400}>
      <ButtonBase
        onClick={onClick}
        onPointerMove={trackPointer}
        disabled={disabled}
        focusRipple
        aria-label={label}
        sx={{
          ...quickSx,
          ...focusSx,
          ...pressSx,
          ...spotlightSx(gold, 320),
          ...riseInSx(delay),
          transition: `${quickSx.transition}, box-shadow .3s ${ease.silk}`,
          display: 'flex',
          flexDirection: wide ? { xs: 'column', sm: 'row' } : 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          gridColumn: wide ? '1 / -1' : undefined,
          overflow: 'hidden',
          textAlign: 'left',
          borderRadius: tokens.radius.inset,
          bgcolor: tokens.inset,
          border: hairline,
          borderColor: wide ? alpha(gold, 0.4) : tokens.hairline,
          '&:hover': {
            bgcolor: alpha(giTokens.parchment, 0.025),
            borderColor: wide ? alpha(gold, 0.75) : tokens.hairlineStrong,
          },
          '&:hover .tile-arrow': { color: wide ? gold : 'text.primary' },
          [finePointer]: {
            '&:hover::before': { opacity: 1 },
            // (no lift: a tile moving off a pointer on its edge would flicker in and out of hover)
            '&:hover': { boxShadow: '0 18px 36px -18px rgba(0, 0, 0, .85)' },
            '&:hover .tile-arrow': { transform: 'translateX(4px)' },
          },
          '&.Mui-disabled': { opacity: 0.5 },
        }}
      >
        <Box
          aria-hidden
          sx={{
            height: PREVIEW_HEIGHT,
            display: 'grid',
            placeItems: 'center',
            px: 2,
            borderBottom: wide ? { xs: hairline, sm: 'none' } : hairline,
            ...(wide && {
              width: { sm: '50%' },
              borderRight: { sm: hairline },
            }),
          }}
        >
          {children}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 2,
            py: 1.5,
            flexGrow: wide ? 1 : undefined,
          }}
        >
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography sx={type.title}>{label}</Typography>
            {note && (
              <Typography sx={{ ...type.label, fontSize: 12.5, mt: 0.25 }}>
                {note}
              </Typography>
            )}
          </Box>
          <ArrowForwardRoundedIcon
            className="tile-arrow"
            sx={{
              ...quickSx,
              transition: `${quickSx.transition}, transform .3s ${ease.spring}`,
              fontSize: 18,
              color: wide ? gold : 'text.secondary',
            }}
          />
        </Box>
      </ButtonBase>
    </Tooltip>
  )
}

/** A key of the written rotation (E, Q, N2, CA); on the tile's hover, pressed in its turn */
function Key({ children, index }: { children: string; index: number }) {
  return (
    <Box
      component="span"
      className="start-key"
      style={{ animationDelay: `${index * 90}ms` }}
      sx={{
        height: 24,
        minWidth: 24,
        px: 0.75,
        display: 'inline-grid',
        placeItems: 'center',
        borderRadius: 1,
        border: `1px solid ${tokens.hairlineStrong}`,
        bgcolor: tokens.panel,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 12,
        fontWeight: 600,
        color: 'text.primary',
        lineHeight: 1,
      }}
    >
      {children}
    </Box>
  )
}

/** The written line's keys pressed one after another, and the caret blinking, on hover */
const writtenHoverSx = {
  '@keyframes startKeyPress': {
    '0%, 100%': { transform: 'none' },
    '35%': {
      transform: 'translateY(1.5px) scale(.94)',
      borderColor: alpha(giTokens.parchment, 0.45),
      backgroundColor: giTokens.panelRaised,
    },
  },
  '@keyframes startCaret': { '50%': { opacity: 0 } },
  [finePointer]: {
    '.MuiButtonBase-root:hover & .start-key': {
      animation: `startKeyPress .42s ${ease.silk} both`,
    },
  },
  '& .start-caret': { animation: 'startCaret 1.05s steps(1) infinite' },
  [reducedMotion]: {
    '& .start-key, & .start-caret': { animation: 'none !important' },
  },
} as const

/** The members' rows on hover: the add buttons turn, a new row slides in */
const rowsHoverSx = {
  '& .start-add': {
    transition: `transform .35s ${ease.spring}, color .2s, border-color .2s`,
  },
  '& .start-ghost': {
    opacity: 0,
    transform: 'translateY(6px)',
    transition: `opacity .3s, transform .35s ${ease.silk}`,
  },
  [finePointer]: {
    '.MuiButtonBase-root:hover & .start-add': {
      transform: 'rotate(90deg)',
      color: giTokens.signal,
      borderColor: alpha(giTokens.signal, 0.5),
    },
    '.MuiButtonBase-root:hover & .start-ghost': {
      opacity: 1,
      transform: 'none',
    },
  },
} as const

/** The ranking's bars growing one after another, on hover */
const rankedHoverSx = {
  '@keyframes startBar': { from: { transform: 'scaleX(0)' } },
  '& .start-bar': { transformOrigin: 'left' },
  [finePointer]: {
    '.MuiButtonBase-root:hover & .start-bar': {
      animation: `startBar .55s ${ease.silk} both`,
    },
  },
  [reducedMotion]: { '& .start-bar': { animation: 'none !important' } },
} as const

/** The team in a few orders, each with a bar for its DPS, the best first */
function RankedRotations({ members }: { members: CharacterKey[] }) {
  const [main, ...others] = members
  const orders = [
    [...others, main],
    [...others.slice(1), ...others.slice(0, 1), main],
    [main, ...others],
  ].map((order) => order.filter((key) => key !== undefined))
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 250,
        display: 'grid',
        gap: 1,
        ...rankedHoverSx,
      }}
    >
      {orders.map((order, i) => (
        <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          {order.map((key) => (
            <MemberAvatar key={key} characterKey={key} size={20} />
          ))}
          <Box sx={{ flexGrow: 1, ml: 0.75 }}>
            <Box
              className="start-bar"
              style={{ animationDelay: `${i * 70}ms` }}
              sx={{
                height: 6,
                borderRadius: 1.5,
                width: `${[100, 82, 67][i]}%`,
                bgcolor: i
                  ? alpha(giTokens.parchment, [0, 0.2, 0.12][i])
                  : giTokens.gold,
              }}
            />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

/** "Support E Q → Main N2 CA", with the team's own faces, and the writer's caret */
function WrittenLine({ members }: { members: CharacterKey[] }) {
  const [main, support] = members
  let key = 0
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        ...writtenHoverSx,
      }}
    >
      {support && (
        <>
          <MemberAvatar characterKey={support} size={24} />
          <Key index={key++}>E</Key>
          <Key index={key++}>Q</Key>
          <ArrowForwardRoundedIcon
            sx={{ fontSize: 14, color: 'text.secondary', mx: 0.5 }}
          />
        </>
      )}
      {main && <MemberAvatar characterKey={main} size={24} />}
      {!support && <Key index={key++}>E</Key>}
      <Key index={key++}>N2</Key>
      <Key index={key++}>CA</Key>
      <Box
        component="span"
        className="start-caret"
        sx={{
          width: 2,
          height: 18,
          ml: 0.25,
          borderRadius: 1,
          bgcolor: giTokens.gold,
        }}
      />
    </Box>
  )
}

/** The members' attack rows, each with its add button */
function AttackRows({ members }: { members: CharacterKey[] }) {
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 210,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        ...rowsHoverSx,
      }}
    >
      {members.slice(0, 3).map((k, i) => (
        <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <MemberAvatar characterKey={k} size={20} />
          <Box
            sx={{
              height: 6,
              borderRadius: 1.5,
              width: `${[46, 34, 40][i]}%`,
              bgcolor: alpha(giTokens.parchment, 0.14),
            }}
          />
          <Box
            sx={{
              height: 6,
              borderRadius: 1.5,
              width: `${[16, 22, 12][i]}%`,
              bgcolor: alpha(giTokens.parchment, 0.07),
            }}
          />
          <Box sx={{ flexGrow: 1 }} />
          <Box
            className="start-add"
            sx={{
              width: 18,
              height: 18,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              border: `1px solid ${tokens.hairlineStrong}`,
              color: 'text.secondary',
              '& svg': { fontSize: 13 },
            }}
          >
            <AddRoundedIcon />
          </Box>
        </Box>
      ))}
      {/* a hit being added, shown on hover */}
      <Box
        className="start-ghost"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 3.5 }}
      >
        <Box
          sx={{
            height: 6,
            width: '30%',
            borderRadius: 1.5,
            bgcolor: alpha(giTokens.signal, 0.45),
          }}
        />
      </Box>
    </Box>
  )
}

/** The other tab's rotation, copied into this one (a strip like gcsim's, in the page's own tones) */
function CopyStrip({
  label,
  tip,
  onClick,
  disabled,
}: {
  label: string
  tip: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      focusRipple
      sx={{
        ...quickSx,
        ...focusSx,
        ...pressSx,
        ...riseInSx(120),
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        width: '100%',
        maxWidth: 620,
        mt: 1.5,
        px: { xs: 1.5, sm: 2 },
        py: 1.25,
        textAlign: 'left',
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: hairline,
        '&:hover': {
          bgcolor: alpha(giTokens.parchment, 0.025),
          borderColor: tokens.hairlineStrong,
        },
        [finePointer]: {
          '&:hover .tile-arrow': { transform: 'translateX(4px)' },
        },
        '&.Mui-disabled': { opacity: 0.5 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          display: 'grid',
          placeItems: 'center',
          width: 36,
          height: 36,
          flexShrink: 0,
          borderRadius: '50%',
          bgcolor: alpha(giTokens.parchment, 0.08),
          color: 'text.secondary',
        }}
      >
        <SyncAltRoundedIcon sx={{ fontSize: 20 }} />
      </Box>
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 650 }}>{label}</Typography>
        <Typography sx={{ ...type.label, fontSize: 12, mt: 0.25 }}>
          {tip}
        </Typography>
      </Box>
      <ArrowForwardRoundedIcon
        className="tile-arrow"
        sx={{
          fontSize: 20,
          color: 'text.secondary',
          flexShrink: 0,
          transition: `transform .22s ${ease.spring}`,
        }}
      />
    </ButtonBase>
  )
}

/** A gcsim config to start from: the writer, its gcsim import open (gcsim's mascot and blue) */
function GcsimStrip({
  onClick,
  disabled,
}: {
  onClick: () => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      focusRipple
      sx={{
        ...quickSx,
        ...focusSx,
        ...pressSx,
        ...riseInSx(140),
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        width: '100%',
        maxWidth: 620,
        mt: 1.5,
        px: { xs: 1.5, sm: 2 },
        py: 1.25,
        textAlign: 'left',
        borderRadius: tokens.radius.inset,
        bgcolor: alpha(GCSIM_BLUE, 0.07),
        border: `1px solid ${alpha(GCSIM_BLUE, 0.3)}`,
        '&:hover': {
          bgcolor: alpha(GCSIM_BLUE, 0.13),
          borderColor: alpha(GCSIM_BLUE, 0.55),
        },
        [finePointer]: {
          '&:hover .tile-arrow': { transform: 'translateX(4px)' },
        },
        '&.Mui-disabled': { opacity: 0.5 },
      }}
    >
      <GcsimMark size={36} />
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 650, color: '#cfe0fb' }}>
          {t('teamOpt.start.gcsim', 'Import from gcsim')}
        </Typography>
        <Typography sx={{ ...type.label, fontSize: 12, mt: 0.25 }}>
          {t(
            'teamOpt.start.gcsimTip',
            'Paste a gcsim config, its rotation or a gcsim.app or KQM share link: it is written out in this writer’s words, with what reads differently listed.'
          )}
        </Typography>
      </Box>
      <ArrowForwardRoundedIcon
        className="tile-arrow"
        sx={{
          fontSize: 20,
          color: '#b9d4fb',
          flexShrink: 0,
          transition: `transform .22s ${ease.spring}`,
        }}
      />
    </ButtonBase>
  )
}
