import { onDemand } from '@genshin-optimizer/common/react-util'
import { PageHeader } from '@genshin-optimizer/common/ui'
import {
  appliedStygianPreset,
  stygianDifficulties,
} from '@genshin-optimizer/engine/fight'
import type {
  RotationMember,
  RotationStep,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  pingToSwapFrames,
  writtenStepTexts,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type {
  TeamLink,
  TeamLinkMember,
  TeamLinkProblem,
  TeamLinkTeam,
} from '@genshin-optimizer/gi/team-link'
import {
  decodeTeamLink,
  readTeamLink,
  TEAM_LINK_PARAM,
  teamLinkBuildTc,
} from '@genshin-optimizer/gi/team-link'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { CharacterName, stygianBossName } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import {
  alpha,
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Link,
  Tooltip,
  Typography,
} from '@mui/material'
import { keyframes, type Theme } from '@mui/material/styles'
import type { TFunction } from 'i18next'
import {
  Fragment,
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  Link as RouterLink,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { AURA_NAME } from './TeamOptimize/auras'
import { mainStatLabel } from './TeamOptimize/format'
import { MemberAvatar, VersionPortrait } from './TeamOptimize/MemberAvatar'
import { memberNamesOf } from './TeamOptimize/memberNames'
import { TcBuildGear } from './TeamOptimize/TcBuildGear'
import { hairline, insetSx, numSx, tokens, type } from './TeamOptimize/ui'

const loadApply = onDemand(() => import('./teamLinkApply.js'))

/**
 * A team link opened (`#/teams/import?data=…`, from another site's button): each team as it will
 * be added, what is wrong with it, and Import. Nothing is saved until Import, and then only as new
 * teams: the player's teams, characters and gear stay as they are.
 */
export default function TeamLinkImportPage() {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const payload = params.get(TEAM_LINK_PARAM) ?? ''
  const link = useMemo(
    () => (payload ? readTeamLink(decodeTeamLink(payload)) : undefined),
    [payload]
  )
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const [progress, setProgress] = useState<{
    team?: TeamLinkTeam
    current: number
    total: number
  }>()
  const [imported, setImported] = useState<Set<TeamLinkTeam>>(() => new Set())
  const [failed, setFailed] = useState(false)
  const importable = useMemo(
    () =>
      (link?.teams ?? []).flatMap(({ team }) =>
        team && !imported.has(team) ? [team] : []
      ),
    [link, imported]
  )
  const buildName = link?.source?.name
    ? t('teamLink.buildName', {
        defaultValue: 'From {{source}}',
        source: link.source.name,
      })
    : t('teamLink.buildNameLink', 'From a team link')
  const importTeams = async (teams: TeamLinkTeam[]) => {
    if (task.current) return
    const abort = new AbortController()
    task.current = abort
    const total = teams.length
    setProgress({ team: teams[0], current: 1, total })
    setFailed(false)
    const ids: string[] = []
    const completed = new Set(imported)
    try {
      await nextPaint()
      const { importTeamFromLink } = await loadApply()
      for (const [index, team] of teams.entries()) {
        if (abort.signal.aborted) return
        if (index) {
          setProgress({ team, current: index + 1, total })
          await nextPaint()
          if (abort.signal.aborted) return
        }
        const id = await importTeamFromLink(database, team, {
          i18n,
          gender,
          buildName,
          source: link?.source,
        })
        if (!id) throw new Error('Team import did not return a team ID')
        completed.add(team)
        ids.push(id)
        countUse('team-link-add')
      }
      if (abort.signal.aborted) return
      navigate(ids.length === 1 ? `/teams/${ids[0]}/optimize` : '/teams', {
        replace: true,
      })
    } catch (e) {
      if (!abort.signal.aborted) {
        console.error(e)
        setImported(completed)
        setFailed(true)
      }
    } finally {
      task.current = null
      if (!abort.signal.aborted) setProgress(undefined)
    }
  }
  const fatal = link?.problems.find((p) => p.level === 'error')

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        maxWidth: 1200,
        mx: 'auto',
        width: '100%',
      }}
    >
      <PageHeader
        title={t('teamLink.title', 'Import team')}
        actions={
          importable.length > 1 && !fatal ? (
            <ImportButton
              disabled={!!progress}
              pending={!!progress && progress.total > 1}
              onClick={() => void importTeams(importable)}
              label={
                progress && progress.total > 1
                  ? t('teamLink.importProgress', {
                      defaultValue: 'Importing {{current}} of {{total}}',
                      current: progress.current,
                      total: progress.total,
                    })
                  : t('teamLink.importAll', {
                      defaultValue: 'Import all {{count}}',
                      count: importable.length,
                    })
              }
            />
          ) : undefined
        }
      />
      {!link || fatal ? (
        <Card>
          <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start' }}>
            <ErrorOutlineRoundedIcon sx={{ color: 'error.main', mt: 0.25 }} />
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography sx={type.body}>
                {fatal
                  ? problemText(t, fatal)
                  : t(
                      'teamLink.none',
                      'Open a team link from its site, or paste one in Teams › Import.'
                    )}
              </Typography>
              <Box>
                <Button
                  component={RouterLink}
                  to="/teams"
                  variant="outlined"
                  color="inherit"
                >
                  {t('teamLink.toTeams', 'Go to Teams')}
                </Button>
              </Box>
            </Box>
          </Box>
        </Card>
      ) : (
        <>
          {failed && (
            <Typography role="alert" color="error.main" variant="body2">
              {t(
                'teamLink.importFailed',
                'Import stopped. You can retry the remaining teams.'
              )}
            </Typography>
          )}
          {link.teams.map(({ team, name, problems }, i) => (
            <TeamPreview
              key={i}
              team={team}
              name={name}
              problems={problems}
              disabled={!!progress}
              pending={!!team && progress?.team === team}
              imported={!!team && imported.has(team)}
              initiallyExpanded={team === importable[0]}
              onImport={
                team && !imported.has(team)
                  ? () => void importTeams([team])
                  : undefined
              }
              source={link.source}
            />
          ))}
          {link.problems.length > 0 && <Problems problems={link.problems} />}
        </>
      )}
    </Box>
  )
}

