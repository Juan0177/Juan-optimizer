import { CardColumns, InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { range } from '@genshin-optimizer/common/util'
import { maxConstellationCount } from '@genshin-optimizer/gi/consts'
import { CharacterContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { isTalentKey } from '@genshin-optimizer/gi/good'
import {
  type DocumentSection,
  getCharSheet,
  type TalentSheetElementKey,
} from '@genshin-optimizer/gi/sheets'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  DataContext,
  DocumentDisplay,
  TalentDropdown,
  TalentIcon,
} from '@genshin-optimizer/gi/ui'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import { alpha, Box, Typography, useMediaQuery } from '@mui/material'
import type { SxProps, Theme } from '@mui/material/styles'
import { type ReactNode, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, Panel, Segmented, tokens, type } from '../../TeamOptimize/ui'
import { useSetLevels } from '../../useSetLevels'
import { Beside } from '../Beside'

/** The character's talents with their levels and damage, and its constellations */
export default function TabTalent() {
  const { t } = useTranslation(['page_team', 'sheet_gen'])
  // Load tooltip translations
  useTranslation('tooltips_gen')
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  // (three columns of panels beside the constellations)
  const wide = useMediaQuery('(min-width: 1400px)')
  const sheet = getCharSheet(characterKey, gender)
  const has = (key: TalentSheetElementKey) => !!sheet.getTalentOfKey(key)
  const passives: [key: TalentSheetElementKey, label: string][] = [
    ['sprint', t('sheet_gen:talents.altSprint')],
    ['passive3', t('sheet_gen:unlockPassive3')],
    ['passive', t('talents.passive', 'Passive')],
    ['lockedPassive', t('sheet_gen:unlockLockedPassive')],
  ]
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          lg: 'minmax(0, 1fr) 372px',
        },
        alignItems: 'start',
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <CardColumns columns={wide ? 3 : { xs: 1, sm: 2 }} spacing={1.5}>
          {(['auto', 'skill', 'burst'] as const).map((key) => (
            <TalentPanel
              key={key}
              talentKey={key}
              subtitle={t(`sheet_gen:talents.${key}`)}
            />
          ))}
          <AscensionPanel />
          {passives
            .filter(([key]) => has(key))
            .map(([key, label]) => (
              <TalentPanel key={key} talentKey={key} subtitle={label} />
            ))}
        </CardColumns>
      </Box>
      <Beside>
        <ConstellationsPanel />
      </Beside>
    </Box>
  )
}

/** (a section's own heading repeats the talent's when it is about that talent) */
const repeatsTitle =
  (talentKey: TalentSheetElementKey) =>
  ({ header }: DocumentSection) => {
    const action = header?.action
    return (
      !!action &&
      typeof action === 'object' &&
      'props' in action &&
      !!action.props.children?.props?.key18?.includes(talentKey)
    )
  }

/** What kind of talent a card is about, by colour: the same on every character */
const kindColors = {
  auto: '#d3a45f',
  skill: '#5fa8e0',
  burst: '#e0718f',
  ascension: '#62c4a0',
  constellation: '#a594ea',
  passive: '#a9aeb8',
} as const
type Kind = keyof typeof kindColors
const kindOf = (key: TalentSheetElementKey): Kind =>
  key === 'auto' || key === 'skill' || key === 'burst' ? key : 'passive'

/** The story at the end of a talent's text (the Archive has it) */
const story = '.MuiTypography-root:has(> i)'

const badgeSx = (color: string) => ({
  bgcolor: alpha(color, 0.18),
  color,
  fontWeight: 700,
})

