import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { kqmEnergyEstimate } from './energyEstimate'
import {
  kqmAutomaticCalculator,
  kqmRotationEnergyInBackground,
} from './kqmEnergy'
import { teamRotationEnergyAsync } from './rotationReplay'
import { playedRotationKey } from './rotationStore'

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

/**
 * Automatic ER for the writer's draft. The tab's saved Burst cadence and ER are the applied
 * rotation's: a draft that differs from it plays as written, its Energy not shown, until "Refresh
 * ER" works out its own in a worker (`measuredEnergy`), as the tab would once it is used. Manual ER:
 * nothing to work out (every Burst plays, the targets are the ones typed).
 */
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
  const teamOpt = useTeam(teamId)?.teamOpt
  const automatic = kqm
    ? kqm.energySource === 'calculator'
    : teamOpt?.energySource === 'calculator'
  const draftKey = playedRotationKey(
    draft.text,
    draft.opener,
    draft.timing,
    draft.frameData
  )
  const changed =
    automatic &&
    !!draftKey &&
    draftKey !==
      playedRotationKey(
        applied.text,
        applied.opener,
        applied.timing,
        applied.frameData
      )
  const [worked, setWorked] = useState<DraftEnergy & { key: string }>()
  const [working, setWorking] = useState<string>()
  const cancel = useRef<() => void>()
  useEffect(() => () => cancel.current?.(), [])
  const latest = useRef({ draft, members, names, ownTeam, teamOpt, kqm })
  latest.current = { draft, members, names, ownTeam, teamOpt, kqm }
  /** Automatic ER worked out for a rotation, in a worker (undefined: cancelled or failed) */
  const workOut = useCallback(
    (draft: WriterRotation, key: string) =>
      new Promise<DraftEnergy | undefined>((resolve) => {
        const {
          members,
          names,
          ownTeam,
          teamOpt: saved,
          kqm: savedKqm,
        } = latest.current
        // (what is saved now: a cadence just set to Auto is no longer hand-set)
        const teamOpt = database.teams.get(teamId)?.teamOpt ?? saved
        const kqm = savedKqm && teamOpt?.kqm
        if (!teamOpt) return resolve(undefined)
        cancel.current?.()
        let cancelled = false
        setWorking(key)
        const keys = members.map((m) => m.characterKey)
        const done = (next: DraftEnergy | undefined) => {
          if (cancelled) return resolve(undefined)
          setWorking(undefined)
          resolve(next)
        }
        if (kqm) {
          const tabOpt = { ...teamOpt, kqm }
          const job = kqmRotationEnergyInBackground(
            database,
            gender,
            i18n,
            teamId,
            tabOpt,
            members,
            draft,
            handSetCadences(kqm.energyCalculator)
          )
          cancel.current = () => {
            cancelled = true
            job.cancel()
          }
          void job.result.then(({ energy, rotationTime }) => {
            const calculator = kqmAutomaticCalculator(
              members,
              tabOpt,
              energy,
              (energy && rotationTime) || (teamOpt.rotationTime ?? 20)
            )
            done({
              calculator,
              burstEvery: kqmBurstEvery({
                ...kqm,
                energySource: 'calculator',
                energyCalculator: calculator,
              }),
              minEr: kqmEnergyEstimate(keys, calculator, kqm).targets,
            })
          })
          return
        }
        cancel.current = () => {
          cancelled = true
        }
        void teamRotationEnergyAsync(
          {
            database,
            teamId,
            members,
            gender,
            names,
            team: ownTeam,
            text: draft.text,
            saved: {
              opener: draft.opener,
              timing: draft.timing,
              frameData: draft.frameData,
            },
            fixed: handSetCadences(teamOpt.energyCalculator),
          },
          () => cancelled
        )
          .catch(() => undefined)
          .then((result) => {
            const calculator = automaticEnergyCalculator(
              keys,
              teamOpt.energyCalculator,
              result?.rotationTime || (teamOpt.rotationTime ?? 20),
              teamOpt.onField ?? keys[0],
              ownTeam.constellations,
              result?.energy
            )
            done({
              calculator,
              burstEvery: teamBurstEvery({
                ...teamOpt,
                energySource: 'calculator',
                energyCalculator: calculator,
              }),
            })
          })
      }),
    [database, gender, i18n, teamId]
  )
  const refresh = useCallback(() => {
    if (!draftKey) return
    const { draft } = latest.current
    void workOut(draft, draftKey).then(
      (next) => next && setWorked({ key: draftKey, ...next })
    )
  }, [workOut, draftKey])
  const ready = changed && worked?.key === draftKey
  // (a cadence set by hand plays in the draft at once, worked out or not)
  const handSet = handSetCadences(
    kqm ? kqm.energyCalculator : teamOpt?.energyCalculator
  )
  const draftCadence = (worked?: BurstEvery) =>
    worked || handSet ? { ...worked, ...handSet } : undefined
  return {
    /** The draft is not the applied rotation, and Automatic ER is not worked out for it yet */
    outOfDate: changed && !ready,
    working: changed && working === draftKey,
    refresh,
    workOut,
    /** The Burst cadence to play the draft with */
    burstEvery: !automatic
      ? undefined
      : !changed
        ? kqm
          ? kqmBurstEvery(kqm)
          : teamBurstEvery(teamOpt)
        : draftCadence(ready ? worked?.burstEvery : undefined),
    /** The draft's own Automatic ER (none: the tab's saved one is the draft's) */
    energy: ready ? worked : undefined,
  }
}