const appear = keyframes`
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
`
const appearSx = {
  animation: `${appear} 180ms ease-out both`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
} as const

function Card({ children }: { children: React.ReactNode }) {
  return (
    <Box
      component="section"
      sx={{
        bgcolor: tokens.panel,
        border: hairline,
        borderRadius: tokens.radius.panel,
        minWidth: 0,
        p: { xs: 2, sm: 2.75 },
        ...appearSx,
      }}
    >
      {children}
    </Box>
  )
}

function ImportButton({
  disabled,
  pending,
  onClick,
  label,
}: {
  disabled: boolean
  pending: boolean
  onClick: () => void
  label: string
}) {
  return (
    <Button
      sx={{
        ...giCtaSx,
        minHeight: 42,
        minWidth: 142,
        width: { xs: '100%', sm: 'auto' },
        transition:
          'background-color 150ms ease, box-shadow 150ms ease, transform 150ms ease',
        '&:hover': {
          boxShadow: `0 4px 20px ${alpha(giTokens.gold, 0.18)}`,
          transform: 'translateY(-1px)',
        },
        '&:active': { transform: 'translateY(0)' },
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
          transform: 'none',
          '&:hover': { transform: 'none' },
        },
        '& .MuiCircularProgress-root, & .MuiCircularProgress-circle': {
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        },
      }}
      disabled={disabled}
      onClick={onClick}
      endIcon={
        pending ? (
          <CircularProgress size={15} color="inherit" />
        ) : (
          <ArrowForwardRoundedIcon />
        )
      }
    >
      <span role={pending ? 'status' : undefined}>{label}</span>
    </Button>
  )
}

const characterTint = (theme: Theme, characterKey: CharacterKey) =>
  theme.palette[getCharEle(characterKey)]?.main ?? giTokens.gold

