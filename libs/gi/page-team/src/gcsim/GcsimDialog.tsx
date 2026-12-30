import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { GCSIM_ROSTER, rotationToGcsim } from '@genshin-optimizer/engine/sim'
import {
  tabEnemy,
  tabEnemyFreezeImmune,
  tabStartsWithoutEnergy,
} from '@genshin-optimizer/engine/team'
import { weaponAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useSimText } from '@genshin-optimizer/gi/i18n'
import { weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { WeaponName } from '@genshin-optimizer/gi/ui'
import { useCounted } from '@genshin-optimizer/gi/usage'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import {
  alpha,
  Box,
  Button,
  IconButton,
  Link,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material'
import { memo, type ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BuildOption } from '../BuildSwitcher'
import {
  activeOption,
  buildKindLabel,
  memberBuildOptions,
} from '../BuildSwitcher'
import { BuildSets } from '../SetLine'
import { kqmTcBuilds } from '../TeamOptimize/kqmShownBuilds'
import { MemberAvatar } from '../TeamOptimize/MemberAvatar'
import { DialogHead } from '../TeamOptimize/OptionTile'
import { laneColor } from '../TeamOptimize/RotationTimeline'
import { kqmRunRotation, teamRunRotation } from '../TeamOptimize/rotationReplay'
import {
  focusSx,
  hairline,
  memberName,
  numSx,
  Segmented,
  tokens,
  type,
} from '../TeamOptimize/ui'
import { GcsimMark } from '../TeamOptimize/WriterToolbar'
import {
  firstExportOption,
  gcsimBuildFromTc,
  gcsimBuildOf,
  gcsimSettingsText,
  gcsimTeamText,
} from './gcsimConfig'

/** What the export takes in besides the builds (the last choice, for the next one) */
let lastWithSettings = true
let lastWithRotation = true

/**
 * The team's members (or `teamCharIds` alone) as a gcsim config, from Team optimize or from KQM
 * (`fromKqm`: KQM's to start with). Team optimize: each on the build it uses, or another of its
 * builds picked here. KQM: each on its KQM build. With that tab's enemy and settings, which gcsim
 * needs to run, and its rotation as gcsim's actions (Team optimize without one: KQM's).
 */
export function GcsimDialog({
  open,
  onClose,
  teamId,
  teamCharIds,
  fromKqm,
}: {
  open: boolean
  onClose: () => void
  teamId: string
  teamCharIds?: string[]
  fromKqm?: boolean
}) {
  const { t } = useTranslation('page_team')
  if (!open) return null
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't close it: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && onClose()}
      containerProps={{ maxWidth: 'md' }}
      aria-label={t('gcsim.title', 'Export to gcsim')}
    >
      <GcsimContent
        onClose={onClose}
        teamId={teamId}
        teamCharIds={teamCharIds}
        fromKqm={fromKqm}
      />
    </ModalWrapper>
  )
}

function GcsimContent({
  onClose,
  teamId,
  teamCharIds,
  fromKqm = false,
}: {
  onClose: () => void
  teamId: string
  teamCharIds?: string[]
  fromKqm?: boolean
}) {
  const { t, i18n } = useTranslation(['page_team', 'page_character'])
  useCounted('export-gcsim')
  const simText = useSimText()
  const database = useDatabase()
  const { gender } = useDBMeta()
  const team = useTeam(teamId)
  const builds = useDataManagerValues(database.builds)
  const buildTcs = useDataManagerValues(database.buildTcs)
  const only = teamCharIds?.join(',')
  // (one member's build is for a config of one's own: no settings or rotation to start with)
  const single = !!only
  const members = useMemo(
    () =>
      (team?.loadoutData ?? []).flatMap((datum) => {
        if (!datum || (only && !only.split(',').includes(datum.teamCharId)))
          return []
        const options = memberBuildOptions(database, teamId, datum.teamCharId)
        return options ? [{ datum, options }] : []
      }),
    [database, teamId, team, only, builds, buildTcs]
  )
  const kqmBuilds = useMemo(
    () => (single ? {} : kqmTcBuilds(database, teamId, '')),
    [single, database, teamId]
  )
  const [source, setSource] = useState<'team' | 'kqm'>(fromKqm ? 'kqm' : 'team')
  const kqm = source === 'kqm'
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const [withSettings, setWithSettings] = useState(!single && lastWithSettings)
  const [withRotation, setWithRotation] = useState(lastWithRotation)

  const chosen = members.map(({ datum, options }) => {
    const all = [options.equipped, ...options.saved, ...options.tc]
    return {
      datum,
      characterKey: options.characterKey,
      options: all,
      option:
        all.find((o) => o.key === picked[datum.teamCharId]) ??
        firstExportOption(all),
      kqmBuild: kqm ? kqmBuilds[options.characterKey] : undefined,
      onDirectStats: activeOption(options).kind === 'directStats',
    }
  })
  const rotations = useMemo(() => {
    if (single) return {}
    const ofKqm = kqmRunRotation(database, gender, i18n, teamId)
    return {
      team: teamRunRotation(database, gender, i18n, teamId),
      kqm: ofKqm.text.trim() ? ofKqm : undefined,
    }
  }, [single, database, gender, i18n, teamId])
  const written = kqm ? rotations.kqm : (rotations.team ?? rotations.kqm)
  const hasKqm = !!rotations.kqm || !!Object.keys(kqmBuilds).length
  const exported = chosen.flatMap(
    ({ datum, characterKey, option, kqmBuild }) => {
      const character = database.chars.get(characterKey)
      const build =
        kqmBuild && character
          ? gcsimBuildFromTc(character, kqmBuild)
          : gcsimBuildOf(database, { ...datum, ...option.datum })
      return build ? [build] : []
    }
  )
  const petra = exported
    .filter((b) => (b.sets.ArchaicPetra ?? 0) >= 4)
    .map((b) => b.characterKey)
  const actions = written?.text.trim()
    ? rotationToGcsim({
        text: written.text,
        opener: written.opener,
        members: written.names,
        petra,
        constellations: Object.fromEntries(
          exported.map((b) => [b.characterKey, b.character.constellation])
        ),
        gender,
      })
    : undefined
  // (the enemy and how the fight starts: that tab's)
  const enemy = tabEnemy(database, teamId, kqm)
  const enemyStats = enemy?.enemyOverride
  const freezeImmune = tabEnemyFreezeImmune(database, teamId, kqm)
  const noEnergy = tabStartsWithoutEnergy(database, teamId, kqm)
  const swapFrames = written?.timing?.swapFrames ?? 12
  const startHp = enemy?.fightSettings?.startHp

  const settingsText = gcsimSettingsText({
    enemy: enemyStats,
    freezeImmune,
    swapFrames,
  })
  const buildsText = gcsimTeamText(
    exported,
    withSettings ? { startHp, noEnergy, gender } : { gender }
  )
  const text = [
    withSettings && settingsText,
    buildsText,
    withRotation && actions?.script,
  ]
    .filter(Boolean)
    .join('\n\n')
  const label = (option: BuildOption) =>
    option.kind === 'equipped'
      ? buildKindLabel(t, 'equipped')
      : option.name || buildKindLabel(t, option.kind)
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(console.error)

  const res = allElementWithPhyKeys.map(
    (ele) => enemyStats?.[`${ele}_enemyRes_`] ?? 10
  )
  const allSame = res.every((r) => r === res[0])
  const settingsSummary = [
    t('gcsim.enemyLevel', {
      defaultValue: 'Lv. {{level}}',
      level: enemyStats?.enemyLevel ?? 100,
    }),
    allSame
      ? t('gcsim.res', { defaultValue: '{{res}}% RES', res: res[0] })
      : t('gcsim.resMixed', 'mixed RES'),
    t('gcsim.swap', { defaultValue: 'swap {{frames}} f', frames: swapFrames }),
    noEnergy && t('gcsim.startsEmpty', 'starts empty'),
  ]
    .filter(Boolean)
    .join(' · ')
  const choice = !single && (hasKqm || fromKqm)
  // (members a sim doesn't have yet: it stops at their first line)
  const nameOf = (key: CharacterKey) => memberName(t, key, gender)
  const kqmsimOnly = chosen
    .filter((c) => GCSIM_ROSTER[c.characterKey] === 'kqmsim')
    .map((c) => nameOf(c.characterKey))
  const inNeither = chosen
    .filter((c) => !GCSIM_ROSTER[c.characterKey])
    .map((c) => nameOf(c.characterKey))
  const nameColors = useNameColors(
    chosen.map((c) => c.characterKey),
    gender
  )

  return (
    <CardThemed sx={{ display: 'flex', flexDirection: 'column' }}>
      <DialogHead
        title={
          <>
            <GcsimMark size={22} />
            {t('gcsim.title', 'Export to gcsim')}
          </>
        }
        info={[
          t(
            'gcsim.info',
            'A gcsim config of this team, ready to paste into gcsim and run. Each member is on the build it uses here (pick another to export that one); the enemy is the tab’s, the swap time is your ping’s, and energy drops are KQM’s standard.'
          ),
          choice &&
            t(
              'gcsim.infoKqm',
              'With KQM chosen, it has the KQM builds, rotation and enemy instead.'
            ),
        ]
          .filter(Boolean)
          .join(' ')}
        onClose={onClose}
      />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '272px minmax(0, 1fr)' },
          gridTemplateRows: { md: 'minmax(0, 1fr)' },
          height: { md: 'min(660px, calc(100dvh - 140px))' },
          maxHeight: { xs: 'calc(100dvh - 90px)', md: 'none' },
          overflowY: { xs: 'auto', md: 'hidden' },
        }}
      >
        <Box
          sx={{
            borderRight: { md: hairline },
            borderBottom: { xs: hairline, md: 'none' },
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 2.25,
            overflowY: { md: 'auto' },
            minWidth: 0,
          }}
        >
          {choice && (
            <Segmented
              size="small"
              fullWidth
              aria-label={t('gcsim.source', 'What to export')}
              value={source}
              onChange={setSource}
              options={[
                { value: 'team', label: t('teamOpt.tab', 'Team optimize') },
                { value: 'kqm', label: buildKindLabel(t, 'kqm') },
              ]}
            />
          )}
          {(!!kqmsimOnly.length || !!inNeither.length) && (
            <Box
              sx={{
                display: 'grid',
                gap: 0.75,
                p: 1.25,
                borderRadius: tokens.radius.inset,
                bgcolor: alpha('#f2b15a', 0.08),
                border: `1px solid ${alpha('#f2b15a', 0.25)}`,
              }}
            >
              {!!inNeither.length && (
                <Typography sx={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  {t('gcsim.inNeither', {
                    defaultValue:
                      '{{names}}: not in gcsim yet, so the config won’t run until gcsim adds them.',
                    names: inNeither.join(', '),
                  })}
                </Typography>
              )}
              {!!kqmsimOnly.length && (
                <Typography sx={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  {t('gcsim.kqmsimOnly', {
                    defaultValue:
                      '{{names}}: only in kqmsim (KQM’s gcsim) so far, so run it there.',
                    names: kqmsimOnly.join(', '),
                  })}
                </Typography>
              )}
            </Box>
          )}
          <Box sx={{ display: 'grid', gap: 1.25 }}>
            <Typography sx={type.label}>
              {single ? t('gcsim.build', 'Build') : t('gcsim.builds', 'Builds')}
            </Typography>
            {kqm && !chosen.some((c) => c.kqmBuild) && (
              <Typography
                sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.45 }}
              >
                {t(
                  'gcsim.noKqmBuilds',
                  'No KQM builds yet, so each member is on the build it uses. Run KQM Theorycrafting first to export its builds.'
                )}
              </Typography>
            )}
            {chosen.map((c) => (
              <MemberRow
                key={c.datum.teamCharId}
                characterKey={c.characterKey}
                name={nameOf(c.characterKey)}
              >
                {c.kqmBuild ? (
                  <KqmGear build={c.kqmBuild} />
                ) : (
                  <BuildPicker
                    name={nameOf(c.characterKey)}
                    value={c.option.key}
                    note={
                      c.onDirectStats
                        ? t(
                            'gcsim.onDirectStats',
                            'Uses Direct stats here: no gear to export'
                          )
                        : undefined
                    }
                    options={c.options.map((o) => ({
                      key: o.key,
                      label: label(o),
                      disabled: o.kind === 'directStats',
                    }))}
                    onChange={(key) =>
                      setPicked((p) => ({ ...p, [c.datum.teamCharId]: key }))
                    }
                  />
                )}
              </MemberRow>
            ))}
          </Box>
          <Box sx={{ display: 'grid', gap: 0.5 }}>
            <Typography sx={{ ...type.label, mb: 0.5 }}>
              {t('gcsim.include', 'Include')}
            </Typography>
            <IncludeRow
              label={t('gcsim.settings', 'Enemy and settings')}
              summary={settingsSummary}
              checked={withSettings}
              onChange={(on) => {
                if (!single) lastWithSettings = on
                setWithSettings(on)
              }}
            />
            {!single && (
              <IncludeRow
                label={t('gcsim.rotation', 'Rotation')}
                summary={
                  !actions?.script
                    ? t('gcsim.noRotation', 'No rotation written')
                    : !kqm && !rotations.team
                      ? t(
                          'gcsim.rotationFromKqm',
                          'KQM’s: Team optimize has none written'
                        )
                      : written?.opener?.trim()
                        ? t(
                            'gcsim.rotationOpener',
                            'First rotation, then a loop'
                          )
                        : t('gcsim.rotationLoop', 'In a loop')
                }
                checked={withRotation && !!actions?.script}
                disabled={!actions?.script}
                onChange={(on) => {
                  lastWithRotation = on
                  setWithRotation(on)
                }}
              />
            )}
            {withRotation && !!actions?.notes.length && (
              <Box
                sx={{
                  mt: 0.5,
                  pl: 1.25,
                  borderLeft: `2px solid ${alpha('#f2b15a', 0.5)}`,
                  display: 'grid',
                  gap: 0.5,
                }}
              >
                {actions.notes.map((n) => (
                  <Typography
                    key={n}
                    sx={{
                      fontSize: 12,
                      color: 'text.secondary',
                      lineHeight: 1.45,
                    }}
                  >
                    {simText(n)}
                  </Typography>
                ))}
              </Box>
            )}
            {!withSettings && !single && (
              <Typography
                sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}
              >
                {t(
                  'gcsim.needsTarget',
                  'gcsim needs an enemy (a target line) to run: paste into a config that has one.'
                )}
              </Typography>
            )}
          </Box>
          <Box sx={{ flexGrow: 1 }} />
          <Box sx={{ display: 'grid', gap: 1 }}>
            <Button
              variant="contained"
              onClick={copy}
              disabled={!text}
              startIcon={
                copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />
              }
              sx={giCtaSx}
            >
              {copied
                ? t('gcsim.copied', 'Copied')
                : t('gcsim.copy', 'Copy config')}
            </Button>
            <Link
              href="https://gcsim.app/"
              target="_blank"
              rel="noreferrer"
              sx={{
                ...focusSx,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
                fontSize: 12.5,
                color: 'text.secondary',
                textDecoration: 'none',
                borderRadius: 1,
                py: 0.25,
                '&:hover': { color: '#b9d4fb' },
              }}
            >
              {t('gcsim.open', 'Open gcsim')}
              <OpenInNewRoundedIcon sx={{ fontSize: 14 }} />
            </Link>
          </Box>
        </Box>
        <ConfigView
          text={text}
          nameColors={nameColors}
          onCopy={copy}
          copied={copied}
        />
      </Box>
    </CardThemed>
  )
}

