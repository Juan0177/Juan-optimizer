import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { insideStates } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type {
  CharacterSheet,
  DocumentSection,
} from '@genshin-optimizer/gi/sheets'
import { MoonsignConditionalSection } from '@genshin-optimizer/gi/sheets'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  CharacterBanner,
  CharacterCardRoot,
  CharacterName,
  CharIconSide,
  DataContext,
  DocumentDisplay,
  denseFieldsSx,
} from '@genshin-optimizer/gi/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import StarOutlineRoundedIcon from '@mui/icons-material/StarOutlineRounded'
import StarRoundedIcon from '@mui/icons-material/StarRounded'
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import type { BoxProps, ButtonBaseProps } from '@mui/material'
import {
  alpha,
  Box,
  Button,
  IconButton,
  Skeleton,
  Tooltip,
} from '@mui/material'
import { memo, Suspense, useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { setSections } from '../Buffs/sections'
import { BuildPill } from '../BuildSwitcher'
import { openBuildStudio } from '../CharacterDisplay/BuildStudio'
import { MemberBadges } from '../Members/MemberBadges'
import { MemberContexts } from '../Members/MemberContexts'
import { MemberGrip } from '../Members/MemberGrip'
import type { MemberActions } from '../Members/useRoster'
import { finePointer } from '../TeamOptimize/motion'
import { definedPaths } from '../TeamOptimize/sheetLinks'
import { focusSx, memberName, quickSx, tokens } from '../TeamOptimize/ui'
import { ellipsisSx, fieldSx } from './field'
import { LoadoutPicker } from './LoadoutPicker'
import { MemberGear } from './MemberGear'
import type { MemberBuffs } from './memberBuffs'
import { ReceivedBuffs } from './ReceivedBuffs'

/**
 * A member on its team's page, top to bottom: who it is, its loadout and build, its place, its
 * gear, what the team gives it, and what it gives the team with the switches of that
 */
export function MemberColumn({
  teamId,
  member,
  teamData,
  buffs,
  first,
  actions,
  onEdit,
  grip,
  head,
}: {
  teamId: string
  member: TeamOptMember
  teamData: TeamData | undefined
  /** What its team gives it (undefined: being worked out; none: it is alone) */
  buffs: MemberBuffs | null | undefined
  /** On the field where no rotation says who is */
  first: boolean
  actions: MemberActions
  /** Opens its setup */
  onEdit: () => void
  /** What moves it in the team (none: it is alone) */
  grip?: ButtonBaseProps
  /** For its header, which a mouse can take it by too */
  head?: Pick<BoxProps, 'onPointerDown'>
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const { characterKey, teamCharId } = member
  const element = getCharEle(characterKey)
  return (
    <Box
      data-member={characterKey}
      sx={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}
    >
      <Box
        {...head}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          ...(grip && {
            [finePointer]: { cursor: 'grab', userSelect: 'none' },
          }),
        }}
      >
        {grip && <MemberGrip characterKey={characterKey} {...grip} />}
        <Button
          color="inherit"
          title={t('teamPage.changeCharacter', 'Change character…')}
          onClick={actions.onChangeCharacter}
          startIcon={<CharIconSide characterKey={characterKey} />}
          endIcon={<SwapHorizRoundedIcon />}
          sx={[fieldSx, { flex: 1 }]}
        >
          <Box component="span" sx={ellipsisSx}>
            <CharacterName characterKey={characterKey} gender={gender} />
          </Box>
        </Button>
        <Tooltip arrow title={t('teamSettings.removeBtn')}>
          <IconButton
            aria-label={t('teamSettings.removeBtn')}
            onClick={actions.onRemove}
            sx={(theme) => ({
              width: 36,
              height: 36,
              flexShrink: 0,
              borderRadius: tokens.radius.control,
              color: 'text.secondary',
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
              ...quickSx,
              ...focusSx,
              '&:hover': {
                color: 'error.main',
                bgcolor: alpha(theme.palette.error.main, 0.1),
                boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.error.main, 0.5)}`,
              },
            })}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
      <MemberContexts
        teamId={teamId}
        teamCharId={teamCharId}
        teamData={teamData}
      >
        <LoadoutPicker
          teamId={teamId}
          teamCharId={teamCharId}
          characterKey={characterKey}
        />
        <BuildPill
          teamId={teamId}
          teamCharId={teamCharId}
          fullWidth
          sx={{ maxWidth: '100%' }}
          footer={(close) => (
            <Button
              size="small"
              color="inherit"
              startIcon={<ViewModuleRoundedIcon />}
              onClick={() => {
                close()
                openBuildStudio(teamId, teamCharId)
              }}
            >
              {t('buildSwitch.manage', 'All builds…')}
            </Button>
          )}
        />
        <Place first={first} onToField={actions.onToField} />
        <CharacterCardRoot
          sx={(theme) => {
            const color = theme.palette[element].main
            return {
              '&&': { height: 'auto', flexShrink: 0 },
              '&&::after': {
                boxShadow: `inset 0 0 0 1px ${alpha(color, 0.3)}`,
              },
              '&&:hover::after': {
                boxShadow: `inset 0 0 0 1px ${alpha(color, 0.75)}`,
              },
              '& .c-info': { pointerEvents: 'none' },
              '& .c-badges button': { pointerEvents: 'auto', mt: 0 },
            }
          }}
        >
          <Box
            component={RouterLink}
            to={`/teams/${teamId}/${characterKey}`}
            aria-label={memberName(t as never, characterKey, gender)}
            sx={{
              position: 'absolute',
              inset: 0,
              zIndex: 1,
              borderRadius: '12px',
              ...focusSx,
              '&:focus-visible': { outlineOffset: -2 },
            }}
          />
          <CharacterBanner characterKey={characterKey}>
            <MemberBadges
              member={member}
              data={teamData?.[characterKey]?.target}
              label={t('member.edit', 'Edit levels and gear…')}
              onClick={onEdit}
            />
          </CharacterBanner>
        </CharacterCardRoot>
        <MemberGear member={member} />
        {buffs !== null && <ReceivedBuffs buffs={buffs} />}
        {teamData?.[characterKey] && (
          <Suspense
            fallback={<Skeleton variant="rounded" width="100%" height={240} />}
          >
            <GivenBuffs member={member} />
          </Suspense>
        )}
      </MemberContexts>
    </Box>
  )
}

/** Whether it has the first place, or taking it */
function Place({
  first,
  onToField,
}: {
  first: boolean
  onToField: (() => void) | undefined
}) {
  const { t } = useTranslation('page_team')
  const tip = first
    ? t(
        'teamPage.onFieldTip',
        'First in the team. The switches here show the buffs as this character has them. For attacks entered by hand on Team optimize, it is the one on the field.'
      )
    : t('teamPage.toFieldTip', 'Changes places with the first member')
  return (
    <Tooltip arrow describeChild title={tip}>
      {first ? (
        <Box
          tabIndex={0}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.75,
            height: 32,
            borderRadius: tokens.radius.control,
            fontSize: 13,
            fontWeight: 600,
            color: 'text.primary',
            bgcolor: alpha(giTokens.gold, 0.1),
            boxShadow: `inset 0 0 0 1px ${alpha(giTokens.gold, 0.4)}`,
            '& svg': { fontSize: 17, color: giTokens.gold },
            ...focusSx,
          }}
        >
          <StarRoundedIcon />
          {t('teamSettings.onFieldBtn')}
        </Box>
      ) : (
        <Button
          color="inherit"
          onClick={onToField}
          startIcon={<StarOutlineRoundedIcon />}
          sx={{
            height: 32,
            borderRadius: tokens.radius.control,
            fontSize: 13,
            fontWeight: 600,
            color: 'text.secondary',
            bgcolor: alpha(giTokens.parchment, 0.03),
            '&:hover': {
              color: 'text.primary',
              bgcolor: alpha(giTokens.parchment, 0.08),
            },
            '& .MuiButton-startIcon': { mr: 0.75 },
            '& .MuiButton-startIcon .MuiSvgIcon-root': { fontSize: 17 },
          }}
        >
          {t('teamSettings.toFieldBtn')}
        </Button>
      )}
    </Tooltip>
  )
}

/** In a narrow column a badge with no room beside its title goes under it */
const longBadgeSx = {
  '& .sheet-header': {
    flexWrap: 'wrap',
    '& > .MuiTypography-subtitle2': { flexBasis: 96, minWidth: 'min-content' },
    '& > .MuiTypography-caption': { whiteSpace: 'nowrap', ml: 'auto' },
  },
} as const

/** Whether a character is in the Polestar Field is on every card: some sheets keep it to themselves */
const withFieldShown = (
  characterKey: CharacterKey,
  section: DocumentSection
): DocumentSection => {
  const [inside] = insideStates([characterKey])
  return inside && definedPaths(section).includes(inside.path.join('.'))
    ? { ...section, teamBuff: true }
    : section
}

/** What a member's sets, weapon and kit give the team, with their switches */
const GivenBuffs = memo(function GivenBuffs({
  member: { characterKey },
}: {
  member: TeamOptMember
}) {
  const { data, teamData } = useContext(DataContext)
  const { weaponSheet, characterSheet } = teamData[characterKey]!
  const sections = useMemo(
    () => [
      ...allArtifactSetKeys
        .flatMap(setSections)
        .flatMap(({ section, inUse }) => (inUse?.test(data) ? section : [])),
      ...(weaponSheet.document ?? []),
      // (Nod-Krai characters raise the Moonsign itself)
      ...(getCharStat(characterKey).region === 'nodKrai'
        ? []
        : [
            MoonsignConditionalSection(
              characterKey,
              characterSheet as CharacterSheet
            ),
          ]),
      ...Object.values((characterSheet as CharacterSheet).talent)
        .flatMap(({ sections }) => sections)
        .map((section) => withFieldShown(characterKey, section)),
    ],
    [data, characterKey, weaponSheet, characterSheet]
  )
  return (
    <Box sx={[denseFieldsSx, longBadgeSx]}>
      <DocumentDisplay sections={sections} teamBuffOnly compact />
    </Box>
  )
})