function TeamPreview({
  team,
  name,
  problems,
  disabled,
  pending,
  imported,
  initiallyExpanded,
  onImport,
  source,
}: {
  team?: TeamLinkTeam
  name?: string
  problems: TeamLinkProblem[]
  disabled: boolean
  pending: boolean
  imported: boolean
  initiallyExpanded: boolean
  onImport?: () => void
  source?: TeamLink['source']
}) {
  const { t } = useTranslation('page_team')
  const [showDetails, setShowDetails] = useState(false)
  const expanded = initiallyExpanded || showDetails
  const detailsId = useId()
  const reference = team?.reference
  const dps = reference?.dps
  const sourceUrl = team?.url ?? source?.url
  const sourceName = source?.name || (sourceUrl && new URL(sourceUrl).hostname)
  return (
    <Box
      component="section"
      aria-busy={pending}
      sx={{
        bgcolor: tokens.panel,
        border: hairline,
        borderRadius: tokens.radius.panel,
        minWidth: 0,
        overflow: 'hidden',
        ...appearSx,
      }}
    >
      <Box
        sx={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'minmax(0, 1fr) auto auto',
          },
          alignItems: 'center',
          gap: { xs: 1.75, sm: 3 },
          p: { xs: 2, sm: 2.75 },
          bgcolor: tokens.raised,
          backgroundImage: `radial-gradient(ellipse at 0 0, ${alpha(giTokens.gold, 0.13)}, transparent 72%)`,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h2"
            sx={{
              fontSize: { xs: 22, md: 29 },
              letterSpacing: '-0.035em',
              fontWeight: 700,
              lineHeight: 1.15,
              overflowWrap: 'anywhere',
            }}
          >
            {team?.name ??
              name ??
              t('teamLink.unreadable', 'A team that cannot be imported')}
          </Typography>
          {sourceName && (
            <Typography
              component="div"
              variant="body2"
              color="text.secondary"
              sx={{ mt: 0.5 }}
            >
              {sourceUrl ? (
                <Link
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  color="inherit"
                  underline="hover"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                  }}
                >
                  {sourceName}
                  <OpenInNewRoundedIcon sx={{ fontSize: 13 }} />
                </Link>
              ) : (
                sourceName
              )}
            </Typography>
          )}
        </Box>
        {reference && !!dps && (
          <Box
            sx={{ pl: { sm: 2.25 }, borderLeft: { sm: hairline }, minWidth: 0 }}
          >
            <Typography sx={type.label}>
              {t('teamLink.referenceDps', 'Source reference DPS')}
            </Typography>
            <Typography
              sx={{
                ...numSx,
                fontSize: { xs: 27, md: 33 },
                fontWeight: 720,
                letterSpacing: '-0.035em',
                color: giTokens.goldLight,
                lineHeight: 1.05,
              }}
            >
              {Math.round(dps).toLocaleString()}
            </Typography>
            {!!reference.rotationSeconds && (
              <Typography variant="caption" color="text.secondary" sx={numSx}>
                {t('teamLink.referenceDuration', {
                  defaultValue: '{{seconds}} s per source rotation',
                  seconds: reference.rotationSeconds.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  }),
                })}
              </Typography>
            )}
          </Box>
        )}
        {onImport ? (
          <ImportButton
            disabled={disabled}
            pending={pending}
            onClick={onImport}
            label={
              pending
                ? t('teamLink.importing', 'Importing…')
                : t('teamLink.import', 'Import team')
            }
          />
        ) : (
          imported && (
            <Typography variant="body2" color="success.main">
              {t('teamLink.imported', 'Imported')}
            </Typography>
          )
        )}
        {pending && (
          <LinearProgress
            aria-label={t('teamLink.importing', 'Importing…')}
            sx={{
              position: 'absolute',
              inset: 'auto 0 0',
              height: 2,
              '@media (prefers-reduced-motion: reduce)': {
                '& .MuiLinearProgress-bar': {
                  animation: 'none',
                  transform: 'scaleX(0.4)',
                  transformOrigin: 'left',
                },
              },
            }}
          />
        )}
      </Box>
      {team && !initiallyExpanded && (
        <Button
          size="small"
          color="inherit"
          aria-expanded={expanded}
          aria-controls={detailsId}
          endIcon={
            <ExpandMoreRoundedIcon
              sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }}
            />
          }
          sx={{ mx: 1.5, my: 0.75 }}
          onClick={() => setShowDetails((open) => !open)}
        >
          {expanded
            ? t('teamLink.hideDetails', 'Hide team details')
            : t('teamLink.reviewDetails', 'Review builds and rotation')}
        </Button>
      )}
      {team && (
        <Box id={detailsId} hidden={!expanded}>
          {expanded && <TeamDetails team={team} />}
        </Box>
      )}
      {problems.length > 0 && (
        <Box sx={{ px: { xs: 2, sm: 2.75 }, py: 1.25 }}>
          <Problems problems={problems} />
        </Box>
      )}
    </Box>
  )
}