/** A member and the build it exports, under its name */
function MemberRow({
  characterKey,
  name,
  children,
}: {
  characterKey: CharacterKey
  name: string
  children: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 1.25,
        alignItems: 'center',
      }}
    >
      <MemberAvatar characterKey={characterKey} size={30} />
      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.375 }}>
        <Box
          sx={(theme) => ({
            fontSize: 12.5,
            fontWeight: 600,
            color: laneColor(theme, characterKey),
            lineHeight: 1.2,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          })}
        >
          {name}
        </Box>
        {children}
      </Box>
    </Box>
  )
}

/** The weapon and the sets of a member's KQM build */
function KqmGear({ build: { weapon, artifact } }: { build: BuildTc }) {
  return (
    <>
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 0.875, minWidth: 0 }}
      >
        <Box
          component="img"
          src={weaponAsset(weapon.key, true)}
          alt=""
          sx={{ width: 18, height: 18, flexShrink: 0 }}
        />
        <Typography
          sx={{ ...type.label, ...numSx, lineHeight: 1.35, minWidth: 0 }}
        >
          <WeaponName weaponKey={weapon.key} />
          {weaponHasRefinement(weapon.key) && ` R${weapon.refinement}`}
        </Typography>
      </Box>
      <BuildSets
        sets={Object.entries(artifact.sets) as [ArtifactSetKey, number][]}
      />
    </>
  )
}

