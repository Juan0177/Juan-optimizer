import type { EvaluationSettings } from '@genshin-optimizer/engine/optimizers/team'
import {
  memberTargetSettings,
  previewEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import type { BuffRef, MemberPageState } from '@genshin-optimizer/engine/team'
import {
  memberPage,
  ownPageState,
  setBuffsByHand,
  withStateSet,
} from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptBuffState } from '@genshin-optimizer/gi/db'
import { teamRotationScope } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { DataContext, showUndoToast } from '@genshin-optimizer/gi/ui'
import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRotationTarget } from '../CharacterDisplay/RotationTarget'
import { atBest, statesToTry } from './BuffSwitches'
import type { BuffEntry } from './entries'
import { buffEntries } from './entries'
import { useBuffsByHand } from './useBuffsByHand'

/** A buff to set for a member's own pages, and its state there */
export interface PageBuff {
  entry: BuffEntry & { ref: BuffRef }
  state: MemberPageState
}

/**
 * The buffs the open member's pages count, but for its own artifact sets' (under Artifact sets):
 * those are among them only once set by hand, as by the Team tab's switches
 */
export function usePageBuffs(wanted = true): PageBuff[] {
  const database = useDatabase()
  const {
    teamId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const { teamData } = useContext(DataContext)
  // (in the states `teamData` has them)
  return useMemo(() => {
    const page = wanted && memberPage(database, teamId, characterKey)
    if (!page) return []
    return buffEntries(teamData).flatMap(({ entries }) =>
      entries.flatMap((entry) => {
        const { ref, owner, item } = entry
        if (!ref) return []
        const state = ownPageState(page.stateOf(ref))
        const ownSet =
          owner === characterKey &&
          allArtifactSetKeys.includes(item as ArtifactSetKey)
        return ownSet && !state.byHand
          ? []
          : [{ entry: { ...entry, ref }, state }]
      })
    )
  }, [database, teamId, characterKey, teamData, wanted])
}

/** Those of them that are set by hand */
export function usePageBuffsByHand(): PageBuff[] {
  const {
    teamId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  return usePageBuffs(!!useBuffsByHand(teamId, characterKey).length).filter(
    ({ state }) => state.byHand
  )
}

/** Has every buff follow the rotation again for the open member, with an Undo */
export function useResetBuffs() {
  const database = useDatabase()
  const { t } = useTranslation('page_team')
  const {
    teamId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  return useCallback(() => {
    const before = database.teams.get(teamId)?.buffsByHand?.[characterKey] ?? []
    setBuffsByHand(
      database,
      teamId,
      characterKey,
      before.map((ref) => ({ ref, value: undefined }))
    )
    showUndoToast({
      message: t('buffs.allReset', 'Team buffs reset'),
      undo: () =>
        database.teams.set(teamId, (team) => {
          team.buffsByHand = { ...team.buffsByHand, [characterKey]: before }
        }),
    })
  }, [database, teamId, characterKey, t])
}

/** How often what is worked out is shown (ms) */
const SHOWN_EVERY = 250

export interface TargetWorth {
  /** What each buff adds to the target at best, by its key (null: cannot be told) */
  worth: ReadonlyMap<string, number | null>
  /** How far what is set by hand changes it, as a part of it (undefined until it is known) */
  change: number | undefined
}
const NOTHING: TargetWorth = {
  worth: new Map(),
  change: undefined,
}

/** What each of `buffs` is worth for the open member's optimization target, one after the other */
export function useTargetWorth(buffs: readonly PageBuff[]): TargetWorth {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamId,
    teamChar: { key: characterKey, optConfigId },
  } = useContext(TeamCharacterContext)
  const target = useOptConfig(optConfigId)?.optimizationTarget
  const scope = teamRotationScope(target)
  const rotation = useRotationTarget()
  const settings = scope ? rotation?.settings : undefined
  const untold = !target || !!rotation?.issue
  const waits = !!scope && !settings
  const byHand = useBuffsByHand(teamId, characterKey)
  const [found, setFound] = useState<
    TargetWorth & { target?: string; byHand?: readonly TeamOptBuffState[] }
  >(NOTHING)
  const targetKey = `${characterKey}|${target?.join('|')}`
  useEffect(() => {
    if (untold || waits || !buffs.length) return undefined
    let cancelled = false
    const damage = async (states: readonly TeamOptBuffState[]) => {
      const evaluation = await evaluate(states).catch(() => undefined)
      return scope === 'member'
        ? evaluation?.members[characterKey]
        : evaluation?.total
    }
    const evaluate = async (states: readonly TeamOptBuffState[]) => {
      const of: EvaluationSettings | undefined = memberTargetSettings(
        database,
        teamId,
        characterKey,
        states,
        settings
      )
      return (
        of && previewEvaluation(database, teamId, gender, of, () => cancelled)
      )
    }
    const timer = setTimeout(async () => {
      const now = await damage(byHand)
      const automatic = byHand.length ? await damage([]) : now
      const change = now && automatic ? now / automatic - 1 : undefined
      const next = new Map<string, number | null>()
      const show = () =>
        setFound((before) => ({
          target: targetKey,
          byHand,
          change,
          // (those not worked out again yet, as they were)
          worth: new Map([
            ...(before.target === targetKey ? before.worth : []),
            ...next,
          ]),
        }))
      if (cancelled) return
      show()
      let shown = performance.now()
      for (const { entry, state } of buffs) {
        if (cancelled) return
        const damageIn = async (value: string) =>
          value === state.value
            ? now
            : damage(withStateSet(byHand, entry.ref, value))
        const off = await damageIn('')
        const changes: number[] = []
        if (off)
          for (const value of statesToTry(entry.states))
            changes.push(((await damageIn(value)) ?? off) / off - 1)
        next.set(entry.key, off === undefined ? null : atBest(changes))
        if (!cancelled && performance.now() - shown > SHOWN_EVERY) {
          show()
          shown = performance.now()
        }
      }
      if (!cancelled) show()
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    database,
    gender,
    teamId,
    characterKey,
    targetKey,
    scope,
    settings,
    untold,
    waits,
    buffs,
    byHand,
  ])
  return useMemo(
    () =>
      untold
        ? {
            worth: new Map(buffs.map(({ entry }) => [entry.key, null])),
            change: undefined,
          }
        : found.target !== targetKey
          ? NOTHING
          : found.byHand === byHand
            ? found
            : { ...found, change: undefined },
    [untold, buffs, found, targetKey, byHand]
  )
}
