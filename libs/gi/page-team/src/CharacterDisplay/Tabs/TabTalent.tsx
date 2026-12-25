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
  denseFieldsSx,
  TalentDropdown,
  TalentIcon,
} from '@genshin-optimizer/gi/ui'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import { alpha, Box, Typography, useMediaQuery } from '@mui/material'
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
  const { data } = useContext(DataContext)
  // (three columns of panels beside the constellations)
  const wide = useMediaQuery('(min-width: 1400px)')
  const sheet = getCharSheet(characterKey, gender)
  const ascension = data.get(input.asc).value
  const has = (key: TalentSheetElementKey) => !!sheet.getTalentOfKey(key)
  const passives: [key: TalentSheetElementKey, label: string, asc: number][] = [
    ['sprint', t('sheet_gen:talents.altSprint'), 0],
    ['passive1', t('sheet_gen:unlockPassive1'), 1],
    ['passive2', t('sheet_gen:unlockPassive2'), 4],
    ['passive3', t('sheet_gen:unlockPassive3'), 0],
    ['passive', t('talents.passive', 'Passive'), 0],
    ['lockedPassive', t('sheet_gen:unlockLockedPassive'), 0],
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
          {passives
            .filter(([key]) => has(key))
            .map(([key, label, asc]) => (
              <TalentPanel
                key={key}
                talentKey={key}
                subtitle={label}
                locked={ascension < asc}
              />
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
  constellation: '#a594ea',
  passive: '#a9aeb8',
} as const
type Kind = keyof typeof kindColors
const kindOf = (key: TalentSheetElementKey): Kind =>
  key === 'auto' || key === 'skill' || key === 'burst' ? key : 'passive'

const isText = (section: DocumentSection) => 'text' in section

/** A Skill or Burst has its figures first: its text can take the height of a screen */
function figuresFirst(sections: DocumentSection[]) {
  const first = sections.findIndex((section) => !isText(section))
  return first > 0
    ? [...sections.slice(first), ...sections.slice(0, first)]
    : sections
}

/** The story at the end of a talent's text (the Archive has it) */
const story = '.MuiTypography-root:has(> i)'

const sectionsSx = {
  ...denseFieldsSx,
  '& .sheet-text .MuiTypography-root': { fontSize: 14, lineHeight: '20px' },
  '& .sheet-text > :last-child': { mb: 0 },
  [`& .sheet-text ${story}, & .sheet-text ${story} ~ .MuiTypography-root`]: {
    display: 'none',
  },
  '& .sheet-text ul': { my: 0, pl: 2.25 },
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
  const figures = talentKey === 'skill' || talentKey === 'burst'
  return (
    <Box
      sx={[
        sectionsSx,
        // (the parts of a card: Normal, Charged and Plunging Attack, or its figures and its text)
        (talentKey === 'auto' || figures) && {
          '& * + .sheet-text': { borderTop: hairline, pt: 1.25, mt: 0.5 },
        },
      ]}
    >
      <DocumentDisplay
        sections={figures ? figuresFirst(sections) : sections}
        hideDesc
        hideHeader={repeatsTitle(talentKey)}
        flat
        compact
      />
    </Box>
  )
}

/** A card with its kind's colour in a strip across the top */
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
        borderTop: `3px solid ${color}`,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          px: tokens.pad,
          py: 1.25,
          bgcolor: alpha(color, 0.12),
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
  locked = false,
  children,
}: {
  kind: Kind
  label: ReactNode
  locked?: boolean
  children: ReactNode
}) {
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          fontSize: 13,
          fontWeight: 650,
          lineHeight: 1.35,
          color: kindColors[kind],
        }}
      >
        {locked && <LockRoundedIcon sx={{ fontSize: 13 }} />}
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
  locked = false,
}: {
  talentKey: TalentSheetElementKey
  subtitle: string
  /** Not unlocked at the character's ascension */
  locked?: boolean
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
          <TalentIcon src={talent.img} locked={locked} size={44} />
          <KindTitle kind={kind} label={subtitle} locked={locked}>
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
      <Box sx={{ opacity: locked ? 0.6 : 1 }}>
        <TalentSections talentKey={talentKey} />
      </Box>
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
      <Box sx={{ mt: 0.5 }}>
        {range(1, maxConstellationCount).map((level) => (
          <ConstellationRow
            key={level}
            level={level}
            unlocked={constellation >= level}
          />
        ))}
      </Box>
    </KindPanel>
  )
}

/** A constellation and what it does; one the character doesn't have is dimmed */
function ConstellationRow({
  level,
  unlocked,
}: {
  level: number
  unlocked: boolean
}) {
  const { t } = useTranslation('page_character')
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const talentKey = `constellation${level}` as TalentSheetElementKey
  const talent = getCharSheet(characterKey, gender).getTalentOfKey(talentKey)
  if (!talent) return null
  const color = kindColors.constellation
  return (
    <Box
      sx={{
        py: 1.25,
        borderTop: level > 1 ? hairline : undefined,
        '&:last-of-type': { pb: 0 },
      }}
    >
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
              ? { bgcolor: color, color: giTokens.panelDark }
              : { border: hairline }),
          }}
        >
          C{level}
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
