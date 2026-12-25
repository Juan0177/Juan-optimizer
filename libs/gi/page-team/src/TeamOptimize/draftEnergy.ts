import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { kqmAutomaticCalculator } from '@genshin-optimizer/engine/optimizers/kqm'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import type {
  BurstEvery,
  SimTeam,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { kqmBurstEvery, teamBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { kqmEnergyEstimate } from './energyEstimate'
import { kqmRotationEnergyInBackground } from './kqmEnergy'
import { enemyPrint, teamRotationEnergyAsync } from './rotationReplay'
import {
  editedByHand,
  manualAttacksKey,
  playedRotationKey,
  readStored,
  rotationIdOf,
} from './rotationStore'
import type { TeamOptUpdate } from './useTeamOpt'
import { kqmRotationView } from './useTeamOpt'

/** A rotation as the writer plays it: its text, opener, timing and frame data */
export interface WriterRotation {
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

/** Automatic ER worked out for a draft: its calculator, Burst cadence and (KQM) Min ER */
export interface DraftEnergy {
  calculator: TeamOptEnergyCalculator
  burstEvery: BurstEvery | undefined
  minEr?: Partial<Record<CharacterKey, number>>
}

/** The Burst cadences set by hand in a calculator (its Burst chips'), none: undefined */
export function handSetCadences(
  calculator: TeamOptEnergyCalculator | undefined
): BurstEvery | undefined {
  const set = Object.entries(calculator?.members ?? {}).flatMap(([k, m]) =>
    m?.edited?.includes('burstEvery') ? [[k, m.burstEvery] as const] : []
  )
  return set.length ? (Object.fromEntries(set) as BurstEvery) : undefined
}

/** The tab's normal Automatic ER sync measures the saved rotation on a change, including Auto.
 * Only the pin changes here. A separate async write of a full calculator could undo a later pick. */
export function changeBurstCadence(
  kqm: boolean,
  key: CharacterKey,
  every: number | undefined
): TeamOptUpdate {
  return (draft) => {
    const tab = kqm ? draft.kqm : draft
    const calculator = tab?.energyCalculator
    const member = calculator?.members[key]
    if (tab?.energySource !== 'calculator' || !calculator || !member) return
    if (every === undefined) {
      if (!member.edited?.includes('burstEvery')) return
      member.edited = member.edited?.filter((field) => field !== 'burstEvery')
    } else {
      tab.energyCalculator = withScenarioBurstEvery(calculator, {
        [key]: every,
      })
    }
    // The saved timing trace and targets belong to the previous selection.
    delete tab.energyRotation
  }
}

/** Preview the draft independently of the tab's saved rotation. Only a completed measurement
 * for this exact text, opener, timing and set of overrides may supply its Energy or cadence. */
export function useDraftEnergy({
  teamId,
  members,
  names,
  kqm,
  ownTeam,
  draft,
  applied,
}: {
  teamId: string
  members: TeamOptMember[]
  names: RotationMember[]
  /** The KQM tab's settings (absent: Team optimize's) */
  kqm: TeamOptKqm | undefined
  /** Team optimize's: the members' own constellations and gear */
  ownTeam: SimTeam
  draft: WriterRotation
  applied: WriterRotation
}) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation()
  const team = useTeam(teamId)
  const teamOpt = team?.teamOpt
  const tab = kqm ?? teamOpt
  const automatic = tab?.energySource === 'calculator'
  const calculator = tab?.energyCalculator
  const fixed = automatic ? handSetCadences(calculator) : undefined
  const written = playedRotationKey(
    draft.text,
    draft.opener,
    draft.timing,
    draft.frameData
  )
  const changed =
    automatic &&
    !!written &&
    written !==
      playedRotationKey(
        applied.text,
        applied.opener,
        applied.timing,
        applied.frameData
      )
  // Exclude the saved calculator's measured values. Its background sync must not restart
  // this preview, even when the draft and the saved rotation measure different cadences.
  const key = changed
    ? JSON.stringify([
        teamId,
        !!kqm,
        written,
        fixed,
        ownTeam,
        enemyPrint(team, !!kqm),
        calculator?.method,
        calculator?.clearTime,
        calculator?.enemyParticles,
        calculator?.rng,
      ])
    : ''
  const [worked, setWorked] = useState<{ key: string; energy?: DraftEnergy }>()
  const latest = useRef({ draft, members, names, ownTeam, teamOpt, kqm, fixed })
  latest.current = { draft, members, names, ownTeam, teamOpt, kqm, fixed }
  const settled = !!key && worked?.key === key
  useEffect(() => {
    if (!key || settled) return
    let cancelled = false
    let stop: (() => void) | undefined
    const measure = async (): Promise<DraftEnergy | undefined> => {
      const { draft, members, names, ownTeam, teamOpt, kqm, fixed } =
        latest.current
      if (!teamOpt) return
      const keys = members.map((m) => m.characterKey)
      if (kqm) {
        const tabOpt = kqmRotationView(teamOpt)
        const job = kqmRotationEnergyInBackground(
          database,
          gender,
          i18n,
          teamId,
          tabOpt,
          members,
          draft,
          fixed
        )
        stop = job.cancel
        const { energy, rotationTime } = await job.result
        if (cancelled || !energy) return
        const calculator = kqmAutomaticCalculator(
          members,
          tabOpt,
          energy,
          rotationTime || tabOpt.rotationTime || 20
        )
        return {
          calculator,
          burstEvery: kqmBurstEvery({ ...kqm, energyCalculator: calculator }),
          minEr: kqmEnergyEstimate(keys, calculator, kqm).targets,
        }
      }
      const result = await teamRotationEnergyAsync(
        {
          database,
          teamId,
          members,
          gender,
          names,
          team: ownTeam,
          text: draft.text,
          saved: draft,
          fixed,
        },
        () => cancelled
      )
      if (cancelled || !result?.energy) return
      const calculator = automaticEnergyCalculator(
        keys,
        teamOpt.energyCalculator,
        result.rotationTime || teamOpt.rotationTime || 20,
        teamOpt.onField ?? keys[0],
        ownTeam.constellations,
        result.energy
      )
      return {
        calculator,
        burstEvery: teamBurstEvery({
          ...teamOpt,
          energyCalculator: calculator,
        }),
      }
    }
    // A full ER measurement can take several plays. Let rapid text edits and menu picks settle.
    const timer = setTimeout(() => {
      void measure()
        .catch(() => undefined)
        .then((energy) => {
          if (!cancelled) setWorked({ key, energy })
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
      stop?.()
    }
  }, [database, teamId, gender, i18n, key, settled])
  const energy = settled ? worked.energy : undefined
  // (attacks edited by hand: the tab plays them as they are and works out no Energy for its saved
  // rotation, so no `energyRotation` would end the wait)
  const handEdited =
    readStored(database, manualAttacksKey(rotationIdOf(teamId, kqm))) === '1' ||
    (!!kqm && editedByHand(database, teamId, true))
  const savedPending =
    automatic && !changed && !!written && !handEdited && !tab.energyRotation
  const pending = changed ? !settled : savedPending
  return {
    automatic,
    calculator,
    pending,
    failed: settled && !energy,
    retry: () => setWorked(undefined),
    fixed,
    burstEvery: !automatic
      ? undefined
      : changed || savedPending
        ? (energy?.burstEvery ?? fixed)
        : kqm
          ? kqmBurstEvery(kqm)
          : teamBurstEvery(teamOpt),
    energy: (changed && !energy) || savedPending ? ('stale' as const) : energy,
  }
}
