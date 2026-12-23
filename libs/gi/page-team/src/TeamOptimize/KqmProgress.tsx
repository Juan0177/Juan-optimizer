import type { KqmStep } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { stageNames } from './format'
import { AnimatedNumber, ProgressBeam, useTitlePrefix } from './motion'
import { RunAvatars, RunClock, RunText, useNarrowBar } from './RunLine'
import { RunGlow, useElementColor } from './RunMembers'
import { useKqmProgress } from './useKqmRun'

const compactCount = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
})

/** Where a turn that takes long is: the weapon it tries, the artifacts searched, the gear ranked */
function detailOf(
  t: TFunction<'page_team'>,
  { stage, count }: Pick<KqmStep, 'stage' | 'count'>
) {
  if (!count?.total) return undefined
  const { of, total } = count
  const done = Math.min(count.done, total)
  if (of === 'weapons')
    return t('teamOpt.run.weapon', {
      defaultValue: 'weapon {{weapon}}/{{weapons}}',
      weapon: Math.min(done + 1, total),
      weapons: total,
    })
  if (of === 'artifacts')
    return t('teamOpt.run.artifacts', {
      defaultValue: 'artifacts {{done}}/{{total}}',
      done,
      total,
    })
  return stage === 'rank'
    ? `${done}/${total}`
    : t('teamOpt.run.ranking', {
        defaultValue: 'ranking {{done}}/{{total}}',
        done,
        total,
      })
}

/** A KQM run in the run bar: what it is doing and for whom, the best team so far, how far it is */
export function KqmProgress({
  teamId,
  members,
  startTime,
}: {
  teamId: string
  members: CharacterKey[]
  startTime: number
}) {
  const { t } = useTranslation('page_team')
  const narrow = useNarrowBar()
  const { step, long, progress } = useKqmProgress(teamId)
  const turn = step?.characterKey
  const color = useElementColor(turn)
  const percent = Math.round(progress * 100)
  useTitlePrefix(`⏳ ${percent}%`)
  const best = step?.best
  const builds = (label: 'builds' | 'tried') => (
    <AnimatedNumber
      value={step?.tried ?? 0}
      duration={450}
      reserve="end"
      format={(v) =>
        label === 'builds'
          ? t('teamOpt.kqm.progress.builds', {
              defaultValue: '{{n}} builds',
              n: compactCount.format(v),
            })
          : t('teamOpt.kqm.progress.tried', {
              defaultValue: '{{n}} builds tried',
              n: compactCount.format(v),
            })
      }
    />
  )
  return (
    <>
      <RunGlow color={color} />
      <RunAvatars
        members={members.map((characterKey) => ({
          characterKey,
          turn: characterKey === turn,
          state:
            !step ||
            (step.stage === 'find' &&
              characterKey !== turn &&
              !step.found?.includes(characterKey))
              ? 'pending'
              : 'found',
        }))}
        turn={turn}
      />
      <RunText
        title={
          step
            ? t(`teamOpt.run.stage.${step.stage}`, stageNames[step.stage])
            : t('teamOpt.run.ready', 'Getting ready')
        }
        turn={turn}
        detail={step && long ? detailOf(t, step) : undefined}
        dps={
          best?.rotationTime
            ? {
                rate: best.total / best.rotationTime,
                label: t('teamOpt.run.soFar', 'DPS so far'),
              }
            : undefined
        }
        note={builds(narrow ? 'builds' : 'tried')}
      />
      <RunClock
        percent={percent}
        startTime={startTime}
        more={best && builds('builds')}
      />
      <ProgressBeam value={progress} color={color} />
    </>
  )
}