const TeamDetails = memo(function TeamDetails({
  team,
}: {
  team: TeamLinkTeam
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const [allStats, setAllStats] = useState(false)
  const buildsId = useId()
  const names = useMemo(
    () => memberNamesOf(team.members, i18n, gender),
    [team, i18n, gender]
  )
  const hasStats = team.members.some(
    ({ build }) =>
      build &&
      SUBSTAT_ORDER.some(
        (key) => build.substats[key] > 0 && !featuredStats.includes(key)
      )
  )
  return (
    <Box
      sx={{ display: 'grid', gap: 1.5, minWidth: 0, p: { xs: 2, sm: 2.75 } }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography component="h3" sx={type.section}>
          {t('teamLink.builds', 'Team builds')}
        </Typography>
        {hasStats && (
          <Button
            size="small"
            color="inherit"
            aria-expanded={allStats}
            aria-controls={buildsId}
            endIcon={
              <ExpandMoreRoundedIcon
                sx={{ transform: allStats ? 'rotate(180deg)' : 'none' }}
              />
            }
            onClick={() => setAllStats((show) => !show)}
          >
            {allStats
              ? t('teamLink.hideSubstats', 'Hide extra substats')
              : t('teamLink.showSubstats', 'Show all substats')}
          </Button>
        )}
      </Box>
      <Box
        id={buildsId}
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: `repeat(${Math.min(team.members.length, 2)}, minmax(0, 1fr))`,
            md: `repeat(${team.members.length}, minmax(0, 1fr))`,
          },
          gap: 1.25,
        }}
      >
        {team.members.map((member) => (
          <MemberTile
            key={member.characterKey}
            member={member}
            allStats={allStats}
          />
        ))}
      </Box>
      {team.rotation && (
        <RotationRows
          text={team.rotation.text}
          opener={team.rotation.opener}
          names={names}
        />
      )}
      <Facts team={team} />
      {team.reference?.note && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ overflowWrap: 'anywhere' }}
        >
          {team.reference.note}
        </Typography>
      )}
      {!!team.reference?.dps && (
        <Typography variant="caption" color="text.secondary">
          {t(
            'teamLink.benchmarkHint',
            'Team Optimize calculates its own DPS after import.'
          )}
        </Typography>
      )}
    </Box>
  )
})

/** The order substats read in: crit first, then what most builds care about */
const SUBSTAT_ORDER: readonly SubstatKey[] = [
  'critRate_',
  'critDMG_',
  'atk_',
  'hp_',
  'def_',
  'eleMas',
  'enerRech_',
  'atk',
  'hp',
  'def',
]
const formatStat = (key: string, value: number) =>
  key.endsWith('_')
    ? `${value.toFixed(1)}%`
    : Math.round(value).toLocaleString()

const tileDivider = { borderTop: hairline, pt: 1 } as const
const featuredStats: readonly SubstatKey[] = [
  'critRate_',
  'critDMG_',
  'enerRech_',
]

