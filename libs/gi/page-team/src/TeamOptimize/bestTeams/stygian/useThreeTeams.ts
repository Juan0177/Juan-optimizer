// juanlab: three teams for Stygian Onslaught, the search as the dialog runs it: started, stopped, its results
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { yieldToPage } from '../../yieldToPage'
import type { MadeFrom } from '../keptResult'
import { dataStamp } from '../keptResult'
import { rollChoiceKey } from '../rollChoice'
import type { RotationLibrary } from '../rotationLibrary'
import { loadRotationLibrary } from '../rotationLibrary'
import { inTurn } from '../useBestTeams'
import { keepThree, keptThree, savingThree } from './keptThree'
import type { FindThreeTeamsArgs } from './searchThree'
import { findThreeTeams } from './searchThree'
import type { ThreeOutcome, ThreeProgress } from './types'

/** The mode has no open team: what a team is made from does not depend on where it was opened */
export const NO_TEAM = ''

export type ThreeChoice = Pick<
  FindThreeTeamsArgs,
  'mains' | 'pool' | 'bosses' | 'difficulty' | 'roll' | 'constellations'
>

/** What results were made with, to tell when they are not of the current choice */
export const threeChoiceKey = ({
  mains,
  pool,
  bosses,
  difficulty,
  roll,
  constellations = {},
}: ThreeChoice) =>
  [
    [...mains].sort().join(),
    [...pool].sort().join(),
    bosses.map((b) => b.id).join(),
    difficulty,
    roll.kind === 'main' ? 'main' : rollChoiceKey(roll, undefined),
    // (one of a character left out changes nothing)
    [...mains, ...pool]
      .flatMap((k) =>
        constellations[k] === undefined ? [] : [`${k}${constellations[k]}`]
      )
      .sort()
      .join(),
  ].join('|')

export type ThreeState =
  | { kind: 'idle' }
  | { kind: 'failed' }
  | { kind: 'running'; progress?: ThreeProgress; stopping?: boolean }
  | {
      kind: 'done'
      outcome: ThreeOutcome
      /** `threeChoiceKey` */
      choice: string
      /** When it ended (`performance.now()`) */
      at: number
      made: MadeFrom
      /** The data it was made from is no longer the same */
      changed: boolean
      /** Its save from before the dialog closed: still under way, or failed since */
      save?: 'saving' | 'failed'
    }

/** Stopped before it could start */
const notStarted = (difficulty: ThreeChoice['difficulty']): ThreeOutcome => ({
  rows: [],
  beaten: 0,
  total: undefined,
  difficulty,
  worn: [],
  tried: 0,
  interrupted: true,
  budgetCut: false,
  without: [],
})

/**
 * One search at a time, with "One team"'s too (`inTurn`); closing the dialog cancels it. A finished one
 * is kept (`keptThree`) and shown again at the next opening
 */
export function useThreeTeams() {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [state, setState] = useState<ThreeState>(() => {
    const before = keptThree(database, i18n.language)
    const saving = !!before && !!savingThree(before.outcome)
    return before
      ? {
          kind: 'done',
          outcome: before.outcome,
          choice: before.choice,
          at: before.at,
          made: before.made,
          // (what a save has written so far is no change: known once it ends)
          changed: !saving && before.made.data !== dataStamp(database, NO_TEAM),
          ...(saving && { save: 'saving' }),
        }
      : { kind: 'idle' }
  })
  /** The results whose save was under way at opening */
  const [reopened] = useState(() =>
    state.kind === 'done' && state.save ? state : undefined
  )
  useEffect(() => {
    if (!reopened) return undefined
    const { outcome, made } = reopened
    let gone = false
    const end = (save?: 'failed') => {
      if (gone) return
      const changed = made.data !== dataStamp(database, NO_TEAM)
      setState((s) =>
        s.kind === 'done' && s.outcome === outcome ? { ...s, changed, save } : s
      )
    }
    // (none any more: it ended between the first drawing and now)
    Promise.resolve(savingThree(outcome)).then(
      () => end(),
      () => end('failed')
    )
    return () => {
      gone = true
    }
  }, [reopened, database])
  const run = useRef<{ cancelled: boolean; gone: boolean }>()
  useEffect(
    () => () => {
      if (run.current) run.current.cancelled = run.current.gone = true
    },
    []
  )
  const start = useCallback(
    async (choice: ThreeChoice, library: RotationLibrary | null) => {
      if (run.current && !run.current.gone) return
      const own = { cancelled: false, gone: false }
      const { language } = i18n
      run.current = own
      const set = (next: ThreeState) => {
        if (!own.gone) setState(next)
      }
      set({ kind: 'running' })
      try {
        await yieldToPage()
        const found = await inTurn(async () => {
          // (not loaded at opening: tried again)
          const rotations =
            library ?? (own.cancelled ? {} : await loadRotationLibrary())
          // (stopped while it waited: not even a copy of the database is made)
          if (own.cancelled) return undefined
          const data = dataStamp(database, NO_TEAM)
          const outcome = await findThreeTeams({
            ...choice,
            database,
            library: rotations,
            gender,
            i18n,
            isCancelled: () => own.cancelled,
            onProgress: (progress) =>
              set({ kind: 'running', progress, stopping: own.cancelled }),
          })
          return { data, outcome }
        })
        const result = {
          outcome: found?.outcome ?? notStarted(choice.difficulty),
          choice: threeChoiceKey(choice),
          at: performance.now(),
          // (stopped before it started: it has no rows)
          made: { data: found?.data ?? '' },
        }
        if (found && !found.outcome.interrupted && !own.gone)
          keepThree(database, { ...result, language })
        set({
          kind: 'done',
          ...result,
          changed: !!found && found.data !== dataStamp(database, NO_TEAM),
        })
      } catch (e) {
        if (!own.gone) console.error(e)
        set({ kind: 'failed' })
      }
      own.gone = true
    },
    [database, gender, i18n]
  )
  const stop = useCallback(() => {
    if (run.current) run.current.cancelled = true
    setState((s) => (s.kind === 'running' ? { ...s, stopping: true } : s))
  }, [])
  /** The data is found changed since, by a save */
  const markChanged = useCallback(
    () => setState((s) => (s.kind === 'done' ? { ...s, changed: true } : s)),
    []
  )
  return { state, start, stop, markChanged }
}
