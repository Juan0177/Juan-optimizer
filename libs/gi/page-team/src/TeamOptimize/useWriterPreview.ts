import { previewRotation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  TeamDataOverrides,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { startTransition, useEffect, useMemo, useState } from 'react'
import type { DraftEnergy } from './draftEnergy'
import { useEnergyShown, useEnergyTimeline } from './useEnergyTimeline'

export function useWriterPreview(
  playArgs: Parameters<typeof previewRotation>[0],
  primed: boolean,
  closing: { current: boolean },
  kqm: TeamOptKqm | undefined,
  kqmOverrides: TeamDataOverrides | undefined,
  draft: DraftEnergy | 'stale' | undefined
) {
  const [nextPreview, setPreview] = useState<{
    args: typeof playArgs
    result?: WrittenRotation
    whole?: WrittenRotation
  }>()
  useEffect(() => {
    if (!primed || closing.current) return undefined
    let cancelled = false
    const obsolete = () => cancelled || closing.current
    void previewRotation(playArgs, obsolete, true)
      .then((played) => {
        if (!obsolete())
          startTransition(() => setPreview({ args: playArgs, ...played }))
      })
      .catch(() => {
        if (!obsolete()) setPreview({ args: playArgs })
      })
    return () => {
      cancelled = true
    }
  }, [primed, playArgs, closing])
  // with the ER calculator's timed method, Energy shown: the play from the start at each build's
  // ER, its Bursts waiting for their Energy (the last rotation of it, or all of it, as shown)
  const [energyOn, setEnergyOn] = useEnergyShown()
  // (KQM's, at a shown result's builds: played with them, as its timeline plays it, so Favonius
  // procs count at their CRIT, as the run's Min ER does)
  const energyArgs = useMemo(
    () =>
      playArgs.kqm && kqmOverrides
        ? { ...playArgs, calculation: kqmOverrides }
        : playArgs,
    [kqmOverrides, playArgs]
  )
  const {
    energy: nextEnergy,
    pending: energyPending,
    available: energyAvailable,
    untimed: energyUntimed,
  } = useEnergyTimeline(playArgs.teamId, primed ? energyArgs : undefined, {
    primed,
    kqm,
    overrides: kqmOverrides,
    shown: energyOn,
    draft,
  })
  // Publish a matching pair together so the timeline never draws the new play with old gauges.
  const [complete, setComplete] = useState<{
    preview: typeof nextPreview
    energy: typeof nextEnergy
  }>()
  const ready = nextPreview?.args === playArgs && !energyPending
  if (
    ready &&
    (complete?.preview !== nextPreview || complete?.energy !== nextEnergy)
  )
    setComplete({ preview: nextPreview, energy: nextEnergy })
  const preview = ready ? nextPreview : complete?.preview
  const energy = ready ? nextEnergy : energyOn ? complete?.energy : undefined
  const energyToggle = useMemo(
    () =>
      energyAvailable
        ? { on: energyOn, onChange: setEnergyOn, untimed: energyUntimed }
        : undefined,
    [energyAvailable, energyOn, setEnergyOn, energyUntimed]
  )
  return { preview, nextPreview, energy, energyToggle }
}
