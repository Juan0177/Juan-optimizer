import {
  BootstrapTooltip,
  InfoTooltipInline,
} from '@genshin-optimizer/common/ui'
import type {
  KqmBuild,
  KqmCatchUp,
  KqmOption,
  KqmRanking,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  compareTeamKqm,
  kqmBuildWorkers,
  kqmLockedWeapons,
  kqmSetsId,
  kqmWeaponData,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon, TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { preloadNamespaces } from '@genshin-optimizer/gi/i18n'
import { KQM_SUBSTAT_ROLLS } from '@genshin-optimizer/gi/solver'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  bentoTileSx,
  CharacterName,
  GcwebBuildButton,
  genInputFromKqm,
  quickTooltipProps,
  statName,
  WeaponName,
  weaponSheetNs,
} from '@genshin-optimizer/gi/ui'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import UndoIcon from '@mui/icons-material/Undo'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Collapse,
  LinearProgress,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { startTransition, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PassiveTag, useCountedPassives } from './CountedPassives'
import {
  formatGain,
  formatRate,
  formatRateFull,
  localizeDecimal,
} from './format'
import { artifactStatValue, KqmBuildView, SetLines } from './KqmBuildView'
import { MemberAvatar } from './MemberAvatar'
import { DrawnCheck, ease, finePointer, pressSx, workingSx } from './motion'
import { WeaponDetails, WeaponThumb } from './TeamOptResults'
import {
  capsLabelSx,
  focusSx,
  hairline,
  numSx,
  quickSx,
  tokens,
  type,
} from './ui'
import { type KqmRotation, kqmBackgroundReplayOf } from './useKqmRun'

const cache = new WeakMap<KqmResult, Map<string, KqmResult>>()
const choices = new WeakMap<
  KqmResult,
  Partial<Record<CharacterKey, Pick<KqmBuild, 'weapon' | 'sets'>>>
>()
const weaponId = (build: Pick<KqmBuild, 'weapon'>) =>
  `${build.weapon.key}@${build.weapon.refinement}`
const choiceId = (ck: CharacterKey, build: Pick<KqmBuild, 'weapon' | 'sets'>) =>
  `${ck}|${weaponId(build)}|${kqmSetsId(build.sets)}`

/**
 * Sets a run's picks as if made in the inspectors (a member without one: the run's own). An
 * inspector reads them when it opens: give it a new key to apply them to one already open.
 */
export function setKqmPicks(
  result: KqmResult,
  picks: Partial<Record<CharacterKey, Pick<KqmBuild, 'weapon' | 'sets'>>>
) {
  choices.set(result, picks)
}

