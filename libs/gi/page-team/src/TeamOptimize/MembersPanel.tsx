import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { section } from '@genshin-optimizer/common/react-util'
import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  memberGearConflicts,
  teamGearConflicts,
} from '@genshin-optimizer/engine/team'
import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  CharacterName,
  partyMoveSx,
  useMemberDrag,
} from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import Filter4Icon from '@mui/icons-material/Filter4'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import type { BoxProps, ButtonBaseProps } from '@mui/material'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Fragment, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberRatingLine } from '../Benchmark/MemberRatingLine'
import {
  activeOption,
  BuildPill,
  GearIcons,
  isTcKind,
  memberBuildOptions,
} from '../BuildSwitcher'
import { openBuildStudio } from '../CharacterDisplay/BuildStudio'
import {
  buildBeforeTc,
  previousBuildDatum,
} from '../CharacterDisplay/Tabs/TabTheorycraft/buildBeforeTc'
import { MemberBadges } from '../Members/MemberBadges'
import { MemberGrip } from '../Members/MemberGrip'
import { MemberMenu } from '../Members/MemberMenu'
import type { MemberActions, useRoster } from '../Members/useRoster'
import { EquipTeamBuildsButton } from './EquipBuilds'
import { MemberAvatar } from './MemberAvatar'
import { finePointer } from './motion'
import {
  focusSx,
  hairline,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from './ui'

/** An imported team's members: on the builds they came with, or on the player's own */
export interface OwnGearState {
  switchable: CharacterKey[]
  missing: CharacterKey[]
  onOwn: CharacterKey[]
}

/**
 * The team's members below the rotation: who they are (another character, one more, one less), their
 * levels, and per member Optimize (Team optimize picks its pieces) or Use a build (the one picked
 * here, kept as it is: its weapon and sets, a piece two members' builds share). Locked while a run
 * is going.
 */
export const MembersPanel = section(function MembersPanel({
  teamId,
  members,
  teamData,
  roster,
  onEdit,
  keep,
  onKeepChange,
  running,
  ownGear,
  onBuilds,
  actions,
  onMove,
}: {
  teamId: string
  members: readonly TeamOptMember[]
  teamData: TeamData | undefined
  roster: ReturnType<typeof useRoster>
  /** Opens a member's setup */
  onEdit: (member: TeamOptMember) => void
  /** The members Team optimize keeps as they are (`TeamOpt.keep`) */
  keep: readonly CharacterKey[]
  onKeepChange: (characterKey: CharacterKey, kept: boolean) => void
  running: boolean
  ownGear?: OwnGearState
  /** An imported team: its builds (false) or the player's own (true) */
  onBuilds: (own: boolean) => void
  /** Header actions (Enter character stats) */
  actions?: ReactNode
  /** Puts the members in another order (`useMemberDrag`) */
  onMove?: (members: string[]) => boolean
}) {
  const { t } = useTranslation(['page_team', 'teams_gen'])
  const database = useDatabase()
  const titleId = useId()
  const theme = useTheme()
  // (a phone: one line, so the rotation stays in view; opened with a tap)
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const [open, setOpen] = useState(() => !phone)
  const builds = useDataManagerValues(database.builds)
  const buildTcs = useDataManagerValues(database.buildTcs)
  const conflicts = useMemo(
    () => teamGearConflicts(database, teamId),
    // (members: a new list whenever a member's build or gear changes)
    [database, teamId, members]
  )
  const options = useMemo(
    () =>
      Object.fromEntries(
        members.map((m) => [
          m.teamCharId,
          builds && buildTcs
            ? memberBuildOptions(database, teamId, m.teamCharId)
            : undefined,
        ])
      ),
    [database, teamId, members, builds, buildTcs]
  )
  const optimizing = members.filter(
    (m) => !m.isTc && !keep.includes(m.characterKey)
  ).length
  // (Equip builds: the members on "Use a build", the ones whose build shows here)
  const usingBuilds = useMemo(
    () =>
      members
        .filter((m) => m.isTc || keep.includes(m.characterKey))
        .map((m) => m.characterKey),
    [members, keep]
  )
  const lockedTip = running
    ? t('gearStrip.locked', 'Builds are locked while Team optimize runs')
    : undefined
  const { partyProps, gripProps, headProps, movable } = useMemberDrag({
    ids: members.map((m) => m.teamCharId),
    onMove,
  })
  const ownBuilds =
    ownGear && (ownGear.switchable.length || ownGear.onOwn.length)
      ? ownGear.switchable.length || !ownGear.onOwn.length
        ? 'imported'
        : 'own'
      : undefined

  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{
        bgcolor: tokens.panel,
        border: hairline,
        borderRadius: tokens.radius.panel,
        p: tokens.pad,
        minWidth: 0,
        display: 'grid',
        gap: open ? 1.5 : 0,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.25,
          rowGap: 1,
          minHeight: 36,
          // (on phones the title keeps its line to itself and the fold, the actions follow)
          '& > :not(.members-title)': { order: { xs: 1, sm: 0 } },
        }}
      >
        <Box
          className="members-title"
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
        >
          <Typography
            id={titleId}
            component="h2"
            sx={{ ...type.section, whiteSpace: 'nowrap' }}
          >
            {t('teamPage.members', 'Members')}
          </Typography>
          <InfoTooltipInline
            title={t(
              'gearStrip.choiceInfo',
              'For each member: Optimize lets Team optimize pick its artifacts (and weapon, when allowed). Use a build keeps the build you pick as it is: Equipped or a saved build. The build picked is the team’s: its characters’ pages show it too.'
            )}
          />
        </Box>
        <Typography className="members-title" sx={{ ...type.label, ...numSx }}>
          {t('gearStrip.choiceSummary', {
            defaultValue: '{{optimizing}} to optimize · {{kept}} on a build',
            optimizing,
            kept: members.length - optimizing,
          })}
        </Typography>
        <Box sx={{ flex: '1 1 auto', display: { xs: 'none', sm: 'block' } }} />
        {ownBuilds && (
          <Segmented
            size="small"
            aria-label={t('teamOpt.run.buildsLabel', 'Builds')}
            value={ownBuilds}
            onChange={(value) => onBuilds(value === 'own')}
            options={[
              {
                value: 'imported',
                label: t('teamOpt.run.buildsImported', 'Imported builds'),
                disabled: running,
              },
              {
                value: 'own',
                label: t('teamOpt.run.buildsOwn', 'My builds'),
                disabled: running,
              },
            ]}
          />
        )}
        <EquipTeamBuildsButton
          variant="outlined"
          teamId={teamId}
          only={usingBuilds}
          locked={lockedTip}
        />
        {actions}
        <Tooltip arrow describeChild title={lockedTip ?? ''}>
          <span>
            <Button
              variant="outlined"
              size="small"
              color="inherit"
              startIcon={<Filter4Icon />}
              onClick={roster.pickAll}
              disabled={running}
            >
              {t('teams_gen:quickSetup')}
            </Button>
          </span>
        </Tooltip>
        <IconButton
          className="members-title"
          size="small"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={
            open
              ? t('gearStrip.collapse', 'Show less')
              : t('gearStrip.expand', 'Show each member')
          }
          sx={{ ...focusSx, ml: 'auto', color: 'text.secondary' }}
        >
          <ExpandMoreRoundedIcon
            sx={{
              transform: open ? 'rotate(180deg)' : 'none',
              transition: 'transform 140ms ease',
            }}
          />
        </IconButton>
      </Box>
      {open ? (
        <Box
          {...partyProps}
          sx={{
            ...partyMoveSx,
            display: 'grid',
            gap: 1,
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(4, minmax(0, 1fr))',
            },
          }}
        >
          {members.map((member) => (
            <MemberSetup
              key={member.teamCharId}
              teamId={teamId}
              member={member}
              data={teamData?.[member.characterKey]?.target}
              actions={roster.actionsOf(member.teamCharId)}
              onEdit={() => onEdit(member)}
              option={(() => {
                const o = options[member.teamCharId]
                return o ? activeOption(o) : undefined
              })()}
              conflicts={memberGearConflicts(conflicts, member.characterKey)}
              kept={member.isTc || keep.includes(member.characterKey)}
              onKeepChange={(kept) => onKeepChange(member.characterKey, kept)}
              locked={lockedTip}
              onStudio={() => openBuildStudio(teamId, member.teamCharId)}
              grip={
                members.length > 1 ? gripProps(member.teamCharId) : undefined
              }
              head={movable ? headProps(member.teamCharId) : undefined}
            />
          ))}
          {roster.freePlace >= 0 && (
            <ButtonBase
              onClick={() => roster.pick(roster.freePlace)}
              disabled={running}
              sx={{
                minHeight: 92,
                gap: 0.75,
                fontSize: 13.5,
                fontWeight: 600,
                color: 'text.secondary',
                borderRadius: tokens.radius.inset,
                border: `1px dashed ${alpha(giTokens.parchment, 0.2)}`,
                ...quickSx,
                ...focusSx,
                '&:hover': {
                  color: 'text.primary',
                  borderColor: alpha(giTokens.parchment, 0.4),
                  bgcolor: alpha(giTokens.parchment, 0.03),
                },
                '&.Mui-disabled': { opacity: 0.45 },
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 20 }} />
              {t('teamSettings.addCharBtn')}
            </ButtonBase>
          )}
        </Box>
      ) : (
        <ButtonBase
          onClick={() => setOpen(true)}
          sx={{
            ...focusSx,
            ...quickSx,
            display: { xs: 'grid', sm: 'flex' },
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            flexWrap: 'wrap',
            justifyContent: 'flex-start',
            gap: 1.5,
            mt: 1,
            py: 0.5,
            px: 0.5,
            borderRadius: tokens.radius.control,
            '&:hover': { bgcolor: alpha(giTokens.parchment, 0.04) },
          }}
        >
          {members.map((member) => {
            const o = options[member.teamCharId]
            const option = o && activeOption(o)
            const kept = member.isTc || keep.includes(member.characterKey)
            return (
              <Box
                key={member.teamCharId}
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  minWidth: 0,
                  maxWidth: 220,
                }}
              >
                <MemberAvatar characterKey={member.characterKey} size={22} />
                <Box
                  component="span"
                  sx={{
                    ...type.label,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {!kept
                    ? t('gearStrip.optimize', 'Optimize')
                    : option?.kind === 'equipped'
                      ? t('buildSwitch.equippedName', 'Equipped')
                      : option?.name}
                </Box>
              </Box>
            )
          })}
        </ButtonBase>
      )}
    </Box>
  )
})