const MemberTile = memo(function MemberTile({
  member,
  allStats,
}: {
  member: TeamLinkMember
  allStats: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const { build, talent, characterKey } = member
  const gear = useMemo(
    () => build && teamLinkBuildTc(member, build),
    [member, build]
  )
  const featured = build
    ? featuredStats.filter((key) => build.substats[key] > 0)
    : []
  const extra =
    build && allStats
      ? SUBSTAT_ORDER.filter(
          (key) => !featuredStats.includes(key) && build.substats[key] > 0
        )
      : []
  return (
    <Box
      sx={(theme) => ({
        ...insetSx,
        display: 'grid',
        alignContent: 'start',
        gap: 1.25,
        p: 1.25,
        minWidth: 0,
        backgroundImage: `linear-gradient(155deg, ${alpha(characterTint(theme, characterKey), 0.105)}, transparent 54%)`,
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
        <VersionPortrait
          characterKey={characterKey}
          size={48}
          constellation={build ? member.constellation : undefined}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 15,
              fontWeight: 700,
              lineHeight: 1.25,
              overflowWrap: 'anywhere',
            }}
          >
            <CharacterName characterKey={characterKey} gender={gender} />
          </Typography>
          {build ? (
            <Tooltip
              title={t('teamLink.talents', {
                defaultValue:
                  'Talents: Normal Attack {{auto}}, Skill {{skill}}, Burst {{burst}}',
                ...talent,
              })}
            >
              <Typography
                component="span"
                sx={{ ...type.label, ...numSx, fontSize: 11.5 }}
              >
                {t('teamLink.levelAndTalents', {
                  defaultValue: 'Lv. {{level}} · {{auto}}/{{skill}}/{{burst}}',
                  level: member.level,
                  ...talent,
                })}
              </Typography>
            </Tooltip>
          ) : (
            <Typography sx={{ ...type.label, fontSize: 12 }}>
              {t('teamLink.ownBuild', 'Uses your character and equipment')}
            </Typography>
          )}
        </Box>
      </Box>
      {gear && <TcBuildGear buildTc={gear} weaponFirst />}
      {!!featured.length && build && (
        <Box
          component="dl"
          aria-label={t('teamLink.artifactSubstats', 'Artifact substats')}
          sx={{
            ...tileDivider,
            m: 0,
            display: 'grid',
            gridTemplateColumns: `repeat(${featured.length}, minmax(0, 1fr))`,
            gap: 0.75,
          }}
        >
          {featured.map((key) => (
            <Box key={key} sx={{ minWidth: 0 }}>
              <Typography
                component="dt"
                sx={{ ...type.label, fontSize: 11, lineHeight: 1.2 }}
              >
                {key === 'enerRech_'
                  ? t('teamLink.shortEr', 'ER')
                  : mainStatLabel(key)}
              </Typography>
              <Typography
                component="dd"
                sx={{ ...numSx, m: 0, fontSize: 15, fontWeight: 650 }}
              >
                {formatStat(key, build.substats[key])}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
      {!!extra.length && build && (
        <Box
          component="dl"
          aria-label={t(
            'teamLink.extraSubstats',
            'Additional artifact substats'
          )}
          sx={{
            ...tileDivider,
            ...appearSx,
            m: 0,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto',
            gap: 0.5,
            columnGap: 1,
          }}
        >
          {extra.map((key) => (
            <Fragment key={key}>
              <Typography component="dt" sx={type.label}>
                {mainStatLabel(key)}
              </Typography>
              <Typography
                component="dd"
                sx={{
                  ...numSx,
                  m: 0,
                  fontSize: 12.5,
                  fontWeight: 600,
                  textAlign: 'right',
                }}
              >
                {formatStat(key, build.substats[key])}
              </Typography>
            </Fragment>
          ))}
        </Box>
      )}
      {member.minEnergyRecharge !== undefined && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ ...numSx, ...tileDivider }}
        >
          {t('teamLink.importedErTarget', {
            defaultValue: 'Minimum ER {{percent}}%',
            percent: member.minEnergyRecharge,
          })}
        </Typography>
      )}
    </Box>
  )
})

/** The rotation in two rows, the opener (when there is one) and the rotation: one pill a step */
function RotationRows({
  text,
  opener,
  names,
}: {
  text: string
  opener: string
  names: RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  const main = useMemo(() => parseRotation(text, names), [text, names])
  const first = useMemo(
    () => (opener ? parseRotation(opener, names) : undefined),
    [opener, names]
  )
  const nameOf = (ck: string) =>
    names.find((n) => n.characterKey === ck)?.name ?? ck
  // (each step as written, as the readouts show it: "[Q? N1 : N4]", not its played actions)
  const rows = [
    ...(first
      ? [
          {
            label: t('teamLink.opener', 'Opener'),
            text: opener,
            parsed: first,
            written: writtenStepTexts(opener, names),
          },
        ]
      : []),
    {
      label: t('teamLink.rotation', 'Rotation'),
      text,
      parsed: main,
      written: writtenStepTexts(text, names),
    },
  ]
  return (
    <Box
      sx={{
        ...insetSx,
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '76px minmax(0, 1fr)' },
        columnGap: 1.5,
        rowGap: { xs: 0.5, sm: 1.25 },
        px: 1.5,
        py: 1.25,
      }}
    >
      {rows.map(({ label, text, parsed, written }) => (
        <Fragment key={label}>
          <Typography
            sx={{
              ...type.label,
              pt: { sm: 0.25 },
            }}
          >
            {label}
          </Typography>
          {parsed.warnings.length ||
          !parsed.steps.some((step) => step.actions.length) ? (
            <Box sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: 13,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {text}
              </Box>
              <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2 }}>
                {[
                  ...new Set(
                    parsed.warnings.length
                      ? parsed.warnings
                      : [
                          t(
                            'teamLink.noRotationActions',
                            'This rotation has no playable actions.'
                          ),
                        ]
                  ),
                ].map((warning) => (
                  <Typography
                    component="li"
                    key={warning}
                    variant="body2"
                    color="warning.main"
                  >
                    {warning}
                  </Typography>
                ))}
              </Box>
            </Box>
          ) : (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 0.5,
                minWidth: 0,
              }}
            >
              {parsed.steps.map((step, i) => {
                const pill = (
                  <StepPill
                    step={step}
                    written={written[i]}
                    name={nameOf(step.characterKey)}
                  />
                )
                const last = i === parsed.steps.length - 1
                return (
                  <Box
                    key={i}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.5,
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    {i > 0 && (
                      <ChevronRightRoundedIcon
                        sx={{
                          fontSize: 16,
                          color: 'text.secondary',
                          opacity: 0.45,
                        }}
                      />
                    )}
                    {last && parsed.loopsTo ? (
                      // (the loop marker stays on the last step's line)
                      <Box
                        component="span"
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minWidth: 0,
                        }}
                      >
                        {pill}
                        <Tooltip
                          title={t('teamLink.loopsTo', {
                            defaultValue: 'Loops back to {{name}}',
                            name: nameOf(parsed.loopsTo),
                          })}
                        >
                          <Box
                            component="span"
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.25,
                              ml: 0.5,
                              color: 'text.secondary',
                            }}
                          >
                            <ReplayRoundedIcon sx={{ fontSize: 15 }} />
                            <MemberAvatar
                              characterKey={parsed.loopsTo}
                              size={18}
                            />
                          </Box>
                        </Tooltip>
                      </Box>
                    ) : (
                      pill
                    )}
                  </Box>
                )
              })}
            </Box>
          )}
        </Fragment>
      ))}
    </Box>
  )
}