/** Both lists hold the opposite selection fixed; only this member's main stats/rolls are searched. */
export function KqmCompare({
  teamId,
  runSettings,
  result,
  characterKey,
  rotationTime,
  disabled = false,
  base: baseProp,
  onView,
  rotation,
  headingLevel = 3,
}: {
  teamId: string
  runSettings: TeamOpt
  result: KqmResult
  characterKey: CharacterKey
  rotationTime?: number
  disabled?: boolean
  /**
   * The team with the other members' picks (from their inspectors): this member's options are
   * compared on top of it, so picks for several members add up
   */
  base?: KqmResult
  /** The team as it plays with the equipment picked (undefined: the run's own builds) */
  onView?: (view: KqmResult | undefined) => void
  /**
   * The rotation the picks are played with (KQM Compare's team B: its own), kept the same while
   * shown; absent: the team's written one
   */
  rotation?: KqmRotation
  /** The level of its member's heading (default: 3) */
  headingLevel?: 3 | 4 | 5 | 6
}) {
  // (charNames_gen: the character's name in the gc-web build's name)
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const original = result.builds[characterKey]!
  const [choice, setChoice] = useState<Pick<KqmBuild, 'weapon' | 'sets'>>(
    () => choices.get(result)?.[characterKey] ?? original
  )
  // the team this member's options are compared on: as it was when this inspector opened (the
  // other members' picks), not followed while picking here
  const [base] = useState(() => baseProp ?? result)
  // every member at the run's own equipment: the run itself, exactly
  const allOriginal = Object.entries({
    ...choices.get(result),
    [characterKey]: choice,
  }).every(
    ([ck, c]) =>
      !c ||
      choiceId(ck as CharacterKey, c) ===
        choiceId(ck as CharacterKey, result.builds[ck as CharacterKey]!)
  )
  const [view, setView] = useState(base)
  const key = choiceId(characterKey, choice)
  // what is still being worked out for the pick: the team's figures, then this member's rankings
  // (from the start when the pick opened with is not worked out yet: the page keeps the
  // figures it shows until it is)
  const [pending, setPending] = useState<'figures' | 'rankings' | undefined>(
    () =>
      !disabled &&
      !allOriginal &&
      !cache.get(base)?.has(key) &&
      !(base === result && key === choiceId(characterKey, original))
        ? 'figures'
        : undefined
  )
  const busy = !!pending
  // the rankings last shown: kept while the pick's are worked out (the list stays where it is)
  const [listed, setListed] = useState<KqmRanking>()
  const [error, setError] = useState('')
  // the page's figures follow the picks (back to the run's when every pick is the original);
  // while a pick's team is worked out, they stay as they are
  useEffect(() => {
    if (pending === 'figures') return
    onView?.(view !== result ? view : undefined)
  }, [view, result, onView, pending])
  useEffect(() => {
    if (disabled) return
    let cancelled = false
    const show = (next: KqmResult) => {
      setView(next)
      const ranked = next.rankings[characterKey]
      if (ranked) setListed(ranked)
    }
    if (allOriginal) {
      show(result)
      setPending(undefined)
      setError('')
      return
    }
    const saved = cache.get(base) ?? new Map<string, KqmResult>()
    cache.set(base, saved)
    if (base === result) saved.set(choiceId(characterKey, original), result)
    const hit = saved.get(key)
    setError('')
    if (hit) {
      show(hit)
      setPending(undefined)
      return
    }
    setPending('figures')
    const player = kqmBackgroundReplayOf(
      database,
      gender,
      i18n,
      teamId,
      runSettings,
      // (team B's own rotation, what it sets: the rest from the team's written one)
      rotation && {
        ...(rotation.text !== undefined && { text: rotation.text }),
        ...(rotation.opener !== undefined && { opener: rotation.opener }),
        ...(rotation.timing !== undefined && { timing: rotation.timing }),
      }
    )
    compareTeamKqm({
      builders: kqmBuildWorkers,
      database,
      teamId,
      gender,
      teamOpt: runSettings,
      result: base,
      characterKey,
      ...choice,
      // (played again with the picked gear: what its effects change for the whole team)
      replay: player?.replay,
      isCancelled: () => cancelled,
      // (the figures as soon as the pick's build is found; the rankings after)
      onPreview: (preview) => {
        if (cancelled) return
        setView(preview)
        setPending('rankings')
      },
    })
      .then((next) => {
        if (cancelled || !next) return
        saved.set(key, next)
        show(next)
      })
      .catch((reason) => {
        if (!cancelled) setError(String(reason?.message ?? reason))
      })
      .finally(() => {
        player?.close()
        if (!cancelled) setPending(undefined)
      })
    return () => {
      cancelled = true
      player?.close()
    }
  }, [
    database,
    teamId,
    gender,
    runSettings,
    result,
    base,
    characterKey,
    original,
    key,
    choice,
    disabled,
    allOriginal,
    i18n,
    rotation,
  ])
  // (a team with other members' picks ranks this member's options once compared on it; while a
  // pick's are worked out, the ones shown before)
  const ranking =
    view.rankings[characterKey] ?? listed ?? result.rankings[characterKey]
  const build = view.builds[characterKey]!
  // the rows' tooltips (passives, set bonuses) have their texts before the first hover: no
  // placeholder while they load
  useEffect(
    () =>
      preloadNamespaces([
        'weaponNames_gen',
        'artifactNames_gen',
        'sheet',
        ...(ranking?.weapons ?? []).map((o) => weaponSheetNs(o.weapon.key)),
        ...(ranking?.sets ?? []).flatMap((o) =>
          Object.keys(o.sets).map((k) => `artifact_${k}_gen`)
        ),
      ]),
    [ranking]
  )
  const countedPassives = useCountedPassives(
    teamId,
    runSettings,
    result,
    characterKey
  )
  if (!ranking) return null
  // (a pick while another is worked out replaces it)
  const choose = (next: Pick<KqmBuild, 'weapon' | 'sets'>) => {
    if (disabled || choiceId(characterKey, next) === key) return
    choices.set(result, { ...choices.get(result), [characterKey]: next })
    // (the rankings and build follow as a transition: the tap paints at once)
    startTransition(() => setChoice(next))
  }
  const changed = key !== choiceId(characterKey, original)
  const setOptions = [...ranking.sets]
  if (!setOptions.some((o) => kqmSetsId(o.sets) === kqmSetsId(choice.sets)))
    setOptions.unshift({ ...build, sets: choice.sets, total: 0, unmet: false })
  const weaponOptions = [...ranking.weapons]
  if (!weaponOptions.some((o) => weaponId(o) === weaponId(choice)))
    weaponOptions.unshift({
      ...build,
      weapon: choice.weapon,
      total: 0,
      unmet: false,
    })
  const er = view.energyRecharge[characterKey]
  // (a pick's rankings are a full search's: only the quick run's own leave options out)
  const screenedOut = (view.rankings[characterKey] ? view : result)
    .screenedOut?.[characterKey]
  // (locked to several, the select picks among them: only to one, there is no other)
  const locked = kqmLockedWeapons(characterKey, runSettings.kqm)?.length === 1
  const lockedLine = t('teamOpt.kqm.weaponLocked', 'Weapon locked')
  const selectSx = compactFieldSx
  const equipment = (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <TextField
        select
        size="small"
        label={t('teamOpt.kqm.weaponLabel', 'Weapon')}
        value={weaponId(choice)}
        disabled={disabled || locked}
        helperText={locked ? lockedLine : undefined}
        sx={selectSx}
        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 380 } } } }}
        onChange={(e) => {
          const option = weaponOptions.find(
            (o) => weaponId(o) === e.target.value
          )
          if (option) choose({ weapon: option.weapon, sets: choice.sets })
        }}
      >
        {weaponOptions.map((o) => (
          <MenuItem key={weaponId(o)} value={weaponId(o)}>
            <Box
              component="span"
              sx={{ color: 'text.secondary', mr: 0.75, ...numSx }}
            >
              R{o.weapon.refinement}
            </Box>
            <WeaponName weaponKey={o.weapon.key} />
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        size="small"
        label={t('teamOpt.kqm.setLabel', 'Artifact set')}
        value={kqmSetsId(choice.sets)}
        disabled={disabled}
        sx={selectSx}
        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 380 } } } }}
        onChange={(e) => {
          const option = setOptions.find(
            (o) => kqmSetsId(o.sets) === e.target.value
          )
          if (option) choose({ weapon: choice.weapon, sets: option.sets })
        }}
      >
        {setOptions.map((o) => (
          <MenuItem key={kqmSetsId(o.sets)} value={kqmSetsId(o.sets)}>
            <SetLines sets={o.sets} />
          </MenuItem>
        ))}
      </TextField>
    </Box>
  )
  const shortfalls = view.after.shortfalls?.[characterKey] ?? []
  const erMet = !!er && er.value + 1e-6 >= er.minimum
  const teammatesEr = changed
    ? (Object.keys(view.energyRecharge) as CharacterKey[]).flatMap((ck) => {
        const now = view.energyRecharge[ck]
        const before = base.energyRecharge[ck]
        return ck !== characterKey &&
          now &&
          before &&
          Math.abs(now.minimum - before.minimum) >= 0.05
          ? [{ ck, from: before.minimum, to: now.minimum }]
          : []
      })
    : []
  return (
    <Box
      component="section"
      aria-label={t('teamOpt.kqm.compareEquipment', 'Compare equipment')}
      sx={{ scrollMarginTop: 88 }}
    >
      {error && (
        <Box
          role="alert"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            mb: 1.5,
            fontSize: 13,
            color: 'error.main',
          }}
        >
          <ErrorOutlineIcon sx={{ fontSize: 16 }} />
          {error}
        </Box>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          alignItems: 'start',
          containerType: 'inline-size',
          // (the build beside its rankings, the weapons over the sets; side by side only when
          // very wide; all in one column on a phone)
          '@container (min-width: 760px)': {
            gridTemplateColumns: 'minmax(280px, 0.75fr) minmax(0, 1.6fr)',
          },
          '@container (min-width: 1900px)': {
            gridTemplateColumns: 'minmax(300px, 0.8fr) minmax(0, 2fr)',
          },
        }}
      >
        {/* the inspector: this member's build with the chosen weapon and set */}
        <Box
          className="kqm-build"
          sx={{
            ...bentoTileSx,
            p: { xs: 1.5, sm: 2 },
            minWidth: 0,
            // (dimmed until the pick's build is found)
            opacity: pending === 'figures' ? 0.6 : 1,
            transition: 'opacity .18s',
          }}
        >
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.75 }}
          >
            <MemberAvatar characterKey={characterKey} size={40} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component={`h${headingLevel}`} noWrap sx={type.title}>
                <CharacterName characterKey={characterKey} gender={gender} />
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'baseline',
                  flexWrap: 'wrap',
                  columnGap: 0.75,
                }}
              >
                <Typography sx={type.stat}>
                  {formatRateFull(
                    view.after.total,
                    rotationTime,
                    i18n?.language
                  )}
                </Typography>
                <Typography sx={{ ...type.label, fontSize: 12 }}>
                  {rotationTime
                    ? t('teamOpt.kqm.teamDps', 'team DPS')
                    : t('teamOpt.kqm.teamDmg', 'team DMG')}
                </Typography>
                {changed && (
                  <Typography
                    sx={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      ...numSx,
                      color:
                        view.after.total >= result.after.total
                          ? 'success.main'
                          : 'text.secondary',
                    }}
                  >
                    {formatGain(
                      view.after.total / result.after.total - 1,
                      i18n?.language
                    )}
                  </Typography>
                )}
              </Box>
            </Box>
            {changed && (
              <Button
                size="small"
                variant="text"
                color="inherit"
                disabled={disabled}
                startIcon={<UndoIcon sx={{ fontSize: 16 }} />}
                onClick={() => choose(original)}
                sx={{ color: 'text.secondary', ...quickSx }}
              >
                {t('teamOpt.kqm.resetShort', 'Reset')}
              </Button>
            )}
          </Box>
          <KqmBuildView
            characterKey={characterKey}
            build={build}
            equipment={equipment}
          />
          {/* juanlab: the 5 artifacts of this build (the one shown, picks included) for gc-web.
              No `scales`: the run keeps no record of what the damage reads, so the used
              substats are judged from the build (genInputFromKqm) */}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1.5 }}>
            <GcwebBuildButton
              input={() => genInputFromKqm(build, {})}
              characterKey={characterKey}
              gender={gender}
              name={`KQM ${t(`charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`)}`}
            />
          </Box>
          {er && (
            <Tooltip
              arrow
              title={t('teamOpt.kqm.erResult', {
                defaultValue: 'ER {{value}}% / {{minimum}}% required',
                value: +er.value.toFixed(1),
                minimum: +er.minimum.toFixed(1),
              })}
            >
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 1,
                  mt: 1.5,
                  pt: 1.25,
                  borderTop: hairline,
                  cursor: 'help',
                  color: erMet ? 'success.main' : 'warning.main',
                }}
              >
                <Typography
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  {erMet ? (
                    <CheckCircleOutlineIcon sx={{ fontSize: 16 }} />
                  ) : (
                    <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
                  )}
                  {t('teamOpt.kqm.erCheck', 'ER check')}
                </Typography>
                <Typography sx={{ fontSize: 13.5, fontWeight: 600, ...numSx }}>
                  {localizeDecimal(er.value.toFixed(1), i18n?.language)}%
                  <Box
                    component="span"
                    sx={{ color: 'text.secondary', fontWeight: 500 }}
                  >
                    {' / '}
                    {localizeDecimal(er.minimum.toFixed(1), i18n?.language)}%
                  </Box>
                </Typography>
              </Box>
            </Tooltip>
          )}
          {!!teammatesEr.length && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.kqm.teammatesErHelp',
                'The Energy Recharge the teammates need with this pick, and before it: its energy (Favonius particles, a weapon’s or set’s energy) changes theirs, and their artifacts are searched again'
              )}
            >
              <Box
                sx={{
                  mt: 1,
                  cursor: 'help',
                  width: 'fit-content',
                  maxWidth: '100%',
                }}
              >
                <Typography
                  sx={{
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: 'text.secondary',
                  }}
                >
                  {t('teamOpt.kqm.teammatesEr', 'Teammates’ ER required')}
                </Typography>
                {teammatesEr.map(({ ck, from, to }) => (
                  <Box
                    key={ck}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 1,
                      color: 'text.secondary',
                      fontSize: 12.5,
                      lineHeight: 1.7,
                    }}
                  >
                    <Box component="span" sx={{ minWidth: 0 }}>
                      <CharacterName characterKey={ck} gender={gender} />
                    </Box>
                    <Box component="span" sx={{ ...numSx, flexShrink: 0 }}>
                      {from.toFixed(1)}% →{' '}
                      <Box
                        component="span"
                        sx={{
                          fontWeight: 600,
                          color: to < from ? 'success.main' : 'warning.main',
                        }}
                      >
                        {to.toFixed(1)}%
                      </Box>
                    </Box>
                  </Box>
                ))}
              </Box>
            </Tooltip>
          )}
          {!!shortfalls.length && (
            <Tooltip
              arrow
              title={shortfalls
                .map(
                  (s) =>
                    `${statName(s.path.at(-1) ?? '')}: ${artifactStatValue(s.path.at(-1) ?? '', s.value)} / ${artifactStatValue(s.path.at(-1) ?? '', s.min)}`
                )
                .join(' · ')}
            >
              <Typography
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  color: 'warning.main',
                  fontSize: 12.5,
                  mt: 1,
                  cursor: 'help',
                }}
              >
                <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
                {t('teamOpt.kqm.requirementsUnmet', 'Requirements unmet')}
              </Typography>
            </Tooltip>
          )}
        </Box>
        {/* the rankings: each row is the team with that weapon (or set) on this member */}
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            alignItems: 'start',
            minWidth: 0,
            '@container (min-width: 1900px)': {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          {([0, 1] as const).map((kind) => {
            const options = kind === 0 ? ranking.weapons : ranking.sets
            const title =
              kind === 0
                ? t('teamOpt.kqm.rankWeapons', 'Weapons')
                : t('teamOpt.kqm.rankSets', 'Artifact sets')
            return (
              <Box
                key={kind}
                component="section"
                aria-label={title}
                aria-busy={busy}
                sx={{ ...bentoTileSx, p: { xs: 1.25, sm: 1.5 }, minWidth: 0 }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    minHeight: 32,
                    px: 0.5,
                    mb: 0.5,
                  }}
                >
                  <Typography component="h4" sx={capsLabelSx}>
                    {title}
                  </Typography>
                  {kind === 0 && (
                    <InfoTooltipInline
                      title={t(
                        'teamOpt.kqm.linkedCompareTip',
                        'Choose a set to re-rank weapons, or a weapon to re-rank sets. Main stats and substats are optimized again. Teammates keep the builds from this run.'
                      )}
                    />
                  )}
                  <Box sx={{ flex: 1 }} />
                  <CopyRankingButton
                    options={options}
                    kind={kind === 0 ? 'weapons' : 'sets'}
                    rotationTime={rotationTime}
                  />
                </Box>
                {/* (a thin line while the rankings update; its space is always kept) */}
                <Box sx={{ height: 2, mb: 0.5 }}>
                  {busy && (
                    <LinearProgress
                      aria-label={t(
                        'teamOpt.kqm.updatingRankings',
                        'Updating rankings'
                      )}
                      sx={{ height: 2, borderRadius: 1 }}
                    />
                  )}
                </Box>
                <Box
                  sx={{
                    // (the rankings shown before, until the pick's: still to pick from, a light
                    // passing over them while the pick's are worked out)
                    borderRadius: '12px',
                    opacity: busy ? 0.85 : 1,
                    transition: 'opacity .18s',
                    ...(busy && workingSx),
                  }}
                >
                  <RankList
                    options={options}
                    rotationTime={rotationTime}
                    selected={(o) =>
                      kind === 0
                        ? weaponId(o) === weaponId(choice)
                        : kqmSetsId(o.sets) === kqmSetsId(choice.sets)
                    }
                    onSelect={(o) =>
                      choose(
                        kind === 0
                          ? { weapon: o.weapon, sets: choice.sets }
                          : { weapon: choice.weapon, sets: o.sets }
                      )
                    }
                    disabled={disabled}
                    label={(o) =>
                      kind === 0 ? (
                        <WeaponLabel
                          weapon={kqmWeaponData(o.weapon, characterKey)}
                          passive={
                            <PassiveTag
                              passives={countedPassives(o.weapon.key)}
                            />
                          }
                        />
                      ) : (
                        <SetLines sets={o.sets} tooltipPlacement="left" />
                      )
                    }
                  />
                  {locked && kind === 0 && (
                    <Typography
                      sx={{ ...type.label, fontWeight: 400, mt: 1, px: 1 }}
                    >
                      {t(
                        'teamOpt.kqm.weaponLockedRanking',
                        'Weapon locked in Choose weapons: no other is tried for this member.'
                      )}
                    </Typography>
                  )}
                  <ScreenedOut
                    keys={
                      kind === 0
                        ? (screenedOut?.weapons ?? []).map((w) => w.key)
                        : (screenedOut?.sets ?? [])
                    }
                    kind={kind === 0 ? 'weapons' : 'sets'}
                  />
                </Box>
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}

/** A ranked weapon: its icon and name, its details (stats, passive) on hover */
export function WeaponLabel({
  weapon,
  passive,
}: {
  weapon: ICachedWeapon
  passive?: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        minWidth: 0,
        maxWidth: '100%',
        verticalAlign: 'middle',
      }}
    >
      <BootstrapTooltip
        // (beside the list, not over it: the other rows stay readable)
        placement="left"
        disableInteractive
        title={<WeaponDetails weapon={weapon} />}
        {...quickTooltipProps}
      >
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 1,
            minWidth: 0,
            maxWidth: '100%',
            verticalAlign: 'middle',
          }}
        >
          <Box
            sx={{
              transform: 'scale(0.7)',
              transformOrigin: 'left center',
              width: 32,
              height: 32,
              flexShrink: 0,
            }}
          >
            <WeaponThumb weapon={weapon} highlight={false} />
          </Box>
          <Typography sx={{ fontSize: 13.5, lineHeight: 1.4 }}>
            <WeaponName weaponKey={weapon.key} />
          </Typography>
        </Box>
      </BootstrapTooltip>
      {passive}
    </Box>
  )
}

