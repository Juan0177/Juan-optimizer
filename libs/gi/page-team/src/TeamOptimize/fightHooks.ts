import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type { EvaluationSettings } from '@genshin-optimizer/engine/optimizers/team'
import type {
  FightApplications,
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { CocoonEvaluations } from '@genshin-optimizer/gi/team-play'
import {
  cocoonEvaluations,
  fightApplications,
} from '@genshin-optimizer/gi/team-play'
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useMemberNames, useSimTeam } from './rotationReplay'
import {
  rotationIdOf,
  useAppliedRotation,
  useRotationSettings,
} from './rotationStore'

/**
 * The team's written rotation, played: the gauge units it applies per second, by element (its hits
 * that apply their element through their ICD, as the reactions count them), and its Electro hits
 * by kind. No written rotation (or `enabled` off): undefined.
 */
export function useRotationApplications(
  teamId: string,
  members: TeamOptMember[],
  enabled: boolean,
  kqm?: TeamOptKqm,
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>,
  /**
   * juanlab: what the KQM builds' damage is worked out with, for the first rotation's attacks to
   * carry what differs from it (one object while the builds stay)
   */
  kqmOverrides?: TeamDataOverrides
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (the tab's own rotation: Team optimize's, or KQM's)
  const rid = rotationIdOf(teamId, kqm)
  const applied = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  const team = useSimTeam(members, kqm, kqmBuilds)
  const names = useMemberNames(members)
  const isKqm = !!kqm
  const rosterKey = members
    .map((m) => `${m.characterKey}:${m.teamCharId}`)
    .join(',')
  const teamConditional = database.teams.get(teamId)?.conditional
  const condsSig = useMemo(
    () =>
      JSON.stringify([
        teamConditional,
        members.map((m) => database.teamChars.get(m.teamCharId)?.conditional),
      ]),
    [teamConditional, members, database]
  )
  const inputsRef = useRef({ team, names, members, timing, frameData })
  inputsRef.current = { team, names, members, timing, frameData }
  const simKey = useMemo(
    () =>
      enabled && applied.trim()
        ? JSON.stringify([
            isKqm,
            applied,
            opener,
            timing,
            frameData,
            team,
            names,
            rosterKey,
            condsSig,
            teamId,
            gender,
          ])
        : '',
    [
      enabled,
      isKqm,
      applied,
      opener,
      timing,
      frameData,
      team,
      names,
      rosterKey,
      condsSig,
      teamId,
      gender,
    ]
  )
  // (played asynchronously after paint so clicks and build saves never stall on rotation replays)
  const [applications, setApplications] = useState<
    FightApplications | undefined
  >()
  useEffect(() => {
    if (!simKey) {
      setApplications(undefined)
      return undefined
    }
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled) return
      const {
        team: activeTeam,
        names: activeNames,
        members: activeMembers,
        timing: activeTiming,
        frameData: activeFrameData,
      } = inputsRef.current
      void (async () => {
        try {
          const next = await fightApplications(
            {
              kqm: isKqm,
              text: applied,
              opener,
              timing: activeTiming,
              frameData: activeFrameData,
              team: activeTeam,
              names: activeNames,
              members: activeMembers,
              database,
              teamId,
              gender,
              calculation: kqmOverrides,
              buildConditionals: kqmOverrides,
            },
            {
              isCancelled: () => cancelled,
              pause: () => new Promise((resolve) => setTimeout(resolve, 0)),
            }
          )
          if (!cancelled) startTransition(() => setApplications(next))
        } catch (e) {
          // (a rotation that cannot be played: no applications counted)
          console.warn('[fight] rotation applications', e)
          if (!cancelled) startTransition(() => setApplications(undefined))
        }
      })()
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [simKey, isKqm, applied, opener, database, teamId, gender, kqmOverrides])
  return simKey ? applications : undefined
}

/**
 * `cocoonEvaluations` of the damage shown (`settings`; undefined: another enemy, none), computed
 * after a pause (a team's formulas take a moment)
 */
export function useCocoonEvaluations(
  teamId: string,
  settings: EvaluationSettings | undefined,
  {
    cocoon = true,
    opening,
    steady,
  }: Parameters<typeof cocoonEvaluations>[4] = {}
): CocoonEvaluations | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const deferred = useDeferredValue(settings)
  const [out, setOut] = useState<{
    settings: EvaluationSettings
    value: CocoonEvaluations
  }>()
  useEffect(() => {
    if (!deferred) return undefined
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (fn: () => void, ms: number) => {
      timer = setTimeout(() => {
        if (!cancelled) fn()
      }, ms)
    }
    // Yield between evaluations so up to six full team-rotation runs never freeze the main thread.
    schedule(() => {
      try {
        const { value, steps } = cocoonEvaluations(
          database,
          teamId,
          gender,
          deferred,
          { cocoon, opening, steady }
        )
        let idx = 0
        const runNext = () => {
          if (cancelled) return
          try {
            steps[idx++]?.()
            if (idx < steps.length) schedule(runNext, 0)
            else startTransition(() => setOut({ settings: deferred, value }))
          } catch (e) {
            console.warn('[fight] cocoon evaluations', e)
          }
        }
        runNext()
      } catch (e) {
        console.warn('[fight] cocoon evaluations', e)
      }
    }, 150)
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [database, teamId, gender, deferred, cocoon, opening, steady])
  // (only for the settings asked: an older team's stay out)
  return settings && out?.settings === settings ? out.value : undefined
}
