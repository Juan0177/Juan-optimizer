import {
  BootstrapTooltip,
  InfoTooltipInline,
} from '@genshin-optimizer/common/ui'
import type {
  KqmBuild,
  KqmRanking,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmLockedWeapons,
  kqmSetsId,
  kqmWeaponData,
  pickTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon, TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { preloadNamespaces } from '@genshin-optimizer/gi/i18n'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import { loggedFailure } from '@genshin-optimizer/gi/rotation-search'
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
import { countUse } from '@genshin-optimizer/gi/usage'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import UndoIcon from '@mui/icons-material/Undo'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  Box,
  Button,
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
import { useFailureText } from './failureText'
import { formatRate, localizeDecimal } from './format'
import { artifactStatValue, KqmBuildView, SetLines } from './KqmBuildView'
import { LiveGain, LiveTotal } from './LiveTotal'
import { createLive, type Live, useLive, useNewLive } from './livePick'
import { MemberAvatar } from './MemberAvatar'
import { DrawnCheck, pressSx, workingSx } from './motion'
import { behindText, RankList, type RankOption } from './RankList'
import { WeaponDetails, WeaponThumb } from './TeamOptResults'
import { focusSx, hairline, numSx, quickSx, smallLabelSx, type } from './ui'
import { type KqmRotation, kqmWrittenRotation } from './useKqmRun'

const cache = new WeakMap<KqmResult, Map<string, KqmResult>>()
const weaponId = (build: Pick<KqmBuild, 'weapon'>) =>
  `${build.weapon.key}@${build.weapon.refinement}`
const choiceId = (ck: CharacterKey, build: Pick<KqmBuild, 'weapon' | 'sets'>) =>
  `${ck}|${weaponId(build)}|${kqmSetsId(build.sets)}`

const choices = new WeakMap<KqmResult, Live<KqmPicks>>()
type KqmPicks = Partial<Record<CharacterKey, Pick<KqmBuild, 'weapon' | 'sets'>>>

/** The equipment picked by hand on a result, as just clicked */
export function kqmPicksOf(result: KqmResult): Live<KqmPicks> {
  const known = choices.get(result)
  if (known) return known
  const live = createLive<KqmPicks>({})
  choices.set(result, live)
  return live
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
  total,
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
  /** The team's damage shown, ahead of `onView`: a picked row's, until its team is worked out */
  total?: Live<number | undefined>
  /**
   * The team as it plays with the equipment picked (undefined: the run's own builds); `done` once
   * its rankings are known too
   */
  onView?: (view: KqmResult | undefined, done: boolean) => void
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
    () => kqmPicksOf(result).get()[characterKey] ?? original
  )
  // the team this member's options are compared on: as it was when this inspector opened (the
  // other members' picks), not followed while picking here
  const [base] = useState(() => baseProp ?? result)
  // every member at the run's own equipment: the run itself, exactly
  const allOriginal = Object.entries({
    ...kqmPicksOf(result).get(),
    [characterKey]: choice,
  }).every(
    ([ck, c]) =>
      !c ||
      choiceId(ck as CharacterKey, c) ===
        choiceId(ck as CharacterKey, result.builds[ck as CharacterKey]!)
  )
  // (the pick as just clicked: the lists and fields show it at once, `choice` follows)
  const picked = useNewLive(() => choice)
  // the lists a pick changes: a weapon's the sets, a set's the weapons
  const [updating, setUpdating] = useState({ weapons: true, sets: true })
  const ownTotal = useNewLive<number | undefined>(() => undefined)
  const shownTotal = total ?? ownTotal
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
  const failureText = useFailureText()
  const [error, setError] = useState<RunFailure>()
  // the page's figures follow the picks (back to the run's when every pick is the original);
  // while a pick's team is worked out, they stay as they are
  useEffect(() => {
    if (pending === 'figures') return
    // (another click since: this team is not the one picked any more)
    const done = !pending && choiceId(characterKey, picked.get()) === key
    onView?.(view !== result ? view : undefined, done)
    if (!onView && done) shownTotal.set(undefined)
  }, [view, result, onView, pending, shownTotal, characterKey, picked, key])
  useEffect(() => {
    if (disabled) return
    let cancelled = false
    const show = (next: KqmResult) =>
      startTransition(() => {
        setView(next)
        const ranked = next.rankings[characterKey]
        if (ranked) setListed(ranked)
        setPending(undefined)
      })
    if (allOriginal) {
      show(result)
      setError(undefined)
      return
    }
    const saved = cache.get(base) ?? new Map<string, KqmResult>()
    cache.set(base, saved)
    if (base === result) saved.set(choiceId(characterKey, original), result)
    const hit = saved.get(key)
    setError(undefined)
    if (hit) {
      show(hit)
      return
    }
    setPending('figures')
    countUse('kqm-pick')
    const pick = async () =>
      pickTeamKqm({
        database,
        teamId,
        gender,
        teamOpt: runSettings,
        result: base,
        characterKey,
        ...choice,
        // (played again with the picked gear: what its effects change for the whole team)
        rotation: kqmWrittenRotation(
          database,
          gender,
          i18n,
          teamId,
          runSettings,
          // (juanlab: team B's own rotation, what it sets: the rest from the team's written one)
          rotation && {
            ...(rotation.text !== undefined && { text: rotation.text }),
            ...(rotation.opener !== undefined && { opener: rotation.opener }),
            ...(rotation.timing !== undefined && { timing: rotation.timing }),
          }
        ),
        isCancelled: () => cancelled,
        // (the figures as soon as the pick's build is found; the rankings after)
        onPreview: (preview) => {
          if (cancelled) return
          startTransition(() => {
            setView(preview)
            setPending('rankings')
          })
        },
      })
    pick()
      .then((next) => {
        if (cancelled) return
        if (!next) return setPending(undefined)
        saved.set(key, next)
        show(next)
      })
      .catch((reason) => {
        if (cancelled) return
        setError(loggedFailure(reason))
        setPending(undefined)
        shownTotal.set(undefined)
      })
    return () => {
      cancelled = true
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
    shownTotal,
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
  const choose = (
    next: Pick<KqmBuild, 'weapon' | 'sets'>,
    kind?: 'weapons' | 'sets',
    row?: RankOption
  ) => {
    const id = choiceId(characterKey, next)
    if (disabled || id === choiceId(characterKey, picked.get())) return
    kqmPicksOf(result).set({
      ...kqmPicksOf(result).get(),
      [characterKey]: next,
    })
    // (its row and the team's figure at once; the rankings and build follow as a transition)
    picked.set(next)
    shownTotal.set(id === key && !busy ? undefined : row?.total || undefined)
    startTransition(() => {
      setChoice(next)
      setUpdating((last) => ({
        weapons: kind !== 'weapons' || (busy && last.weapons),
        sets: kind !== 'sets' || (busy && last.sets),
      }))
    })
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
  // (locked to several, the select picks among them: only to one, there is no other)
  const locked = kqmLockedWeapons(characterKey, runSettings.kqm)?.length === 1
  const equipment = (
    <EquipmentFields
      live={picked}
      weapons={weaponOptions}
      sets={setOptions}
      disabled={disabled}
      locked={locked}
      onPick={choose}
    />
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
          {failureText(error)}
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
            // (a light passes over it until the pick's build is found)
            ...(pending === 'figures' && workingSx),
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
                  <LiveTotal
                    live={shownTotal}
                    value={view.after.total}
                    rotationTime={rotationTime}
                  />
                </Typography>
                <Typography sx={{ ...type.label, fontSize: 12 }}>
                  {rotationTime
                    ? t('teamOpt.kqm.teamDps', 'team DPS')
                    : t('teamOpt.kqm.teamDmg', 'team DMG')}
                </Typography>
                {changed && (
                  <LiveGain
                    live={shownTotal}
                    value={view.after.total}
                    from={result.after.total}
                  />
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
            const working =
              busy && (kind === 0 ? updating.weapons : updating.sets)
            return (
              <Box
                key={kind}
                component="section"
                aria-label={title}
                aria-busy={working}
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
                  <Typography component="h4" sx={smallLabelSx}>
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
                  {working && (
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
                    ...(working && workingSx),
                  }}
                >
                  <RankList
                    options={options}
                    rotationTime={rotationTime}
                    live={picked}
                    selected={(o, pick) =>
                      kind === 0
                        ? weaponId(o) === weaponId(pick)
                        : kqmSetsId(o.sets) === kqmSetsId(pick.sets)
                    }
                    onSelect={(o) =>
                      choose(
                        kind === 0
                          ? { weapon: o.weapon, sets: picked.get().sets }
                          : { weapon: picked.get().weapon, sets: o.sets },
                        kind === 0 ? 'weapons' : 'sets',
                        o
                      )
                    }
                    disabled={disabled}
                    label={(o, note) =>
                      kind === 0 ? (
                        <WeaponLabel
                          weapon={kqmWeaponData(o.weapon, characterKey)}
                          passive={
                            <PassiveTag
                              passives={countedPassives(o.weapon.key)}
                            />
                          }
                          note={note}
                        />
                      ) : (
                        <SetLabel sets={o.sets} note={note} />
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
                </Box>
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}

/** The weapon and set of the build compared, each chosen from its ranking */
function EquipmentFields({
  live,
  weapons,
  sets,
  disabled,
  locked,
  onPick,
}: {
  live: Live<Pick<KqmBuild, 'weapon' | 'sets'>>
  weapons: RankOption[]
  sets: RankOption[]
  disabled: boolean
  locked: boolean
  onPick: (
    next: Pick<KqmBuild, 'weapon' | 'sets'>,
    kind: 'weapons' | 'sets',
    row: RankOption
  ) => void
}) {
  const { t } = useTranslation('page_team')
  const pick = useLive(live)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <TextField
        select
        size="small"
        label={t('teamOpt.kqm.weaponLabel', 'Weapon')}
        value={weaponId(pick)}
        disabled={disabled || locked}
        helperText={
          locked ? t('teamOpt.kqm.weaponLocked', 'Weapon locked') : undefined
        }
        sx={compactFieldSx}
        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 380 } } } }}
        onChange={(e) => {
          const option = weapons.find((o) => weaponId(o) === e.target.value)
          if (option)
            onPick(
              { weapon: option.weapon, sets: pick.sets },
              'weapons',
              option
            )
        }}
      >
        {weapons.map((o) => (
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
        value={kqmSetsId(pick.sets)}
        disabled={disabled}
        sx={compactFieldSx}
        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 380 } } } }}
        onChange={(e) => {
          const option = sets.find((o) => kqmSetsId(o.sets) === e.target.value)
          if (option)
            onPick({ weapon: pick.weapon, sets: option.sets }, 'sets', option)
        }}
      >
        {sets.map((o) => (
          <MenuItem key={kqmSetsId(o.sets)} value={kqmSetsId(o.sets)}>
            <SetLines sets={o.sets} />
          </MenuItem>
        ))}
      </TextField>
    </Box>
  )
}

/** A ranked weapon: its icon and name (its stats and passive on hover), a note under the name */
export function WeaponLabel({
  weapon,
  passive,
  note,
}: {
  weapon: ICachedWeapon
  passive?: ReactNode
  note?: ReactNode
}) {
  const details = {
    // (beside the list, not over it: the other rows stay readable)
    placement: 'left',
    disableInteractive: true,
    title: <WeaponDetails weapon={weapon} />,
    ...quickTooltipProps,
  } as const
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      <BootstrapTooltip {...details}>
        <Box
          sx={{
            transform: 'scale(0.75)',
            transformOrigin: 'left center',
            width: 34,
            height: 44,
            flexShrink: 0,
          }}
        >
          <WeaponThumb weapon={weapon} highlight={false} />
        </Box>
      </BootstrapTooltip>
      <Box sx={{ minWidth: 0 }}>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 0.25,
            rowGap: 0.25,
            '& > :nth-of-type(2)': { ml: 0 },
          }}
        >
          <BootstrapTooltip {...details}>
            <Typography
              component="span"
              sx={{ fontSize: 13.5, lineHeight: 1.4, mr: 0.5 }}
            >
              <WeaponName weaponKey={weapon.key} />
            </Typography>
          </BootstrapTooltip>
          {passive}
        </Box>
        {note}
      </Box>
    </Box>
  )
}

/** Ranked sets, a note under their names */
export const SetLabel = ({
  sets,
  note,
}: {
  sets: KqmBuild['sets']
  note?: ReactNode
}) => (
  <>
    <SetLines sets={sets} tooltipPlacement="left" />
    {/* (under the names, past their icons) */}
    {note && <Box sx={{ pl: 2.75 }}>{note}</Box>}
  </>
)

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

/** A compact outlined field: 36 px tall */
export const compactFieldSx = {
  '& .MuiInputBase-root': { fontSize: 13.5 },
  '& .MuiInputLabel-root': { fontSize: 13.5 },
  '& .MuiSelect-select': { py: 0.875 },
} as const