/** A substat's short name in the "+N stat" detail (English; `teamOpt.kqm.short.*` in the site's language) */
const shortStat: Record<string, string> = {
  critRate_: 'CR',
  critDMG_: 'CD',
  enerRech_: 'ER',
  eleMas: 'EM',
  atk_: 'ATK',
  atk: 'ATK',
  hp_: 'HP',
  hp: 'HP',
  def_: 'DEF',
  def: 'DEF',
}
/** A translation: its key, its English text, the values it takes */
type Translate = (
  key: string,
  english: string,
  values?: Record<string, unknown>
) => string

/** How far an option is behind the ranking's best, in substat rolls: one line */
export function behindText(
  tr: Translate,
  gap: KqmCatchUp | undefined,
  rank: number
): string {
  if (rank === 0) return tr('teamOpt.kqm.best', 'Best')
  if (!gap) return '—'
  if (gap.status === 'tied') return tr('teamOpt.kqm.tie', 'Tie')
  if (gap.status === 'limit')
    return tr('teamOpt.kqm.outOfReach', 'Out of reach')
  return tr('teamOpt.kqm.rollsBehind', '{{count}} rolls behind', {
    count: Number((Math.ceil(gap.count * 10) / 10).toFixed(1)),
  })
}

function Behind({ gap, rank }: { gap?: KqmCatchUp; rank: number }) {
  const { t } = useTranslation('page_team')
  const text = behindText(
    (key, english, values) =>
      t(key, { defaultValue: english, ...values }) as string,
    gap,
    rank
  )
  const quiet = (
    <Typography
      sx={{
        fontSize: 12.5,
        color: rank === 0 ? 'text.secondary' : 'text.disabled',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </Typography>
  )
  if (rank === 0 || !gap) return quiet
  const detail = Object.entries(gap.rolls)
    .filter(([, n]) => n > 1e-5)
    .map(
      ([key, n]) =>
        `+${artifactStatValue(key, n * KQM_SUBSTAT_ROLLS[key as keyof typeof KQM_SUBSTAT_ROLLS])} ${shortStat[key] ? t(`teamOpt.kqm.short.${key}`, shortStat[key]) : statName(key)}`
    )
    .join(' · ')
  return (
    <Tooltip
      arrow
      title={
        <Box sx={{ maxWidth: 280 }}>
          {gap.status === 'limit'
            ? t(
                'teamOpt.kqm.outOfReachTip',
                'Even with the most rolls each substat can take, it does not match #1.'
              )
            : gap.status === 'tied'
              ? t('teamOpt.kqm.tieTip', 'As good as #1.')
              : t('teamOpt.kqm.matchBest', 'Matches #1 with')}
          {gap.status === 'matched' && detail && (
            <Box sx={{ mt: 0.25, fontWeight: 600, ...numSx }}>{detail}</Box>
          )}
          <Box sx={{ mt: 0.75, color: 'text.secondary' }}>
            {t(
              'teamOpt.kqm.behindTipStandard',
              'Substat rolls added to this build, each worth one of its artifact standard’s rolls; same teammates. ER requirements and per-substat caps still apply.'
            )}
          </Box>
        </Box>
      }
    >
      <Typography
        sx={{
          cursor: 'help',
          fontSize: 13,
          fontWeight: gap.status === 'matched' ? 600 : 500,
          color: gap.status === 'matched' ? 'text.primary' : 'text.secondary',
          whiteSpace: 'nowrap',
          ...numSx,
        }}
      >
        {text}
      </Typography>
    </Tooltip>
  )
}

/** A ranked option as the rankings show it (KQM's, or Team optimize's from the inventory) */
export type RankOption = Pick<
  KqmOption,
  'weapon' | 'sets' | 'total' | 'unmet' | 'behind' | 'shortfalls' | 'takenFrom'
>

/** Copies a ranking as a Markdown table (Discord, sheets, docs) */
export function CopyRankingButton<O extends RankOption>({
  options,
  kind,
  rotationTime,
  detail,
}: {
  options: O[]
  kind: 'weapons' | 'sets'
  rotationTime?: number
  /** What tells a row from others of the same equipment, after its name */
  detail?: (option: O) => string | undefined
}) {
  const { t, i18n } = useTranslation([
    'page_team',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  const best = options.find((o) => !o.unmet)?.total ?? options[0]?.total ?? 0
  const copy = () => {
    const name = (o: RankOption) =>
      kind === 'weapons'
        ? `${i18n.t(`weaponNames_gen:${o.weapon.key}`)} R${o.weapon.refinement}`
        : Object.entries(o.sets).length
          ? Object.entries(o.sets)
              .map(
                ([k, n]) =>
                  `${t('teamOpt.kqm.copyPieces', { defaultValue: '{{n}}pc', n })} ${i18n.t(`artifactNames_gen:${k}`)}`
              )
              .join(' + ')
          : t('teamOpt.kqm.noSetBonus', 'No set bonus')
    const head = [
      '#',
      kind === 'weapons'
        ? t('teamOpt.kqm.weaponLabel', 'Weapon')
        : t('teamOpt.kqm.setLabel', 'Artifact set'),
      rotationTime
        ? t('teamOpt.kqm.teamDpsHeader', 'Team DPS')
        : t('teamOpt.kqm.teamDmgHeader', 'Team DMG'),
      '%',
      t('page_team:teamOpt.kqm.vsBestHeader', 'vs best'),
    ]
    const nameOf = (o: O) => [name(o), detail?.(o)].filter(Boolean).join(': ')
    const rows = options.map((o, i) => [
      String(i + 1),
      nameOf(o) + (o.unmet ? ' ⚠' : ''),
      formatRate(o.total, rotationTime, true),
      best
        ? `${((o.total / best) * 100).toLocaleString(i18n?.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
        : '',
      o.unmet
        ? ''
        : behindText(
            (key, english, values) =>
              t(`page_team:${key}`, {
                defaultValue: english,
                ...values,
              }) as string,
            o.behind,
            i
          ),
    ])
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`
    const text = [
      line(head),
      line(head.map(() => '---')),
      ...rows.map(line),
    ].join('\n')
    const done = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    }
    // (a selected textarea when the Clipboard API is missing or refused)
    const fallback = () => {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      if (ok) done()
    }
    if (navigator.clipboard?.writeText)
      navigator.clipboard.writeText(text).then(done, fallback)
    else fallback()
  }
  return (
    <Button
      size="small"
      variant="text"
      color="inherit"
      onClick={copy}
      aria-label={t('teamOpt.kqm.copyRanking', 'Copy as a table')}
      startIcon={
        copied ? (
          <DrawnCheck size={17} color={theme.palette.success.main} />
        ) : (
          <ContentCopyIcon sx={{ fontSize: 16 }} />
        )
      }
      sx={{
        minWidth: 0,
        whiteSpace: 'nowrap',
        color: copied ? 'success.main' : 'text.secondary',
        ...quickSx,
        ...pressSx,
        ...focusSx,
        '&:hover': { color: copied ? 'success.main' : 'text.primary' },
        '& .MuiButton-startIcon': { mr: { xs: 0, sm: 0.75 }, ml: 0 },
      }}
    >
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
        {copied
          ? t('teamOpt.kqm.copied', 'Copied')
          : t('teamOpt.kqm.copyRanking', 'Copy as a table')}
      </Box>
    </Button>
  )
}

/** The first rows shown; the rest open below them */
const FIRST_ROWS = 8

/** What switching to an option changes, against the one picked ("Picked" on that one) */
function SwitchChange({ picked, change }: { picked: boolean; change: number }) {
  const { t } = useTranslation('page_team')
  const flat = Math.abs(change) < 0.0005
  return (
    <Typography
      sx={(theme) => ({
        fontSize: 13,
        fontWeight: picked || change > 0 ? 600 : 500,
        whiteSpace: 'nowrap',
        color: picked
          ? 'text.secondary'
          : flat
            ? 'text.disabled'
            : change > 0
              ? theme.palette.success.light
              : 'text.secondary',
        ...numSx,
      })}
    >
      {picked
        ? t('teamOpt.kqm.picked', 'Picked')
        : flat
          ? '±0%'
          : `${change > 0 ? '+' : '−'}${Math.abs(change * 100).toFixed(1)}%`}
    </Typography>
  )
}

export function RankList<O extends RankOption>({
  options,
  rotationTime,
  label,
  selected,
  onSelect,
  disabled,
  preview,
  rowKey = (option) => `${weaponId(option)}|${kqmSetsId(option.sets)}`,
}: {
  options: O[]
  rotationTime?: number
  /** Tells rows apart (default: their weapon and sets) */
  rowKey?: (option: O) => string
  label: (option: O) => ReactNode
  selected: (option: O) => boolean
  onSelect: (option: O) => void
  disabled: boolean
  /** A control at a row's end, beside it rather than in it (a row is the button that picks it) */
  preview?: (option: O) => ReactNode
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const [expanded, setExpanded] = useState(false)
  const best = options.find((o) => !o.unmet)?.total ?? options[0]?.total ?? 0
  // the bars' zero: a little under the lowest option (from 0, options within a few percent of
  // each other would all look full)
  const lowest = Math.min(
    1,
    ...options.map((o) => (best > 0 ? o.total / best : 1)).filter((r) => r > 0)
  )
  const floor = Math.max(
    0,
    Math.min(0.9, lowest - Math.max(0.03, (1 - lowest) * 0.25))
  )
  // what switching changes: against the option picked now (none picked in the list, as "Best of
  // any set": the run's own, its first)
  const pickedIndex = Math.max(0, options.findIndex(selected))
  const pickedTotal = options[pickedIndex]?.total ?? best
  // rank, equipment, its bar with the team's damage at its end, the change from the pick; a
  // narrow list (a phone, a column beside others): the bar on its own line under the name
  const columns = '24px minmax(0, 1fr) 72px'
  const wide = '@container (min-width: 600px)'
  const wideColumns = '28px minmax(0, 1fr) minmax(220px, 1fr) 84px'
  const row = (option: O, i: number) => {
    const active = selected(option)
    const ratio = best > 0 ? option.total / best : 0
    // (how close it comes to #1, on the list's scale: the bar's length)
    const fill = Math.max(
      0.05,
      Math.min(1, ratio > floor ? (ratio - floor) / (1 - floor) : 0)
    )
    const tone = option.unmet ? 'unmet' : i === 0 ? 'best' : 'rest'
    const key = rowKey(option)
    const extra = preview?.(option)
    const button = (
      <ButtonBase
        key={key}
        aria-pressed={active}
        disabled={disabled}
        onClick={() => onSelect(option)}
        sx={(theme) => ({
          display: 'grid',
          gridTemplateColumns: columns,
          [wide]: { gridTemplateColumns: wideColumns },
          alignItems: 'center',
          columnGap: 1.25,
          rowGap: 0.75,
          px: 1.25,
          // (room for the control at its end)
          pr: extra ? 5.5 : 1.25,
          py: 1,
          minHeight: 56,
          width: '100%',
          textAlign: 'left',
          borderRadius: '12px',
          // (a hairline between rows; the selected row's ring replaces it)
          boxShadow: i > 0 ? `inset 0 1px 0 ${tokens.hairline}` : 'none',
          ...quickSx,
          ...(active && {
            bgcolor: alpha(giTokens.parchment, 0.06),
            boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.32)}`,
          }),
          '&:hover': {
            bgcolor: alpha(giTokens.parchment, active ? 0.08 : 0.035),
          },
          '&:hover .rank-bar': { filter: 'brightness(1.25)' },
          '&:active:not(.Mui-disabled)': { transform: 'scale(.99)' },
          '& img': { transition: `transform .3s ${ease.spring}` },
          [finePointer]: {
            '&:hover img:first-of-type': { transform: 'scale(1.06)' },
          },
          '&.Mui-focusVisible': {
            outline: `2px solid ${alpha(theme.palette.text.primary, 0.8)}`,
            outlineOffset: -2,
          },
        })}
      >
        {/* its rank: #1 on a solid badge */}
        <Box
          sx={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            fontSize: 11.5,
            fontWeight: 700,
            ...numSx,
            ...(i === 0
              ? { bgcolor: giTokens.parchment, color: '#121214' }
              : {
                  color: active ? 'text.primary' : 'text.secondary',
                  boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, active ? 0.4 : 0.12)}`,
                }),
          }}
        >
          {i + 1}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          {label(option)}
          {/* (a one-copy weapon a teammate holds: its total is the team's after the swap) */}
          {option.takenFrom && (
            <Typography
              component="p"
              noWrap
              sx={{ fontSize: 12, color: 'text.secondary' }}
            >
              {t('teamOpt.kqm.takenFrom', 'Taken from')}{' '}
              <CharacterName characterKey={option.takenFrom} gender={gender} />
            </Typography>
          )}
          {/* (KQM's: how many rolls it is from #1, under its name) */}
          {!!option.behind && i > 0 && !option.unmet && (
            <Box
              sx={{
                mt: 0.25,
                '& p': {
                  fontSize: 11.5,
                  fontWeight: 500,
                  color: 'text.secondary',
                },
              }}
            >
              <Behind gap={option.behind} rank={i} />
            </Box>
          )}
        </Box>
        {/* its bar, the team's damage at its end (a phone: under its name) */}
        <Box
          sx={{
            gridColumn: '2 / -1',
            gridRow: 2,
            [wide]: { gridColumn: 'auto', gridRow: 'auto' },
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            minWidth: 0,
          }}
        >
          {/* (every row's track the same width: a bar's length is its value only) */}
          <Box
            aria-hidden
            sx={{
              flex: '1 1 auto',
              minWidth: 40,
              height: 16,
              borderRadius: '6px',
              bgcolor: alpha(giTokens.parchment, 0.035),
              overflow: 'hidden',
            }}
          >
            <Box
              className="rank-bar"
              sx={(theme) => ({
                width: `${Math.round(fill * 1000) / 10}%`,
                height: '100%',
                borderRadius: '6px',
                background:
                  tone === 'unmet'
                    ? `linear-gradient(90deg, ${alpha(theme.palette.warning.main, 0.12)}, ${alpha(theme.palette.warning.main, 0.32)})`
                    : tone === 'best'
                      ? `linear-gradient(90deg, ${alpha(giTokens.parchment, 0.16)}, ${alpha(giTokens.parchment, 0.62)})`
                      : `linear-gradient(90deg, ${alpha(giTokens.parchment, 0.07)}, ${alpha(giTokens.parchment, active ? 0.4 : 0.24)})`,
                boxShadow: `inset 0 1px 0 ${alpha('#fff', 0.06)}`,
                transformOrigin: 'left',
                '@keyframes rankBarGrow': {
                  from: { transform: 'scaleX(0)' },
                  to: { transform: 'none' },
                },
                animation: `rankBarGrow .65s ${tokens.ease} ${Math.min(i, 8) * 45}ms both`,
                transition: `width .35s ${tokens.ease}, filter .15s`,
                '@media (prefers-reduced-motion: reduce)': {
                  animation: 'none',
                  transition: 'none',
                },
              })}
            />
          </Box>
          <Box
            sx={{
              flex: '0 0 auto',
              width: 118,
              whiteSpace: 'nowrap',
              textAlign: 'right',
              ...numSx,
            }}
          >
            <Typography
              component="span"
              sx={{ fontSize: 14, fontWeight: 650, letterSpacing: '-0.01em' }}
            >
              {formatRate(option.total, rotationTime)}
            </Typography>
            <Typography
              component="span"
              sx={{ fontSize: 11.5, color: 'text.secondary', ml: 0.75 }}
            >
              {localizeDecimal((ratio * 100).toFixed(1), i18n?.language)}%
            </Typography>
          </Box>
        </Box>
        <Box
          sx={{
            gridColumn: 3,
            gridRow: 1,
            [wide]: { gridColumn: 'auto', gridRow: 'auto' },
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            minWidth: 0,
          }}
        >
          {option.unmet ? (
            <Tooltip
              arrow
              title={
                option.shortfalls?.length ? (
                  <Box component="span" sx={{ display: 'grid' }}>
                    {option.shortfalls.map((s, k) => (
                      // (whose: a teammate's ER can hang on this member's weapon, Favonius' particles)
                      <span key={k}>
                        {s.characterKey && (
                          <>
                            <CharacterName
                              characterKey={s.characterKey}
                              gender={gender}
                            />
                            {' · '}
                          </>
                        )}
                        {`${statName(s.path.at(-1) ?? '')}: ${artifactStatValue(s.path.at(-1) ?? '', s.value)} / ${artifactStatValue(s.path.at(-1) ?? '', s.min)}`}
                      </span>
                    ))}
                  </Box>
                ) : (
                  t(
                    'teamOpt.kqm.optionFurther',
                    'Further from the team’s requirements than the chosen build'
                  )
                )
              }
            >
              <WarningAmberRoundedIcon
                aria-label={t(
                  'teamOpt.kqm.requirementsUnmet',
                  'Requirements unmet'
                )}
                sx={{ fontSize: 17, color: 'warning.main' }}
              />
            </Tooltip>
          ) : (
            <SwitchChange
              picked={i === pickedIndex}
              change={pickedTotal > 0 ? option.total / pickedTotal - 1 : 0}
            />
          )}
        </Box>
      </ButtonBase>
    )
    return extra ? (
      <Box key={key} sx={{ position: 'relative' }}>
        {button}
        <Box
          sx={{
            position: 'absolute',
            right: 6,
            top: '50%',
            transform: 'translateY(-50%)',
          }}
        >
          {extra}
        </Box>
      </Box>
    ) : (
      button
    )
  }
  return (
    <Box sx={{ minWidth: 0, containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: columns,
          [wide]: { gridTemplateColumns: wideColumns },
          columnGap: 1.25,
          whiteSpace: 'nowrap',
          px: 1.25,
          pb: 0.75,
          alignItems: 'center',
          borderBottom: hairline,
          mb: 0.25,
        }}
      >
        <Typography sx={{ ...type.label, fontSize: 12 }}>#</Typography>
        <Typography sx={{ ...type.label, fontSize: 12 }}>
          {t('teamOpt.kqm.equipment', 'Equipment')}
        </Typography>
        <Typography
          sx={{
            ...type.label,
            fontSize: 12,
            display: 'none',
            [wide]: { display: 'block' },
          }}
        >
          {rotationTime
            ? t('teamOpt.kqm.teamDpsHeader', 'Team DPS')
            : t('teamOpt.kqm.teamDmgHeader', 'Team DMG')}
        </Typography>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 0.5,
          }}
        >
          <Typography sx={{ ...type.label, fontSize: 12 }}>
            {t('teamOpt.kqm.vsPickedHeader', 'vs picked')}
          </Typography>
          <InfoTooltipInline
            title={t(
              'teamOpt.kqm.vsPickedHeaderTip',
              'What switching to it changes the team’s damage by, against the one picked now.'
            )}
          />
        </Box>
      </Box>
      {options.slice(0, FIRST_ROWS).map(row)}
      {options.length > FIRST_ROWS && (
        <>
          <Collapse in={expanded} timeout={180} unmountOnExit>
            {options
              .slice(FIRST_ROWS)
              .map((option, i) => row(option, i + FIRST_ROWS))}
          </Collapse>
          <Button
            fullWidth
            size="small"
            variant="text"
            color="inherit"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            endIcon={
              <ExpandMoreIcon
                sx={{
                  transition: `transform .18s ${tokens.ease}`,
                  transform: expanded ? 'rotate(180deg)' : 'none',
                  '@media (prefers-reduced-motion: reduce)': {
                    transition: 'none',
                  },
                }}
              />
            }
            sx={{
              mt: 0.5,
              minHeight: 34,
              color: 'text.secondary',
              borderTop: hairline,
              borderRadius: 0,
              ...quickSx,
              ...focusSx,
              '&:hover': { color: 'text.primary' },
            }}
          >
            {expanded
              ? t('teamOpt.kqm.showLess', 'Show less')
              : t('teamOpt.kqm.showAll', {
                  defaultValue: 'Show all {{count}}',
                  count: options.length,
                })}
          </Button>
        </>
      )}
    </Box>
  )
}

/** A compact outlined field: 36 px tall */
export const compactFieldSx = {
  '& .MuiInputBase-root': { fontSize: 13.5 },
  '& .MuiInputLabel-root': { fontSize: 13.5 },
  '& .MuiSelect-select': { py: 0.875 },
} as const

/** A quick search's options left out after its first round: one line, opening to their names */
function ScreenedOut({
  keys,
  kind,
}: {
  keys: readonly string[]
  kind: 'weapons' | 'sets'
}) {
  const { t } = useTranslation([
    'page_team',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const [open, setOpen] = useState(false)
  if (!keys.length) return null
  const names = [...new Set(keys)].map((k) =>
    t(kind === 'weapons' ? `weaponNames_gen:${k}` : `artifactNames_gen:${k}`)
  )
  return (
    <Box sx={{ mt: 1, px: 1 }}>
      <ButtonBase
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        sx={{ ...quickSx, ...focusSx, gap: 0.5, borderRadius: 1 }}
      >
        <Typography sx={{ ...type.label, fontWeight: 400 }}>
          {kind === 'weapons'
            ? t('page_team:teamOpt.kqm.screenedOutWeapons', {
                defaultValue: '{{count}} more weapons screened out',
                count: names.length,
              })
            : t('page_team:teamOpt.kqm.screenedOutSets', {
                defaultValue: '{{count}} more sets screened out',
                count: names.length,
              })}
        </Typography>
        <ExpandMoreIcon
          sx={{
            fontSize: 16,
            color: 'text.secondary',
            transform: open ? 'rotate(180deg)' : undefined,
            transition: 'transform .18s',
          }}
        />
      </ButtonBase>
      <Collapse in={open} timeout={180} unmountOnExit>
        <Typography sx={{ ...type.label, fontWeight: 400, mt: 0.5 }}>
          {names.join(' · ')}
        </Typography>
      </Collapse>
    </Box>
  )
}
