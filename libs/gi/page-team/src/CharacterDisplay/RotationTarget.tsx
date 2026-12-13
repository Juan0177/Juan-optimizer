import { CardThemed, SqBadge } from '@genshin-optimizer/common/ui'
import type { MemberRotationTarget } from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamRotation,
  memberRotationTarget,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { MainSubStatKey } from '@genshin-optimizer/gi/consts'
import {
  allMainSubStatKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamRotationScope } from '@genshin-optimizer/gi/db'
import {
  teamRotationScope,
  teamRotationTargets,
} from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { DataContext, OptTargetContext } from '@genshin-optimizer/gi/ui'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { forEachNodes } from '@genshin-optimizer/gi/wr'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import GroupsIcon from '@mui/icons-material/Groups'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  CardContent,
  CardHeader,
  Divider,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ContextType, ReactNode } from 'react'
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import {
  defaultRotationTime,
  formatGain,
  formatRateFull,
  formatShare,
} from '../TeamOptimize/format'
import { useTeamOpt } from '../TeamOptimize/useTeamOpt'
import { figuresAt, loadoutDynValues } from './rotationTargetNodes'

/** The rotation's damage with the current builds, per rotation: the team's and the member's own */
export interface RotationFigures {
  team: number
  member: number
}

export interface RotationTargetInfo {
  /** The team has a written rotation (Team optimize's attacks) */
  hasRotation: boolean
  /** The member's attacks in it */
  attacks: number
  /** Its length, as Team optimize shows DPS (s) */
  rotationTime: number
  /** The member's optimization target, when it is a rotation one */
  scope: TeamRotationScope | undefined
  /** With the current builds (undefined: being worked out, or nothing asked for them) */
  figures: RotationFigures | undefined
  /** The member's rotation formulas, when the target is a rotation one (once worked out) */
  target: MemberRotationTarget | undefined
  /** The formulas now, worked out if they are not yet (for a run) */
  getTarget: () => MemberRotationTarget | undefined
  /** Has the figures worked out while the returned release is not called (a picker showing them) */
  request: () => () => void
}

const RotationTargetContext = createContext<RotationTargetInfo | undefined>(
  undefined
)

/** The member's rotation target and figures (undefined outside a member page) */
export function useRotationTarget() {
  return useContext(RotationTargetContext)
}

/**
 * Works out a member's part of Team optimize's rotation for its own page: its figures for the
 * target picker, and its formulas once the member's target is a rotation one. Both are worked
 * out after the page paints, once for each change of the team's data, its rotation or the
 * member's requirements, and kept meanwhile.
 */
export function RotationTargetProvider({ children }: { children: ReactNode }) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamId,
    teamChar: { key: characterKey, optConfigId },
    loadoutDatum,
  } = useContext(TeamCharacterContext)
  const { teamData } = useContext(DataContext)
  const { optimizationTarget, statFilters } = useOptConfig(optConfigId) ?? {}
  const [teamOpt] = useTeamOpt(teamId)
  const scope = teamRotationScope(optimizationTarget)
  const hasRotation = Object.values(teamOpt.attacks).some(
    (list) => !!list?.length
  )
  const attacks = teamOpt.attacks[characterKey]?.length ?? 0
  const rotationTime = teamOpt.rotationTime ?? defaultRotationTime

  // What has been worked out for the team's data, rotation and the member's requirements as
  // they are: any change of them starts afresh (the member's own requirements are among the
  // formulas', the team's data changes with every build and switch)
  const cache = useMemo(
    () =>
      ({}) as {
        figures?: RotationFigures | null
        target?: MemberRotationTarget | null
      },
    [database, gender, teamId, characterKey, teamData, teamOpt, statFilters]
  )
  const getFigures = useCallback((): RotationFigures | undefined => {
    if (cache.figures === undefined) {
      cache.figures = null
      if (hasRotation)
        try {
          const evaluation = evaluateTeamRotation(
            database,
            teamId,
            gender,
            teamOptCurrentSettings(database, teamId, teamOpt)
          )
          if (evaluation)
            cache.figures = {
              team: evaluation.total,
              member: evaluation.members[characterKey] ?? 0,
            }
        } catch (e) {
          console.error(e)
        }
    }
    return cache.figures ?? undefined
  }, [cache, hasRotation, database, teamId, gender, teamOpt, characterKey])
  const getTarget = useCallback((): MemberRotationTarget | undefined => {
    if (cache.target === undefined) {
      cache.target = null
      if (hasRotation)
        try {
          cache.target =
            memberRotationTarget(
              database,
              teamId,
              gender,
              characterKey,
              teamOpt
            ) ?? null
        } catch (e) {
          console.error(e)
        }
    }
    return cache.target ?? undefined
  }, [cache, hasRotation, database, teamId, gender, teamOpt, characterKey])

  const [requests, setRequests] = useState(0)
  const request = useCallback(() => {
    setRequests((n) => n + 1)
    return () => setRequests((n) => n - 1)
  }, [])
  const wanted = hasRotation && (!!scope || requests > 0)
  // what was last worked out (kept while the next is: no flicker), for this member only
  const [shown, setShown] = useState<{
    who: string
    figures?: RotationFigures
    target?: MemberRotationTarget
  }>()
  const who = `${teamId}|${characterKey}`
  useEffect(() => {
    if (!wanted) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        const target = scope ? getTarget() : undefined
        // (the formulas at the build worn: the same figures, without working the team out again)
        // (none to be had, e.g. the rotation could not be worked out: shown as –, not as loading)
        const figures = (target
          ? figuresAt(target, loadoutDynValues(database, loadoutDatum))
          : getFigures()) ?? { team: Number.NaN, member: Number.NaN }
        startTransition(() => setShown({ who, figures, target }))
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [wanted, scope, who, getFigures, getTarget, database, loadoutDatum])
  const current = shown?.who === who ? shown : undefined

  const value = useMemo(
    (): RotationTargetInfo => ({
      hasRotation,
      attacks,
      rotationTime,
      scope,
      figures: hasRotation ? current?.figures : undefined,
      target: scope ? current?.target : undefined,
      getTarget,
      request,
    }),
    [hasRotation, attacks, rotationTime, scope, current, getTarget, request]
  )
  return (
    <RotationTargetContext.Provider value={value}>
      <RotationOptTarget>{children}</RotationOptTarget>
    </RotationTargetContext.Provider>
  )
}