/** One step: who (portrait, in their element's colour; their name on hover), then what */
function StepPill({
  step,
  written,
  name,
}: {
  step: RotationStep
  /** Its actions as written (`writtenStepTexts`); absent: as played */
  written?: string
  name: string
}) {
  return (
    <Tooltip title={name}>
      <Box
        component="span"
        sx={(theme) => {
          const color = characterTint(theme, step.characterKey)
          return {
            display: 'inline-flex',
            minWidth: 0,
            maxWidth: '100%',
            alignItems: 'center',
            gap: 0.625,
            pl: 0.375,
            pr: 1,
            py: 0.25,
            borderRadius: tokens.radius.pill,
            bgcolor: alpha(color, 0.12),
            border: `1px solid ${alpha(color, 0.32)}`,
          }
        }}
      >
        <MemberAvatar characterKey={step.characterKey} size={20} />
        <Box
          component="span"
          sx={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12.5,
            overflowWrap: 'anywhere',
          }}
        >
          {written ?? step.actions.map((a) => a.text).join(' ')}
        </Box>
      </Box>
    </Tooltip>
  )
}

/** What differs from the usual: an enemy other than level 100 at 10% RES, extra buffs, a note */
function Facts({ team }: { team: TeamLinkTeam }) {
  const { t } = useTranslation(['page_team', 'stygian'])
  const facts: string[] = []
  const e = team.enemy?.enemyOverride
  const boss = team.enemy && appliedStygianPreset(team.enemy)
  if (boss) {
    const { level } = stygianDifficulties.find(
      ({ key }) => key === boss.difficulty
    )!
    facts.push(
      stygianBossName(t, boss.boss.id),
      boss.difficulty === 'fearless'
        ? t('enemy.fearless', {
            defaultValue: 'Fearless · Lv. {{level}}',
            level,
          })
        : t('enemy.dire', { defaultValue: 'Dire · Lv. {{level}}', level })
    )
  } else if (e) {
    const res = Object.entries(e)
      .filter(([k]) => k.endsWith('_enemyRes_'))
      .map(([, v]) => v)
    const same = res.every((v) => v === res[0])
    const usual =
      e.enemyLevel === 100 &&
      same &&
      res[0] === 10 &&
      !e.enemyDefRed_ &&
      !e.enemyDefIgn_
    if (!usual)
      facts.push(
        t('teamLink.enemy', {
          defaultValue: 'Enemy Lv. {{level}}, RES {{res}}',
          level: e.enemyLevel,
          res: same ? `${res[0]}%` : t('teamLink.resMixed', 'by element'),
        })
      )
  }
  if (!boss && team.energy?.enemyParticles === 0)
    facts.push(t('enemy.gameModeStygian', 'Stygian Onslaught'))
  if (team.enemy?.freezeImmune === true)
    facts.push(t('teamLink.freezeImmune', 'Freeze-immune enemy'))
  if (team.enemy?.freezeImmune === false)
    facts.push(t('teamLink.freezable', 'Freezable enemy'))
  if (team.enemy?.innateAura)
    facts.push(
      t('teamLink.innateAura', {
        defaultValue: 'Enemy with innate {{element}}',
        element: t(
          `teamOpt.timeline.aura.${team.enemy.innateAura}`,
          AURA_NAME[team.enemy.innateAura]
        ),
      })
    )
  if (team.enemy?.enemyHp)
    facts.push(
      t('teamLink.enemyHp', {
        defaultValue: '{{hp}} enemy HP',
        hp: team.enemy.enemyHp.toLocaleString(),
      })
    )
  const timing = team.rotation
  const swapFrames =
    timing?.swapFrames ??
    (timing?.pingMs === undefined ? undefined : pingToSwapFrames(timing.pingMs))
  if (swapFrames !== undefined)
    facts.push(
      t('teamLink.swapFrames', {
        defaultValue: 'Swap time {{frames}}f',
        frames: swapFrames,
      })
    )
  if (timing?.rotations)
    facts.push(
      t('teamLink.countedRotations', {
        defaultValue_one: '{{count}} rotation counted',
        defaultValue_other: '{{count}} rotations counted',
        count: timing.rotations,
      })
    )
  if (team.buffs) facts.push(t('teamLink.buffs', 'Extra buffs'))
  if (!facts.length) return null
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
      {facts.map((fact) => (
        <Box
          key={fact}
          component="span"
          sx={{
            px: 1,
            py: 0.25,
            borderRadius: tokens.radius.pill,
            border: hairline,
            fontSize: 12.5,
            color: 'text.secondary',
            ...numSx,
          }}
        >
          {fact}
        </Box>
      ))}
    </Box>
  )
}

