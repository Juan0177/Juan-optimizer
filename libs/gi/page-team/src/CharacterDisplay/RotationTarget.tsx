import type {
  EvaluationSettings,
  MemberRotationTarget,
  TeamOptEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  memberRotationTarget,
  previewEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  teamOptMembers,
  withAttackStates,
  withStatesByHand,
} from '@genshin-optimizer/engine/team'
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
import { giTokens } from '@genshin-optimizer/gi/theme'
import { DataContext, OptTargetContext } from '@genshin-optimizer/gi/ui'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { forEachNodes } from '@genshin-optimizer/gi/wr'
import GroupsIcon from '@mui/icons-material/Groups'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Skeleton,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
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
import { useBuffsByHand } from '../Buffs/useBuffsByHand'
import { formatRateFull, formatShare } from '../TeamOptimize/format'
import {
  manualAttacksKey,
  playedKey,
  readStored,
  rotationIdOf,
  storageKey,
} from '../TeamOptimize/rotationStore'
import {
  focusSx,
  hairline,
  quickSx,
  selectedSx,
  tokens,
  type,
} from '../TeamOptimize/ui'
import type { AssumedFrom } from '../TeamOptimize/useAssumedRotation'
import { assumedFrom } from '../TeamOptimize/useAssumedRotation'
import { useTeamFigures } from '../TeamOptimize/useTeamFigures'
import { BuildFigure } from './Tabs/TabOptimize/Components/BuildFigure'
import { TargetLine } from './Tabs/TabOptimize/Components/TargetLine'
import { TeamOptimizeAdvice } from './Tabs/TabOptimize/Components/TeamOptimizeAdvice'

/** The rotation's DPS with the current builds: the team's and the member's own */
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
  /**
   * Why that target has nothing to optimize: the team has no rotation, or the member's own DPS
   * is chosen and none of its attacks are in it
   */
  issue: RotationTargetIssueKind | undefined
  /**
   * The team's written rotation was not set up by Team optimize yet (never played there, or its
   * Automatic ER never chosen): opening it once plays it, and the figures then change to its own
   */
  stale: boolean
  /**
   * What the member's figures have its buffs from: the team's rotation, the switches beside attacks
   * entered by hand, or the rotation assumed for a team without one (undefined: none can be played)
   */
  buffsFrom: 'rotation' | 'switches' | AssumedFrom | undefined
  /** With the current builds (undefined: being worked out, or nothing asked for them) */
  figures: RotationFigures | undefined
  /** The same with the buffs set by hand on the member's pages: what its target is worth */
  targetFigures: RotationFigures | undefined
  /** What `figures` were found with */
  settings: EvaluationSettings | undefined
  /** The member's rotation formulas, when the target is a rotation one (once worked out) */
  target: MemberRotationTarget | undefined
  /** The formulas now, worked out if they are not yet (for a run) */
  getTarget: () => MemberRotationTarget | undefined
  /** Has the figures worked out while the returned release is not called (a picker showing them) */
  request: () => () => void
}

export type RotationTargetIssueKind = 'noRotation' | 'noAttacks'

const RotationTargetContext = createContext<RotationTargetInfo | undefined>(
  undefined
)

/** The member's rotation target and figures (undefined outside a member page) */
export function useRotationTarget() {
  return useContext(RotationTargetContext)
}

/** The rotation's damage; `failed`: none to be had (it could not be worked out) */
interface Evaluated {
  evaluation: TeamOptEvaluation | undefined
  failed: boolean
}