/** The main and substats `nodes` read (`dyn`), as the target context lists them */
export function statsRead(nodes: readonly OptNode[]) {
  const read = new Set<MainSubStatKey>()
  forEachNodes(nodes as OptNode[], (node) => {
    if (
      node.operation === 'read' &&
      allMainSubStatKeys.includes(node.path[1] as MainSubStatKey)
    )
      read.add(node.path[1] as MainSubStatKey)
  })
  return read
}

/** The target context for a rotation target: the stats its formulas read */
function RotationOptTarget({ children }: { children: ReactNode }) {
  const base = useContext(OptTargetContext)
  const rotation = useContext(RotationTargetContext)
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const { optimizationTarget } = useOptConfig(optConfigId) ?? {}
  const scope = rotation?.scope
  const target = rotation?.target
  const value = useMemo((): ContextType<typeof OptTargetContext> => {
    if (!scope) return base
    return {
      target: optimizationTarget,
      scalesWith: target
        ? statsRead([target[scope], ...target.constraints.map((c) => c.value)])
        : new Set(),
    }
  }, [base, scope, target, optimizationTarget])
  return (
    <OptTargetContext.Provider value={value}>
      {children}
    </OptTargetContext.Provider>
  )
}

/** The member's name, as the page shows it */
function useMemberName() {
  const { t } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const {
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  return t(charKeyToLocGenderedCharKey(characterKey, gender))
}

/** A rotation target's name: Team DPS, or the member's own ('' for another target) */
export function useRotationTargetName(scope: TeamRotationScope | undefined) {
  const { t } = useTranslation('page_character_optimize')
  const name = useMemberName()
  if (!scope) return ''
  return scope === 'team'
    ? t('rotationTarget.teamDps', 'Team DPS')
    : t('rotationTarget.memberDps', {
        defaultValue: "{{name}}'s DPS",
        name,
      })
}

function RotationTargetName({ scope }: { scope: TeamRotationScope }) {
  return useRotationTargetName(scope)
}

/** A generated build's figure for the rotation target, and its change from the current build */
export function RotationBuildFigure({ value }: { value: number }) {
  const rotation = useRotationTarget()
  const scope = rotation?.scope
  const name = useRotationTargetName(scope)
  if (!rotation || !scope) return null
  const current = rotation.figures?.[scope]
  const gain =
    current && current > 0 ? (value * rotation.rotationTime) / current - 1 : 0
  return (
    <Box
      component="span"
      sx={{ fontWeight: 400, display: 'inline-flex', gap: 0.75, ml: 1 }}
    >
      <span>
        {name} {formatRateFull(value, 1)}
      </span>
      {current !== undefined && Math.abs(gain) >= 0.0005 && (
        <Box
          component="span"
          sx={{ color: gain > 0 ? 'success.light' : 'error.light' }}
        >
          {formatGain(gain)}
        </Box>
      )}
    </Box>
  )
}

/**
 * The target picker's first card: the team's rotation, as Team DPS or the member's own DPS, with
 * their figures; without a rotation, where to write one
 */
export function RotationTargetChoices({
  selected,
  onSelect,
}: {
  selected: readonly string[] | undefined
  onSelect: (target: string[]) => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const rotation = useRotationTarget()
  const name = useMemberName()
  const { teamId } = useContext(TeamCharacterContext)
  const request = rotation?.request
  useEffect(() => request?.(), [request])
  if (!rotation) return null
  const { hasRotation, attacks, rotationTime, figures } = rotation
  const chosen = teamRotationScope(selected)
  const link = (
    <Button
      component={RouterLink}
      to={`/teams/${teamId}/optimize`}
      size="small"
      variant="outlined"
      color="info"
      sx={{ flexShrink: 0 }}
    >
      {t('rotationTarget.openTeamOpt', 'Open Team optimize')}
    </Button>
  )
  return (
    <CardThemed bgt="light">
      <CardHeader
        avatar={<GroupsIcon />}
        title={t('rotationTarget.title', 'Team rotation')}
        subheader={
          hasRotation
            ? t('rotationTarget.subtitle', {
                defaultValue:
                  'Team optimize’s rotation: every hit with its timing and buffs, the rest of the team in their current builds.',
              })
            : t('rotationTarget.none', {
                defaultValue:
                  'Write the team’s rotation on Team optimize to optimize {{name}} for it: every hit with its timing and buffs.',
                name,
              })
        }
        action={link}
        titleTypographyProps={{ variant: 'subtitle1' }}
        subheaderTypographyProps={{ variant: 'caption' }}
        sx={{ '& .MuiCardHeader-action': { alignSelf: 'center', m: 0 } }}
      />
      {hasRotation && (
        <>
          <Divider />
          <CardContent
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 1,
            }}
          >
            <ChoiceTile
              title={t('rotationTarget.teamDps', 'Team DPS')}
              value={figures && formatRateFull(figures.team, rotationTime)}
              detail={t('rotationTarget.teamDetail', {
                defaultValue:
                  'Everything the team deals, so the buffs {{name}} gives count too',
                name,
              })}
              selected={chosen === 'team'}
              onClick={() => onSelect([...teamRotationTargets.team])}
            />
            <ChoiceTile
              title={t('rotationTarget.memberDps', {
                defaultValue: "{{name}}'s DPS",
                name,
              })}
              value={
                attacks
                  ? figures && formatRateFull(figures.member, rotationTime)
                  : '–'
              }
              detail={
                attacks
                  ? t('rotationTarget.memberDetail', {
                      defaultValue: '{{name}}’s own hits only{{share}}',
                      name,
                      share:
                        figures && figures.team > 0
                          ? ` · ${formatShare(figures.member / figures.team)}`
                          : '',
                    })
                  : t('rotationTarget.noAttacks', {
                      defaultValue: 'No attacks of {{name}}’s in the rotation',
                      name,
                    })
              }
              selected={chosen === 'member'}
              disabled={!attacks}
              onClick={() => onSelect([...teamRotationTargets.member])}
            />
          </CardContent>
        </>
      )}
    </CardThemed>
  )
}

