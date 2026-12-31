import type {
  KqmOption,
  KqmResult,
  KqmStep,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmWithEveryWeapon,
  pickTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import { loggedFailure } from '@genshin-optimizer/gi/rotation-search'
import AutoAwesomeMotionRoundedIcon from '@mui/icons-material/AutoAwesomeMotionRounded'
import { Box, Button, LinearProgress, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { optionId } from './compareBase'
import { useFailureText } from './failureText'
import { numSx } from './ui'
import { kqmWrittenRotation } from './useKqmRun'

/** Every weapon ranked for a run's members, kept with its result */
const ranked = new WeakMap<KqmResult, Map<CharacterKey, KqmOption[]>>()

type Counted = NonNullable<KqmStep['count']>

/**
 * Every weapon the member may wield (`kqmEveryWeapon`), ranked on the run's team as the run ranks
 * the ones its settings allow, best first. Worked out while `isOn`, once per result and member.
 */
export function useEveryWeapon({
  teamId,
  result,
  runSettings,
  characterKey,
  isOn,
}: {
  teamId: string
  result: KqmResult
  /** the settings the result's damage is for */
  runSettings: TeamOpt
  characterKey: CharacterKey
  isOn: boolean
}) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation()
  const [count, setCount] = useState<Counted>()
  const [failure, setFailure] = useState<RunFailure>()
  const [, setDone] = useState(0)
  const found = isOn ? ranked.get(result)?.get(characterKey) : undefined
  const isNeeded = isOn && !found
  useEffect(() => {
    setCount(undefined)
    setFailure(undefined)
    const own = result.builds[characterKey]
    if (!isNeeded || !own) return undefined
    let isCancelled = false
    const teamOpt = {
      ...runSettings,
      kqm: kqmWithEveryWeapon(runSettings.kqm, characterKey, own.weapon),
    }
    pickTeamKqm({
      database,
      teamId,
      gender,
      teamOpt,
      result,
      characterKey,
      weapon: own.weapon,
      sets: own.sets,
      rotation: kqmWrittenRotation(database, gender, i18n, teamId, teamOpt),
      isCancelled: () => isCancelled,
      onStep: (step) => {
        if (!isCancelled && step.stage === 'rank' && step.count)
          setCount(step.count)
      },
    })
      .then((all) => {
        const weapons = all?.rankings[characterKey]?.weapons
        if (isCancelled || !weapons) return
        const kept = ranked.get(result) ?? new Map<CharacterKey, KqmOption[]>()
        ranked.set(result, kept)
        kept.set(characterKey, withTaken(weapons, result, characterKey))
        setDone((n) => n + 1)
      })
      .catch((reason) => {
        if (!isCancelled) setFailure(loggedFailure(reason))
      })
    return () => {
      isCancelled = true
    }
  }, [
    isNeeded,
    database,
    teamId,
    gender,
    i18n,
    result,
    runSettings,
    characterKey,
  ])
  return { weapons: found, isRunning: isNeeded && !failure, count, failure }
}

/** …with the one-copy weapons a teammate holds, as the run ranked them (they swap) */
export function withTaken(
  weapons: readonly KqmOption[],
  result: Pick<KqmResult, 'rankings'>,
  characterKey: CharacterKey
): KqmOption[] {
  const listed = new Set(weapons.map((o) => optionId('weapons', o)))
  const taken = (result.rankings[characterKey]?.weapons ?? []).filter(
    (o) => o.takenFrom && !listed.has(optionId('weapons', o))
  )
  return [...weapons, ...taken].sort(
    (a, b) => Number(a.unmet) - Number(b.unmet) || b.total - a.total
  )
}

/** Turns every weapon on and off, and says at which refinements they are compared */
export function EveryWeaponButton({
  isOn,
  isRunning,
  onChange,
}: {
  isOn: boolean
  isRunning: boolean
  onChange: (isOn: boolean) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 0.75,
      }}
    >
      <Button
        size="small"
        variant={isOn ? 'outlined' : 'contained'}
        color={isOn ? 'inherit' : 'primary'}
        startIcon={isOn ? undefined : <AutoAwesomeMotionRoundedIcon />}
        onClick={() => onChange(!isOn)}
        sx={{ flexShrink: 0 }}
      >
        {isRunning
          ? t('teamOpt.kqm.share.consCancel', 'Cancel')
          : isOn
            ? t('teamOpt.kqm.share.runWeapons', 'Only the run’s weapons')
            : t('teamOpt.kqm.share.everyWeapon', 'Compare all weapons')}
      </Button>
      <Typography
        sx={{ flex: '1 1 260px', fontSize: 13, color: 'text.secondary' }}
      >
        {t(
          'teamOpt.kqm.share.everyWeaponAt',
          'Battle Pass and 4★ wish weapons at R1 and R5, free 4★ at R5, 5★ at R1.'
        )}
      </Typography>
    </Box>
  )
}

/** In the picture's place while every weapon is ranked, or why that failed */
export function EveryWeaponProgress({
  count,
  failure,
}: {
  count: Counted | undefined
  failure: RunFailure | undefined
}) {
  const { t } = useTranslation('page_team')
  const failureText = useFailureText()
  if (failure)
    return (
      <Typography role="alert" color="error" sx={{ p: 2 }}>
        {failureText(failure)}
      </Typography>
    )
  const done = count && Math.min(count.done, count.total)
  return (
    // (as tall as the picture's window: it stays where it is from one member to the next)
    <Box
      sx={{
        display: 'grid',
        alignContent: 'start',
        gap: 1.5,
        p: 2,
        minHeight: 'calc(100vh - 290px)',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Typography sx={{ flexGrow: 1 }}>
          {t('teamOpt.kqm.share.everyWeaponRunning', 'Comparing all weapons…')}
        </Typography>
        {count && (
          <Typography sx={{ ...numSx, color: 'text.secondary' }}>
            {done} / {count.total}
          </Typography>
        )}
      </Box>
      {/* (a bar of its own once counted: it would glide there from where the waiting one was) */}
      <LinearProgress
        key={count ? 'counted' : 'waiting'}
        variant={count ? 'determinate' : 'indeterminate'}
        value={count && (done! / Math.max(1, count.total)) * 100}
      />
    </Box>
  )
}