/** A compact picker of a member's own builds */
function BuildPicker({
  name,
  value,
  options,
  note,
  onChange,
}: {
  name: string
  value: string
  options: { key: string; label: string; disabled: boolean }[]
  note?: string
  onChange: (key: string) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <>
      <TextField
        select
        size="small"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputProps={{
          'aria-label': t('gcsim.buildFor', {
            defaultValue: 'Build to export for {{name}}',
            name,
          }),
        }}
        sx={{
          '& .MuiInputBase-root': { height: 30, fontSize: 13 },
          '& .MuiSelect-select': { py: 0.5 },
        }}
      >
        {options.map((o) => (
          <MenuItem key={o.key} value={o.key} disabled={o.disabled}>
            {o.label}
          </MenuItem>
        ))}
      </TextField>
      {note && (
        <Typography sx={{ fontSize: 11.5, color: 'warning.main' }}>
          {note}
        </Typography>
      )}
    </>
  )
}

/** A part of the config, on or off, with what it holds */
function IncludeRow({
  label,
  summary,
  checked,
  disabled,
  onChange,
}: {
  label: string
  summary: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Box
      component="label"
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto',
        alignItems: 'center',
        columnGap: 1,
        px: 1,
        py: 0.75,
        mx: -1,
        borderRadius: tokens.radius.inset,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        '&:hover': disabled ? {} : { bgcolor: tokens.hover },
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3 }}>
          {label}
        </Typography>
        <Typography
          sx={{
            ...numSx,
            fontSize: 12,
            color: 'text.secondary',
            lineHeight: 1.35,
          }}
        >
          {summary}
        </Typography>
      </Box>
      <Switch
        size="small"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </Box>
  )
}