function ChoiceTile({
  title,
  value,
  detail,
  selected,
  disabled = false,
  onClick,
}: {
  title: ReactNode
  /** Its figure (undefined: being worked out) */
  value: string | undefined
  detail: ReactNode
  selected: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 0.5,
        p: 1.5,
        minWidth: 0,
        textAlign: 'left',
        borderRadius: 1,
        border: `1px solid ${
          selected
            ? theme.palette.success.main
            : alpha(theme.palette.text.primary, 0.14)
        }`,
        bgcolor: selected
          ? alpha(theme.palette.success.main, 0.08)
          : 'transparent',
        opacity: disabled ? 0.55 : 1,
        transition: 'border-color 120ms, background-color 120ms',
        '&:hover': {
          borderColor: selected
            ? theme.palette.success.main
            : alpha(theme.palette.text.primary, 0.32),
          bgcolor: selected
            ? alpha(theme.palette.success.main, 0.12)
            : alpha(theme.palette.text.primary, 0.04),
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${theme.palette.info.main}`,
          outlineOffset: 2,
        },
      })}
    >
      <Box
        component="span"
        sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}
      >
        <Typography
          component="span"
          sx={{ fontWeight: 600, flexGrow: 1, minWidth: 0 }}
          noWrap
        >
          {title}
        </Typography>
        {value === undefined ? (
          <Skeleton width={72} />
        ) : (
          <Typography
            component="span"
            sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
          >
            {value}
          </Typography>
        )}
        {selected && (
          <CheckCircleIcon
            color="success"
            sx={{ fontSize: 18, alignSelf: 'center' }}
          />
        )}
      </Box>
      <Typography component="span" variant="caption" color="text.secondary">
        {detail}
      </Typography>
    </ButtonBase>
  )
}

/** A rotation target on the target button: Team rotation, its name, and its figure */
export function RotationTargetDisplay({ scope }: { scope: TeamRotationScope }) {
  const { t } = useTranslation('page_character_optimize')
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const rotation = useRotationTarget()
  const figure = rotation?.figures?.[scope]
  return (
    <Stack
      direction="row"
      divider={<Divider orientation="vertical" flexItem />}
      spacing={0.5}
    >
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <GroupsIcon />
        {!isMobile && <span>{t('rotationTarget.title', 'Team rotation')}</span>}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <SqBadge color="success" sx={{ whiteSpace: 'normal' }}>
          <strong>
            <RotationTargetName scope={scope} />
          </strong>
          {figure !== undefined && (
            <span> {formatRateFull(figure, rotation?.rotationTime)}</span>
          )}
        </SqBadge>
      </Box>
    </Stack>
  )
}