function Problems({ problems }: { problems: TeamLinkProblem[] }) {
  const { t } = useTranslation('page_team')
  const errors = problems.filter((p) => p.level === 'error')
  const warnings = problems.filter((p) => p.level === 'warning')
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      {errors.map((p) => (
        <Box
          key={`${p.code}|${p.at}`}
          sx={{
            display: 'flex',
            gap: 1,
            alignItems: 'flex-start',
            px: 1.25,
            py: 0.75,
            borderRadius: tokens.radius.inset,
            bgcolor: (theme) => alpha(theme.palette.error.main, 0.1),
            border: (theme) =>
              `1px solid ${alpha(theme.palette.error.main, 0.35)}`,
          }}
        >
          <ErrorOutlineRoundedIcon
            sx={{ fontSize: 18, color: 'error.main', mt: 0.1 }}
          />
          <Typography sx={type.body}>{problemText(t, p)}</Typography>
        </Box>
      ))}
      {warnings.length > 0 && (
        <Box component="details">
          <Box
            component="summary"
            sx={{ ...type.label, cursor: 'pointer', color: giTokens.goldLight }}
          >
            {t('teamLink.notes', {
              defaultValue_one: '{{count}} note on how it was read',
              defaultValue_other: '{{count}} notes on how it was read',
              count: warnings.length,
            })}
          </Box>
          <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
            {warnings.map((p) => (
              <Typography
                component="li"
                key={`${p.code}|${p.at}`}
                sx={type.label}
              >
                {problemText(t, p)}
              </Typography>
            ))}
          </Box>
        </Box>
      )}
    </Box>
  )
}