function MemberSetup({
  teamId,
  member,
  data,
  actions,
  onEdit,
  option,
  conflicts,
  kept,
  onKeepChange,
  locked,
  onStudio,
  grip,
  head,
}: {
  teamId: string
  member: TeamOptMember
  data: UIData | undefined
  actions: MemberActions
  onEdit: () => void
  option: ReturnType<typeof activeOption> | undefined
  conflicts: ReturnType<typeof memberGearConflicts>
  kept: boolean
  onKeepChange: (kept: boolean) => void
  locked?: string
  onStudio: () => void
  /** What moves it in the team (none: it is alone) */
  grip?: ButtonBaseProps
  /** For its header, which a mouse can take it by too */
  head?: Pick<BoxProps, 'onPointerDown'>
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { characterKey, teamCharId, loadoutDatum } = member
  const characterName = t(
    `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
  )
  const onTc = !!option && isTcKind(option.kind)
  const choose = (choice: 'optimize' | 'build') => {
    if (choice === 'build') return onKeepChange(true)
    // (a theorycraft build has no pieces to optimize: back on the saved or equipped build it came from)
    if (onTc)
      database.teams.setLoadoutDatum(
        teamId,
        teamCharId,
        previousBuildDatum(buildBeforeTc(database, loadoutDatum))
      )
    onKeepChange(false)
  }
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        alignContent: 'start',
        p: 1.25,
        minWidth: 0,
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: hairline,
      }}
    >
      <Box
        {...head}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minWidth: 0,
          ...(head && {
            [finePointer]: { cursor: 'grab', userSelect: 'none' },
          }),
        }}
      >
        {grip && <MemberGrip characterKey={characterKey} {...grip} />}
        <MemberAvatar characterKey={characterKey} size={40} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            noWrap
            sx={{ fontSize: 14, fontWeight: 650, lineHeight: 1.25 }}
          >
            <CharacterName characterKey={characterKey} gender={gender} />
          </Typography>
          <MemberBadges
            member={member}
            data={data}
            label={t('member.edit', 'Edit levels and gear…')}
            onClick={onEdit}
            disabled={!!locked}
            sx={{ mt: 0.25 }}
          />
        </Box>
        <MemberMenu
          teamId={teamId}
          member={member}
          actions={actions}
          onEdit={onEdit}
          locked={locked}
          size={30}
        />
      </Box>
      <Segmented
        size="small"
        fullWidth
        aria-label={t('gearStrip.choiceLabel', {
          defaultValue: 'Gear for {{character}}',
          character: characterName,
        })}
        value={kept ? 'build' : 'optimize'}
        onChange={choose}
        options={[
          {
            value: 'optimize',
            label: t('gearStrip.optimize', 'Optimize'),
            tip: t(
              'gearStrip.optimizeTip',
              'Team optimize picks its artifacts (and weapon, when allowed)'
            ),
            disabled: !!locked,
          },
          {
            value: 'build',
            label: t('gearStrip.useBuild', 'Use a build'),
            tip: t(
              'gearStrip.useBuildTip',
              'Keeps the build you pick as it is: Equipped or a saved build'
            ),
            disabled: !!locked,
          },
        ]}
      />
      {kept && (
        <>
          <BuildPill
            teamId={teamId}
            teamCharId={teamCharId}
            dense
            fullWidth
            locked={locked}
            footer={(close) => (
              <Button
                size="small"
                color="inherit"
                startIcon={<ViewModuleRoundedIcon />}
                onClick={() => {
                  close()
                  onStudio()
                }}
              >
                {t('buildSwitch.manage', 'All builds…')}
              </Button>
            )}
          />
          {(option?.weaponKey ||
            !!option?.sets.length ||
            option?.kind === 'directStats' ||
            (option && !onTc && option.pieces < 5)) && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                flexWrap: 'wrap',
                minHeight: 20,
                ...type.label,
                fontSize: 12,
              }}
            >
              {option && <GearIcons option={option} />}
              {option?.kind === 'directStats' && (
                <span>{t('buildSwitch.kind.directStats', 'Direct stats')}</span>
              )}
              {option &&
                !onTc &&
                option.pieces < 5 &&
                t('buildSwitch.pieces', {
                  defaultValue: '{{count}}/5 artifacts',
                  count: option.pieces,
                })}
              <MemberRatingLine
                teamId={teamId}
                member={member}
                sx={{ ml: 'auto', fontSize: 12 }}
              />
            </Box>
          )}
          {!!conflicts.length && (
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
              <ConflictChip conflicts={conflicts} characterKey={characterKey} />
            </Box>
          )}
        </>
      )}
    </Box>
  )
}

function ConflictChip({
  conflicts,
  characterKey,
}: {
  conflicts: ReturnType<typeof memberGearConflicts>
  characterKey: CharacterKey
}) {
  const { t } = useTranslation(['page_team', 'artifact'])
  const { gender } = useDBMeta()
  const others = [
    ...new Set(
      conflicts.flatMap((c) => c.members.filter((k) => k !== characterKey))
    ),
  ]
  const loses = conflicts.filter((c) => c.members[0] !== characterKey).length
  return (
    <Tooltip
      arrow
      title={
        <Box sx={{ display: 'grid', gap: 0.5 }}>
          {conflicts.map((c) => (
            <Box key={c.id}>
              {c.kind === 'weapon'
                ? t('gearStrip.conflictWeapon', 'Weapon')
                : t(`artifact:slotName.${c.slotKey}`, c.slotKey ?? '')}
              {': '}
              {c.members.map((k, i) => (
                <Fragment key={k}>
                  {i > 0 && ', '}
                  <CharacterName characterKey={k} gender={gender} />
                </Fragment>
              ))}
            </Box>
          ))}
          <Box sx={{ color: 'text.secondary' }}>
            {t(
              'gearStrip.conflictTip',
              'One character can wear a piece: Team optimize keeps it on the first of them, the others start without it.'
            )}
          </Box>
        </Box>
      }
    >
      <Box
        component="span"
        tabIndex={0}
        sx={(theme) => ({
          ...focusSx,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.375,
          px: 0.875,
          minHeight: 24,
          borderRadius: tokens.radius.pill,
          fontSize: 11.5,
          fontWeight: 600,
          color: 'warning.light',
          bgcolor: alpha(theme.palette.warning.main, 0.12),
        })}
      >
        <WarningAmberRoundedIcon sx={{ fontSize: 14 }} />
        {loses
          ? t('gearStrip.conflictLoses', {
              defaultValue_one: 'Gives up {{count}} piece to',
              defaultValue_other: 'Gives up {{count}} pieces to',
              count: loses,
            })
          : t('gearStrip.conflictKeeps', {
              defaultValue_one: 'Shares {{count}} piece with',
              defaultValue_other: 'Shares {{count}} pieces with',
              count: conflicts.length,
            })}{' '}
        {others.map((k, i) => (
          <Fragment key={k}>
            {i > 0 && ', '}
            <CharacterName characterKey={k} gender={gender} />
          </Fragment>
        ))}
      </Box>
    </Tooltip>
  )
}
