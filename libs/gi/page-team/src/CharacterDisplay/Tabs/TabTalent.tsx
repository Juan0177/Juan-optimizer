import { CardColumns } from '@genshin-optimizer/common/ui'
import { range } from '@genshin-optimizer/common/util'
import { maxConstellationCount } from '@genshin-optimizer/gi/consts'
import { CharacterContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { isTalentKey } from '@genshin-optimizer/gi/good'
import {
  type DocumentSection,
  getCharSheet,
  type TalentSheetElementKey,
} from '@genshin-optimizer/gi/sheets'
import {
  DataContext,
  DocumentDisplay,
  denseFieldsSx,
  HitModeToggle,
  ReactionToggle,
  TalentDropdown,
  TalentIcon,
} from '@genshin-optimizer/gi/ui'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import { Box, ButtonBase, Typography, useMediaQuery } from '@mui/material'
import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  focusSx,
  hairline,
  Panel,
  quickSx,
  Segmented,
  tokens,
  type,
} from '../../TeamOptimize/ui'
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
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            justifyContent: { xs: 'flex-start', sm: 'flex-end' },
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <HitModeToggle size="small" />
          <ReactionToggle size="small" />
        </Box>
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

/** What a talent does: its text (a click shows it all), figures and switches */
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
      sx={{
        ...denseFieldsSx,
        '& .MuiCollapse-root .MuiTypography-root': {
          fontSize: 14,
          lineHeight: '20px',
        },
      }}
    >
      <DocumentDisplay
        sections={sections}
        hideDesc
        hideHeader={repeatsTitle(talentKey)}
        collapse
        flat
        compact
      />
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
  return (
    <Panel>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.25 }}>
        <TalentIcon src={talent.img} locked={locked} size={44} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            component="h3"
            sx={{ ...type.title, lineHeight: 1.25, overflowWrap: 'anywhere' }}
          >
            {talent.name}
          </Typography>
          <Typography
            sx={{
              ...type.label,
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
            }}
          >
            {locked && <LockRoundedIcon sx={{ fontSize: 13 }} />}
            {subtitle}
          </Typography>
        </Box>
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
      </Box>
      <Box sx={{ opacity: locked ? 0.8 : 1 }}>
        {/* juanlab: WCAG AA anche sui talenti bloccati (era 0.6) */}
        <TalentSections talentKey={talentKey} />
      </Box>
    </Panel>
  )
}

function ConstellationsPanel() {
  const { t } = useTranslation(['page_team', 'page_character', 'sheet_gen'])
  const { data } = useContext(DataContext)
  const constellation = data.get(input.constellation).value
  const { ofBuild, setConstellation } = useSetLevels()
  return (
    <Panel
      title={t('page_character:constellations.title')}
      info={
        ofBuild
          ? t(
              'talents.ofBuild',
              'This build has a constellation and talent levels of its own.'
            )
          : undefined
      }
      actions={
        <Typography sx={type.label}>
          {t('page_character:constellations.level', {
            level: constellation,
            max: maxConstellationCount,
          })}
        </Typography>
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
      <Box sx={{ mt: 1.25 }}>
        {range(1, maxConstellationCount).map((level) => (
          <ConstellationRow
            key={level}
            level={level}
            unlocked={constellation >= level}
          />
        ))}
      </Box>
    </Panel>
  )
}

/** A constellation: what it does shows once it is unlocked, or on a click */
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
  const [open, setOpen] = useState(false)
  const talentKey = `constellation${level}` as TalentSheetElementKey
  const talent = getCharSheet(characterKey, gender).getTalentOfKey(talentKey)
  if (!talent) return null
  const shown = unlocked || open
  return (
    <Box sx={{ py: 0.75, borderTop: hairline, '&:last-of-type': { pb: 0 } }}>
      <ButtonBase
        disabled={unlocked}
        onClick={() => setOpen((open) => !open)}
        aria-expanded={shown}
        sx={{
          width: '100%',
          minHeight: 44,
          gap: 1.25,
          justifyContent: 'flex-start',
          textAlign: 'left',
          borderRadius: tokens.radius.control,
          color: unlocked ? 'text.primary' : 'text.secondary',
          ...quickSx,
          ...focusSx,
          '&:hover': { color: 'text.primary' },
        }}
      >
        <TalentIcon src={talent.img} locked={!unlocked} size={36} />
        <Typography
          component="span"
          sx={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600 }}
        >
          <Box
            component="span"
            sx={{ mr: 0.75, color: 'text.secondary', fontWeight: 650 }}
          >
            C{level}
          </Box>
          {talent.name}
        </Typography>
        {!unlocked && (
          <>
            <LockRoundedIcon
              titleAccess={t('constellations.locked')}
              sx={{ fontSize: 15, opacity: 0.7 }}
            />
            <ExpandMoreRoundedIcon
              sx={{
                fontSize: 18,
                transition: 'transform .2s',
                transform: open ? 'rotate(180deg)' : 'none',
              }}
            />
          </>
        )}
      </ButtonBase>
      {shown && (
        <Box sx={{ pt: 0.5, pb: 0.75, opacity: unlocked ? 1 : 0.75 }}>
          <TalentSections talentKey={talentKey} />
        </Box>
      )}
    </Box>
  )
}
