// juanlab: find the best teams, the dialog's work outside rendering: the main's rolls, the search
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { comboMainMember } from '../kqmVersionCombos'
import { yieldToPage } from '../yieldToPage'
import { searchSnapshot } from './candidateTeam'
import { searchMainRolls } from './mainRolls'
import type { RotationLibrary } from './rotationLibrary'
import { loadRotationLibrary } from './rotationLibrary'
import type {
  BestTeamsOutcome,
  BestTeamsProgress,
  FindBestTeamsArgs,
} from './search'
import { findBestTeams } from './search'
import type { MainRolls } from './usefulRolls'

let last: Promise<unknown> = Promise.resolve()
/**
 * One at a time, also across a dialog closed and opened again: each ends by letting the engine's
 * workers go, which the next would be using
 */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = last.then(job)
  last = next.catch(() => undefined)
  return next
}

/** What the dialog reads once open, after its first paint */
export interface SearchData {
  /** A copy of the database as the search reads it */
  snapshot: ArtCharDatabase
  /** The main of the written rotation, else the first member */
  main: CharacterKey | undefined
}

/** The snapshot first, then the rotation library (null: it could not be loaded) */
export function useSearchData(teamId: string, kqm: boolean) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [data, setData] = useState<SearchData>()
  const [library, setLibrary] = useState<RotationLibrary | null>()
  useEffect(() => {
    let gone = false
    void (async () => {
      await yieldToPage()
      if (gone) return
      const snapshot = searchSnapshot(database, teamId, kqm)
      setData({
        snapshot,
        main: comboMainMember(snapshot, teamId, { i18n, gender }),
      })
      const loaded = await loadRotationLibrary().catch((e) => {
        console.error(e)
        return null
      })
      if (!gone) setLibrary(loaded)
    })()
    return () => {
      gone = true
    }
  }, [database, teamId, kqm, i18n, gender])
  return { data, library }
}

/** The main's useful rolls, worked out in the background; `undefined` while they are not known */
export function useMainRolls(args: {
  teamId: string
  kqm: boolean
  main: CharacterKey | undefined
  library: RotationLibrary | null | undefined
}): { rolls: MainRolls | undefined } | undefined {
  const { teamId, kqm, main, library } = args
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [found, setFound] = useState<{
    main: CharacterKey
    rolls: MainRolls | undefined
  }>()
  useEffect(() => {
    if (!main || library === undefined) return undefined
    let late = false
    void (async () => {
      await yieldToPage()
      const rolls = await inTurn(async () =>
        late
          ? undefined
          : searchMainRolls({
              database,
              openTeamId: teamId,
              kqmTab: kqm,
              main,
              library: library ?? {},
              gender,
              i18n,
            })
      ).catch((e) => {
        console.error(e)
        return undefined
      })
      if (!late) setFound({ main, rolls })
    })()
    return () => {
      late = true
    }
  }, [database, teamId, kqm, main, library, gender, i18n])
  return found && found.main === main ? found : undefined
}

export type SearchChoice = Pick<
  FindBestTeamsArgs,
  'main' | 'pool' | 'locked' | 'standard' | 'rollKey'
>

/** What results were made with, to tell when they are not of the current choice */
export const choiceKey = ({ main, pool, locked, rollKey }: SearchChoice) =>
  [main, [...pool].sort().join(), [...locked].sort().join(), rollKey].join('|')

export type SearchState =
  | { kind: 'idle' }
  | { kind: 'failed' }
  | { kind: 'running'; progress?: BestTeamsProgress; stopping?: boolean }
  | { kind: 'done'; outcome: BestTeamsOutcome; choice: string; at: number }

/** One search at a time; closing the dialog cancels it */
export function useSearch(teamId: string, kqm: boolean) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [state, setState] = useState<SearchState>({ kind: 'idle' })
  const run = useRef<{ cancelled: boolean; gone: boolean }>()
  useEffect(
    () => () => {
      if (run.current) run.current.cancelled = run.current.gone = true
    },
    []
  )
  const start = useCallback(
    async (choice: SearchChoice, library: RotationLibrary | null) => {
      if (run.current && !run.current.gone) return
      const own = { cancelled: false, gone: false }
      run.current = own
      const set = (next: SearchState) => {
        if (!own.gone) setState(next)
      }
      set({ kind: 'running' })
      try {
        await yieldToPage()
        const outcome = await inTurn(async () =>
          findBestTeams({
            ...choice,
            database,
            openTeamId: teamId,
            kqmTab: kqm,
            // (not loaded at opening: tried again)
            library: library ?? (await loadRotationLibrary()),
            gender,
            i18n,
            isCancelled: () => own.cancelled,
            onProgress: (progress) =>
              set({ kind: 'running', progress, stopping: own.cancelled }),
          })
        )
        set({
          kind: 'done',
          outcome,
          choice: choiceKey(choice),
          at: performance.now(),
        })
      } catch (e) {
        if (!own.gone) console.error(e)
        set({ kind: 'failed' })
      }
      own.gone = true
    },
    [database, teamId, kqm, gender, i18n]
  )
  const stop = useCallback(() => {
    if (run.current) run.current.cancelled = true
    setState((s) => (s.kind === 'running' ? { ...s, stopping: true } : s))
  }, [])
  return { state, start, stop }
}