/** gcsim's name for each member, by the colour of its lane */
function useNameColors(keys: CharacterKey[], gender: 'F' | 'M') {
  const theme = useTheme()
  const joined = keys.join(',')
  return useMemo(() => {
    const colors = new Map<string, string>()
    for (const key of joined.split(',').filter(Boolean) as CharacterKey[]) {
      const name = key.startsWith('Traveler')
        ? `${gender === 'M' ? 'aether' : 'lumine'}${key.slice(8).toLowerCase()}`
        : key.toLowerCase()
      colors.set(name, laneColor(theme, key))
    }
    return colors
  }, [joined, gender, theme])
}

const KEYWORDS = new Set([
  'options',
  'target',
  'energy',
  'active',
  'while',
  'if',
  'else',
  'char',
  'add',
  'weapon',
  'set',
  'stats',
  'every',
])

/**
 * The config, line by line: numbered (the numbers stay put as it scrolls sideways), lines kept
 * whole, members in their colours, keywords and settings set apart. Its own scroll area: the one
 * thing in the dialog that scrolls.
 */
const ConfigView = memo(function ConfigView({
  text,
  nameColors,
  onCopy,
  copied,
}: {
  text: string
  nameColors: Map<string, string>
  onCopy: () => void
  copied: boolean
}) {
  const { t } = useTranslation('page_team')
  const lines = text.split('\n')
  const digits = String(lines.length).length
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        minHeight: 0,
        bgcolor: alpha('#000', 0.18),
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 0.75,
          minHeight: 44,
          borderBottom: hairline,
          flexShrink: 0,
        }}
      >
        <Typography sx={{ ...type.label, flexGrow: 1 }}>
          {t('gcsim.config', 'gcsim config')}
          <Box component="span" sx={{ ...numSx, ml: 1, opacity: 0.7 }}>
            {t('gcsim.lines', {
              defaultValue: '{{count}} lines',
              count: lines.length,
            })}
          </Box>
        </Typography>
        <Tooltip
          arrow
          title={
            copied
              ? t('gcsim.copied', 'Copied')
              : t('gcsim.copy', 'Copy config')
          }
        >
          <IconButton
            size="small"
            onClick={onCopy}
            aria-label={t('gcsim.copy', 'Copy config')}
            sx={{ color: copied ? 'success.main' : 'text.secondary' }}
          >
            {copied ? (
              <CheckRoundedIcon sx={{ fontSize: 18 }} />
            ) : (
              <ContentCopyRoundedIcon sx={{ fontSize: 17 }} />
            )}
          </IconButton>
        </Tooltip>
      </Box>
      <Box
        component="pre"
        tabIndex={0}
        aria-label={t('gcsim.config', 'gcsim config')}
        sx={{
          ...focusSx,
          m: 0,
          flexGrow: 1,
          minHeight: 0,
          overflow: { xs: 'auto hidden', md: 'auto' },
          py: 1.5,
          fontFamily:
            "'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, monospace",
          fontSize: 12.5,
          lineHeight: 1.75,
          color: 'text.primary',
          overscrollBehavior: 'contain',
        }}
      >
        <Box component="code" sx={{ display: 'table', minWidth: '100%' }}>
          {lines.map((line, i) => (
            <Box
              // biome-ignore lint/suspicious/noArrayIndexKey: a line's place is its identity
              key={i}
              component="span"
              sx={{ display: 'table-row' }}
            >
              <Box
                component="span"
                aria-hidden
                sx={{
                  display: 'table-cell',
                  position: 'sticky',
                  left: 0,
                  pl: 2,
                  pr: 2,
                  textAlign: 'right',
                  width: `${digits + 4}ch`,
                  color: 'text.disabled',
                  userSelect: 'none',
                  bgcolor: '#17171a',
                }}
              >
                {i + 1}
              </Box>
              <Box
                component="span"
                sx={{ display: 'table-cell', pr: 3, whiteSpace: 'pre' }}
              >
                <CodeLine text={line} nameColors={nameColors} />
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  )
})

/** One line of the config, coloured: members, keywords, settings' names, quoted names, comments */
function CodeLine({
  text,
  nameColors,
}: {
  text: string
  nameColors: Map<string, string>
}) {
  if (!text) return '​'
  if (text.trimStart().startsWith('#'))
    return (
      <Box component="span" sx={{ color: 'text.disabled' }}>
        {text}
      </Box>
    )
  const parts = text.split(/("[^"]*"|[A-Za-z_][\w%]*)/)
  return parts.map((part, i) => {
    if (!part) return null
    const name = nameColors.get(part)
    const color = part.startsWith('"')
      ? '#e7c58d'
      : name
        ? name
        : KEYWORDS.has(part)
          ? alpha('#ffffff', 0.5)
          : parts[i + 1]?.startsWith('=') || parts[i + 1]?.startsWith('[')
            ? '#8fb8f7'
            : undefined
    return color ? (
      <Box
        // biome-ignore lint/suspicious/noArrayIndexKey: a part's place is its identity
        key={i}
        component="span"
        sx={{ color, fontWeight: name ? 600 : undefined }}
      >
        {part}
      </Box>
    ) : (
      part
    )
  })
}