/** A talent's texts, and its figures in tables: each with the buff or passive they come from on top */
const sectionsSx = {
  '& .sheet-text .MuiTypography-root': { fontSize: 14, lineHeight: '20px' },
  '& .sheet-text > :last-child': { mb: 0 },
  [`& .sheet-text ${story}, & .sheet-text ${story} ~ .MuiTypography-root`]: {
    display: 'none',
  },
  '& .sheet-text ul': { my: 0, pl: 2.25 },

  '& .sheet-group': {
    border: hairline,
    borderRadius: tokens.radius.inset,
    bgcolor: tokens.inset,
    overflow: 'hidden',
    '&:not(:has(.MuiListItem-root, .sheet-state, .MuiDivider-root, .MuiTypography-root))':
      { display: 'none' },
    '& > .MuiBox-root': { gap: 0 },
    '& > .MuiDivider-root': { borderColor: tokens.hairline },
    // (the passive or constellation the figures come from)
    '& > .MuiBox-root:has(> .MuiTypography-subtitle2)': {
      gap: 1,
      px: 1.25,
      py: 0.75,
      bgcolor: tokens.raised,
      '& > .MuiTypography-subtitle2': {
        fontSize: 13.5,
        fontWeight: 650,
        lineHeight: '20px',
      },
    },
    '& [data-talent^="passive"]': badgeSx(kindColors.ascension),
    '& [data-talent^="constellation"]': badgeSx(kindColors.constellation),
  },
  '& .sheet-states': { gap: 0 },
  '& .sheet-state': { px: 1.25, py: 0.75, bgcolor: tokens.raised },
  '& .sheet-state + .sheet-state, & .MuiDivider-root + .MuiBox-root > .sheet-state':
    { borderTop: hairline },
  '& .sheet-state + .MuiList-root, & .sheet-states + .MuiList-root': {
    borderTop: hairline,
  },
  '& .MuiList-root': {
    p: 0,
    borderRadius: 0,
    bgcolor: 'transparent',
  },
  '& .sheet-group .MuiList-root > .MuiListItem-root': {
    minHeight: 31,
    px: 1.25,
    py: 0.5,
    gap: 0.75,
    bgcolor: 'transparent',
    color: 'text.secondary',
    '& + .MuiListItem-root': { borderTop: hairline },
    '& > .MuiTypography-root': { fontSize: 13.5, lineHeight: '20px', mr: 0 },
    '& > .MuiTypography-root > .MuiSvgIcon-root': { fontSize: 17 },
    // the figure: at the right edge of every row
    '& > p.MuiTypography-root:last-of-type': {
      order: 2,
      ml: 'auto',
      flexShrink: 0,
      flexWrap: 'nowrap',
      whiteSpace: 'nowrap',
      color: 'text.primary',
      fontWeight: 600,
      fontVariantNumeric: 'tabular-nums',
    },
    // how it is worked out: beside its name
    '& > .MuiSvgIcon-root': {
      order: 1,
      flexShrink: 0,
      fontSize: 14,
      opacity: 0.45,
      '&:hover': { opacity: 1 },
    },
  },
} as const

/** What a talent does: its text, figures and the state its buffs are in */
function TalentSections({ talentKey }: { talentKey: TalentSheetElementKey }) {
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const sections = getCharSheet(characterKey, gender).getTalentOfKey(
    talentKey
  )?.sections
  if (!sections) return null
  return (
    <Box
      sx={[
        sectionsSx,
        // (the parts of a card: Normal, Charged and Plunging Attack)
        talentKey === 'auto' && {
          '& * + .sheet-text': { borderTop: hairline, pt: 1.25, mt: 0.5 },
        },
      ]}
    >
      <DocumentDisplay
        sections={sections}
        hideDesc
        hideHeader={repeatsTitle(talentKey)}
        flat
        compact
      />
    </Box>
  )
}

/** A card with its kind's colour behind its heading */
function KindPanel({
  kind,
  header,
  children,
}: {
  kind: Kind
  header: ReactNode
  children: ReactNode
}) {
  const color = kindColors[kind]
  return (
    <Panel
      sx={{
        p: { xs: 0, sm: 0 },
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          px: tokens.pad,
          py: 1.25,
          bgcolor: alpha(color, 0.15),
          borderBottom: `1px solid ${alpha(color, 0.28)}`,
        }}
      >
        {header}
      </Box>
      <Box sx={{ p: tokens.pad }}>{children}</Box>
    </Panel>
  )
}

function KindTitle({
  kind,
  label,
  children,
}: {
  kind: Kind
  label: ReactNode
  children: ReactNode
}) {
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: 13,
          fontWeight: 650,
          lineHeight: 1.35,
          color: kindColors[kind],
        }}
      >
        {label}
      </Typography>
      <Typography
        component="h3"
        sx={{ ...type.title, lineHeight: 1.25, overflowWrap: 'anywhere' }}
      >
        {children}
      </Typography>
    </Box>
  )
}

function TalentPanel({
  talentKey,
  subtitle,
}: {
  talentKey: TalentSheetElementKey
  subtitle: string
}) {
  const { t } = useTranslation('page_team')
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const { setTalent } = useSetLevels()
  const talent = getCharSheet(characterKey, gender).getTalentOfKey(talentKey)
  if (!talent) return null
  const kind = kindOf(talentKey)
  return (
    <KindPanel
      kind={kind}
      header={
        <>
          <TalentIcon src={talent.img} size={44} />
          <KindTitle kind={kind} label={subtitle}>
            {talent.name}
          </KindTitle>
          {isTalentKey(talentKey) && (
            <TalentDropdown
              talentKey={talentKey}
              setTalent={(level) => setTalent(talentKey, level)}
              title={(level) =>
                `${t('teamOpt.result.levelShort', 'Lv.')} ${level}`
              }
              dropDownButtonProps={{
                fullWidth: false,
                size: 'small',
                variant: 'outlined',
                sx: { flexShrink: 0, minWidth: 0, whiteSpace: 'nowrap' },
              }}
            />
          )}
        </>
      }
    >
      <TalentSections talentKey={talentKey} />
    </KindPanel>
  )
}