/** A problem as a sentence */
export function problemText(
  t: TFunction<'page_team'>,
  p: TeamLinkProblem
): string {
  const values = { value: p.value ?? '', used: p.used ?? '', at: p.at }
  switch (p.code) {
    case 'payload':
      return t(
        'teamLink.problem.payload',
        'This link’s team can’t be read. It may have been cut off when it was copied: open it again from its site.'
      )
    case 'format':
      return t(
        'teamLink.problem.format',
        'This isn’t a Stellar Optimizer team link.'
      )
    case 'version':
      return t('teamLink.problem.version', {
        defaultValue:
          'This link was made for a newer Stellar Optimizer (format version {{value}}). Reload the page to update it, then open the link again.',
        ...values,
      })
    case 'teams':
      return p.level === 'error'
        ? t('teamLink.problem.noTeams', 'The link has no teams in it.')
        : t('teamLink.problem.manyTeams', {
            defaultValue:
              'Only the first {{used}} of its {{value}} teams are shown.',
            ...values,
          })
    case 'members':
      return t('teamLink.problem.members', {
        defaultValue: 'A team needs 1 to 4 members ({{at}}).',
        ...values,
      })
    case 'character':
      return p.level === 'error'
        ? t('teamLink.problem.character', {
            defaultValue:
              'Unknown character “{{value}}”: it may be newer than this site.',
            ...values,
          })
        : t('teamLink.problem.buffsFor', {
            defaultValue: 'Buffs for “{{value}}” left out: not in the team.',
            ...values,
          })
    case 'duplicate':
      return t('teamLink.problem.duplicate', {
        defaultValue: '“{{value}}” is in the team twice.',
        ...values,
      })
    case 'weapon':
      return t('teamLink.problem.weapon', {
        defaultValue:
          'Unknown weapon “{{value}}”: it may be newer than this site.',
        ...values,
      })
    case 'weaponType':
      return t('teamLink.problem.weaponType', {
        defaultValue:
          '“{{value}}” is a weapon this character can’t use ({{at}}).',
        ...values,
      })
    case 'set':
      return t('teamLink.problem.set', {
        defaultValue:
          'Unknown artifact set “{{value}}”: it may be newer than this site.',
        ...values,
      })
    case 'setCount':
      return t('teamLink.problem.setCount', {
        defaultValue:
          'The artifact sets don’t fit: {{value}} ({{at}}). Use up to 5 pieces total.',
        ...values,
      })
    case 'mainStat':
      return t('teamLink.problem.mainStat', {
        defaultValue: '“{{value}}” can’t be the main stat there ({{at}}).',
        ...values,
      })
    case 'stat':
      return t('teamLink.problem.stat', {
        defaultValue: 'Unknown stat “{{value}}” ({{at}}).',
        ...values,
      })
    case 'number':
      return t('teamLink.problem.number', {
        defaultValue: '{{at}}: {{value}} is out of range, {{used}} used.',
        ...values,
      })
    case 'boolean':
      return t('teamLink.problem.boolean', {
        defaultValue: '{{at}} expected true or false. Using the default.',
        ...values,
      })
    case 'choice':
      return t('teamLink.problem.choice', {
        defaultValue:
          '{{at}}: “{{value}}” is not one of its choices, {{used}} used.',
        ...values,
      })
    case 'element':
      return t('teamLink.problem.element', {
        defaultValue:
          '{{at}}: {{value}} is not an element an enemy can carry (pyro, hydro, electro, cryo or dendro). Left out.',
        ...values,
      })
    case 'text':
      return t('teamLink.problem.text', {
        defaultValue:
          '{{at}}: missing or too long (cut to {{used}} characters).',
        ...values,
      })
    case 'url':
      return t('teamLink.problem.url', {
        defaultValue: '{{at}}: left out (only https links are kept).',
        ...values,
      })
    case 'unused':
      return t('teamLink.problem.unused', {
        defaultValue: '{{at}}: not used by this version of Stellar Optimizer.',
        ...values,
      })
  }
}