/** The rotation's damage with the buffs set by hand for a member's pages (`plain`: without any) */
function useEvaluationByHand(
  teamId: string,
  who: string,
  byHand: ReturnType<typeof useBuffsByHand>,
  plain: Evaluated,
  settings: EvaluationSettings | undefined
): Evaluated {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [found, setFound] = useState<Evaluated & { who: string }>()
  useEffect(() => {
    if (!settings || !byHand.length) return undefined
    let cancelled = false
    previewEvaluation(
      database,
      teamId,
      gender,
      {
        ...settings,
        attacks: withStatesByHand(
          settings.attacks,
          byHand,
          teamOptMembers(database, teamId)
        ),
      },
      () => cancelled
    )
      .catch((error) => {
        console.error(error)
        return undefined
      })
      .then((evaluation) => {
        if (!cancelled) setFound({ who, evaluation, failed: !evaluation })
      })
    return () => {
      cancelled = true
    }
  }, [database, teamId, gender, who, byHand, settings])
  // (the one before, for the moment the first takes to work out)
  return byHand.length && found?.who === who ? found : plain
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
  } = useContext(TeamCharacterContext)
  const { teamData } = useContext(DataContext)
  const { optimizationTarget, statFilters } = useOptConfig(optConfigId) ?? {}
  const scope = teamRotationScope(optimizationTarget)
  const [requests, setRequests] = useState(0)
  const request = useCallback(() => {
    setRequests((n) => n + 1)
    return () => setRequests((n) => n - 1)
  }, [])
  const {
    teamOpt,
    hasRotation,
    rotationTime,
    timed,
    evaluation,
    evaluatedTime,
    settings,
    failed,
    attackStates,
  } = useTeamFigures(teamId, teamData, !!scope || requests > 0)
  const who = `${teamId}|${characterKey}`
  const byHand = useBuffsByHand(teamId, characterKey)
  const plain = useMemo(() => ({ evaluation, failed }), [evaluation, failed])
  const withByHand = useEvaluationByHand(teamId, who, byHand, plain, settings)
  const attacks = teamOpt.attacks[characterKey]?.length ?? 0
  const buffsFrom = timed
    ? 'rotation'
    : hasRotation
      ? 'switches'
      : assumedFrom(database, teamId)

  // The member's formulas for the team's data, rotation and its requirements as they are: any
  // change of them starts afresh (the team's data changes with every build and switch)
  const cache = useMemo(
    () => ({}) as { target?: MemberRotationTarget | null },
    [
      database,
      gender,
      teamId,
      characterKey,
      teamData,
      teamOpt,
      statFilters,
      attackStates,
      byHand,
    ]
  )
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
              teamOpt,
              attackStates,
              byHand.length
                ? {
                    attacks: withStatesByHand(
                      withAttackStates(teamOpt.attacks, attackStates),
                      byHand,
                      teamOptMembers(database, teamId)
                    ),
                  }
                : undefined
            ) ?? null
        } catch (e) {
          console.error(e)
        }
    }
    return cache.target ?? undefined
  }, [
    cache,
    hasRotation,
    database,
    teamId,
    gender,
    teamOpt,
    characterKey,
    attackStates,
    byHand,
  ])

  const rid = rotationIdOf(teamId)
  const stale =
    hasRotation &&
    !!readStored(database, storageKey(rid))?.trim() &&
    readStored(database, manualAttacksKey(rid)) !== '1' &&
    (teamOpt.energySource === undefined ||
      readStored(database, playedKey(rid)) === null)
  const issue: RotationTargetIssueKind | undefined = !scope
    ? undefined
    : !hasRotation
      ? 'noRotation'
      : scope === 'member' && !attacks
        ? 'noAttacks'
        : undefined
  // what was last worked out (kept while the next is: no flicker), for this member only
  const [shown, setShown] = useState<{
    who: string
    target?: MemberRotationTarget
  }>()
  const wanted = !!scope && !issue
  useEffect(() => {
    if (!wanted) return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        const target = getTarget()
        startTransition(() => setShown({ who, target }))
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [wanted, who, getTarget])
  const target = wanted && shown?.who === who ? shown.target : undefined
  // (none to be had, e.g. the rotation could not be worked out: shown as –, not as loading)
  const [figures, targetFigures] = useMemo(() => {
    const figuresOf = ({
      evaluation,
      failed,
    }: Evaluated): RotationFigures | undefined =>
      evaluation
        ? {
            team: evaluation.total / evaluatedTime,
            member: (evaluation.members[characterKey] ?? 0) / evaluatedTime,
          }
        : failed
          ? { team: Number.NaN, member: Number.NaN }
          : undefined
    return [figuresOf(plain), figuresOf(withByHand)]
  }, [plain, withByHand, evaluatedTime, characterKey])

  const value = useMemo(
    (): RotationTargetInfo => ({
      hasRotation,
      attacks,
      rotationTime,
      scope,
      issue,
      stale,
      buffsFrom,
      figures,
      targetFigures,
      settings,
      target,
      getTarget,
      request,
    }),
    [
      hasRotation,
      attacks,
      rotationTime,
      scope,
      issue,
      stale,
      buffsFrom,
      figures,
      targetFigures,
      settings,
      target,
      getTarget,
      request,
    ]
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
export function useMemberName() {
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

/** What a rotation target with nothing to optimize says ('' when it has something) */
export function useRotationIssueText() {
  const { t } = useTranslation('page_character_optimize')
  const name = useMemberName()
  const issue = useRotationTarget()?.issue
  if (issue === 'noRotation')
    return t('rotationTarget.noRotationIssue', {
      defaultValue:
        'The team has no rotation yet: write it on Team optimize to optimize {{name}} for it.',
      name,
    })
  if (issue === 'noAttacks')
    return t('rotationTarget.noAttacksIssue', {
      defaultValue:
        'None of {{name}}’s attacks are in the team’s rotation: choose Team DPS instead, or add them on Team optimize.',
      name,
    })
  return ''
}

const staleText = (t: TFunction) =>
  t(
    'rotationTarget.stale',
    'Team optimize has not set this team’s rotation up yet: open it once, and these figures will follow its own.'
  )

/** A rotation target with nothing to optimize, or not set up by Team optimize yet: the way there */
export function useRotationNote():
  | { severity: 'info' | 'warning'; text: string }
  | undefined {
  const { t } = useTranslation('page_character_optimize')
  const issue = useRotationIssueText()
  const stale = !!useRotationTarget()?.stale
  const text = issue || (stale ? staleText(t) : '')
  return text ? { severity: issue ? 'warning' : 'info', text } : undefined
}
export function RotationTargetIssue() {
  const note = useRotationNote()
  return note ? (
    <TeamOptimizeAdvice severity={note.severity}>
      {note.text}
    </TeamOptimizeAdvice>
  ) : null
}

/** A generated build's figure for the rotation target, and its change from the current build */
export function RotationBuildFigure({ value }: { value: number }) {
  const rotation = useRotationTarget()
  const scope = rotation?.scope
  const name = useRotationTargetName(scope)
  if (!rotation || !scope) return null
  const current = rotation.targetFigures?.[scope]
  const gain = current && current > 0 ? value / current - 1 : 0
  return (
    <BuildFigure
      name={name}
      value={formatRateFull(value, 1)}
      gain={current ? gain : undefined}
    />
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
  const { hasRotation, attacks, targetFigures: figures } = rotation
  const chosen = teamRotationScope(selected)
  return (
    <Box
      component="section"
      sx={{ border: hairline, borderRadius: tokens.radius.inset }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1,
          rowGap: 0.75,
          px: 1.25,
          py: 1,
        }}
      >
        <GroupsIcon sx={{ color: 'text.secondary' }} />
        <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
          <Typography
            component="h3"
            sx={{ fontSize: 13.5, fontWeight: 650, lineHeight: '18px' }}
          >
            {t('rotationTarget.title', 'Team rotation')}
          </Typography>
          <Typography sx={type.label}>
            {hasRotation
              ? t('rotationTarget.subtitle', {
                  defaultValue:
                    'Team optimize’s rotation: every hit with its timing and buffs, the rest of the team in their current builds.',
                })
              : t('rotationTarget.none', {
                  defaultValue:
                    'Write the team’s rotation on Team optimize to optimize {{name}} for it: every hit with its timing and buffs.',
                  name,
                })}
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to={`/teams/${teamId}/optimize`}
          size="small"
          variant="outlined"
          color="inherit"
          sx={{ flexShrink: 0 }}
        >
          {t('rotationTarget.openTeamOpt', 'Open Team optimize')}
        </Button>
      </Box>
      {hasRotation && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              sm: 'repeat(2, minmax(0, 1fr))',
            },
            gap: 1,
            px: 1.25,
            pb: 1.25,
          }}
        >
          <ChoiceTile
            title={t('rotationTarget.teamDps', 'Team DPS')}
            value={figures && formatRateFull(figures.team, 1)}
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
            value={attacks ? figures && formatRateFull(figures.member, 1) : '–'}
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
          {rotation.stale && (
            <Typography
              variant="caption"
              color="info.light"
              sx={{ gridColumn: '1 / -1' }}
            >
              {staleText(t)}
            </Typography>
          )}
        </Box>
      )}
    </Box>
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
        ...quickSx,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 0.25,
        px: 1.5,
        py: 1.25,
        minWidth: 0,
        textAlign: 'left',
        borderRadius: tokens.radius.control,
        ...(selected
          ? selectedSx(theme)
          : {
              bgcolor: alpha(giTokens.parchment, 0.03),
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
              '&:hover': { bgcolor: alpha(giTokens.parchment, 0.07) },
            }),
        opacity: disabled ? 0.55 : 1,
        ...focusSx,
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
      </Box>
      <Typography component="span" variant="caption" color="text.secondary">
        {detail}
      </Typography>
    </ButtonBase>
  )
}

/** A rotation target on the target button: Team rotation, its name, and its figure */
export function RotationTargetDisplay({
  scope,
  noFigure,
}: {
  scope: TeamRotationScope
  /** (its figure stands beside the button) */
  noFigure?: boolean
}) {
  const { t } = useTranslation('page_character_optimize')
  const rotation = useRotationTarget()
  const issue = !!rotation?.issue
  const figure =
    issue || noFigure ? undefined : rotation?.targetFigures?.[scope]
  return (
    <TargetLine
      icon={<GroupsIcon />}
      color={issue ? 'warning' : undefined}
      from={t('rotationTarget.title', 'Team rotation')}
    >
      <RotationTargetName scope={scope} />
      {figure !== undefined && <> {formatRateFull(figure, 1)}</>}
    </TargetLine>
  )
}