/** The two passives a character's ascension unlocks */
function AscensionPanel() {
  const { t } = useTranslation('page_team')
  const { data } = useContext(DataContext)
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const sheet = getCharSheet(characterKey, gender)
  const ascension = data.get(input.asc).value
  const rows = (
    [
      ['passive1', 1],
      ['passive2', 4],
    ] as const
  ).filter(([key]) => sheet.getTalentOfKey(key))
  if (!rows.length) return null
  return (
    <KindPanel
      kind="ascension"
      header={
        <Typography
          component="h3"
          sx={{ ...type.title, color: kindColors.ascension }}
        >
          {t('talents.ascension', 'Ascension passives')}
        </Typography>
      }
    >
      <Rows>
        {rows.map(([key, phase]) => (
          <UnlockRow
            key={key}
            kind="ascension"
            talentKey={key}
            tag={`A${phase}`}
            unlocked={ascension >= phase}
          />
        ))}
      </Rows>
    </KindPanel>
  )
}

function ConstellationsPanel() {
  const { t } = useTranslation(['page_team', 'page_character', 'sheet_gen'])
  const { data } = useContext(DataContext)
  const constellation = data.get(input.constellation).value
  const { ofBuild, setConstellation } = useSetLevels()
  return (
    <KindPanel
      kind="constellation"
      header={
        <>
          <Typography
            component="h3"
            sx={{
              ...type.title,
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              flex: 1,
              color: kindColors.constellation,
            }}
          >
            {t('page_character:constellations.title')}
            {ofBuild && (
              <InfoTooltipInline
                title={t(
                  'talents.ofBuild',
                  'This build has a constellation and talent levels of its own.'
                )}
              />
            )}
          </Typography>
          <Typography sx={type.label}>
            {t('page_character:constellations.level', {
              level: constellation,
              max: maxConstellationCount,
            })}
          </Typography>
        </>
      }
    >
      <Segmented
        fullWidth
        size="small"
        value={constellation}
        aria-label={t('page_character:constellations.setLevel')}
        options={range(0, maxConstellationCount).map((level) => ({
          value: level,
          label: `C${level}`,
          ariaLabel: t('sheet_gen:constellationLvl', { level }),
        }))}
        onChange={setConstellation}
      />
      <Rows sx={{ mt: 1.75 }}>
        {range(1, maxConstellationCount).map((level) => (
          <UnlockRow
            key={level}
            kind="constellation"
            talentKey={`constellation${level}` as TalentSheetElementKey}
            tag={`C${level}`}
            unlocked={constellation >= level}
          />
        ))}
      </Rows>
    </KindPanel>
  )
}

const Rows = ({
  sx,
  children,
}: {
  sx?: SxProps<Theme>
  children: ReactNode
}) => (
  <Box
    sx={[
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        '& > * + *': { borderTop: hairline, pt: 1.5 },
      },
      ...(Array.isArray(sx) ? sx : [sx]),
    ]}
  >
    {children}
  </Box>
)

/** A constellation or ascension passive and what it does; one not unlocked is dimmed */
function UnlockRow({
  kind,
  talentKey,
  tag,
  unlocked,
}: {
  kind: Kind
  talentKey: TalentSheetElementKey
  tag: string
  unlocked: boolean
}) {
  const { t } = useTranslation('page_character')
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const talent = getCharSheet(characterKey, gender).getTalentOfKey(talentKey)
  if (!talent) return null
  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 0.75,
          color: unlocked ? 'text.primary' : 'text.secondary',
        }}
      >
        <TalentIcon src={talent.img} locked={!unlocked} size={36} />
        <Box
          component="span"
          sx={{
            px: 0.75,
            borderRadius: '4px',
            fontSize: 12.5,
            fontWeight: 700,
            lineHeight: '20px',
            ...(unlocked
              ? { bgcolor: kindColors[kind], color: giTokens.panelDark }
              : { border: hairline }),
          }}
        >
          {tag}
        </Box>
        <Typography
          component="h4"
          sx={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 650 }}
        >
          {talent.name}
        </Typography>
        {!unlocked && (
          <LockRoundedIcon
            titleAccess={t('constellations.locked')}
            sx={{ fontSize: 15, opacity: 0.7 }}
          />
        )}
      </Box>
      <Box sx={{ opacity: unlocked ? 1 : 0.65 }}>
        <TalentSections talentKey={talentKey} />
      </Box>
    </Box>
  )
}
