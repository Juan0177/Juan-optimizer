// juanlab: find the best teams, the dialog's work outside rendering: the data, the main's rolls, the search
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { yieldToPage } from '@genshin-optimizer/gi/rotation-search'
import {
  holdDatabases,
  selectableCharacterKeys,
} from '@genshin-optimizer/gi/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { comboMainMember } from '../kqmVersionCombos'
import { searchSnapshot } from './candidateTeam'
import type { KeptResult, MadeFrom } from './keptResult'
import { dataStamp, isChanged, keepResult, keptResult } from './keptResult'
import { searchMainRolls } from './mainRolls'
import type { MemberSource } from './memberSource'
import { isMine, memberConstellation, memberSource } from './memberSource'
import type { RotationLibrary } from './rotationLibrary'
import { loadRotationLibrary } from './rotationLibrary'
import type {
  BestTeamsOutcome,
  BestTeamsProgress,
  FindBestTeamsArgs,
} from './search'
import { findBestTeams } from './search'
import type { MainRolls } from './usefulRolls'
import { weaponSettingsKey } from './weaponSettings'

let last: Promise<unknown> = Promise.resolve()
/**
 * One at a time, also across a dialog closed and opened again: each ends by letting the engine's
 * workers go, which the next would be using. Meanwhile no other tab or device changes the databases
 * here (`holdDatabases`): what is found could not be saved
 */
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = last.then(async () => {
    const letGo = holdDatabases()
    try {
      return await job()
    } finally {
      letGo()
    }
  })
  last = next.catch(() => undefined)
  return next
}

/** What the dialog reads once open, after its first paint */
export interface SearchData {
  /** A copy of the database as the search reads it */
  snapshot: ArtCharDatabase
  /** The main of the written rotation, else the first member */
  main: CharacterKey | undefined
  /** Whose build each character would join with */
  sources: Map<CharacterKey, MemberSource>
}

/**
 * The snapshot first, then the rotation library (null: it could not be loaded). `failed`: the
 * snapshot could not be read, until `retry`
 */
export function useSearchData(teamId: string, kqm: boolean) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [data, setData] = useState<SearchData>()
  const [library, setLibrary] = useState<RotationLibrary | null>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // (`attempt`: another one reads it again)
  useEffect(() => {
    let gone = false
    void (async () => {
      await yieldToPage()
      if (gone) return
      try {
        const snapshot = searchSnapshot(database, teamId, kqm)
        const main = comboMainMember(snapshot, teamId, { i18n, gender })
        const sources = new Map(
          selectableCharacterKeys.map((k) => [
            k,
            memberSource(snapshot, k, teamId),
          ])
        )
        setData({ snapshot, main, sources })
      } catch (e) {
        console.error(e)
        setFailed(true)
        return
      }
      const loaded = await loadRotationLibrary().catch((e) => {
        console.error(e)
        return null
      })
      if (!gone) setLibrary(loaded)
    })()
    return () => {
      gone = true
    }
  }, [database, teamId, kqm, i18n, gender, attempt])
  const retry = useCallback(() => {
    setFailed(false)
    setData(undefined)
    setLibrary(undefined)
    setAttempt((n) => n + 1)
  }, [])
  return { data, library, failed, retry }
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
  | 'main'
  | 'pool'
  | 'locked'
  | 'standard'
  | 'rollKey'
  | 'constellations'
  | 'mode'
  | 'weapons'
>

/** What results were made with, to tell when they are not of the current choice */
export const choiceKey = ({
  main,
  pool,
  locked,
  rollKey,
  constellations = {},
  mode = 'mixed',
  weapons,
}: SearchChoice) =>
  [
    main,
    [...pool].sort().join(),
    [...locked].sort().join(),
    mode,
    // (neither changes anything where no TC build is made)
    ...(isMine(mode) ? [] : [rollKey, weaponSettingsKey(weapons)]),
    // (one of a character left out changes nothing)
    [main, ...pool]
      .flatMap((k) =>
        constellations[k] === undefined ? [] : [`${k}${constellations[k]}`]
      )
      .sort()
      .join(),
  ].join('|')

/** What a search was made from, for the picture of its results */
export interface SearchUsed extends SearchChoice {
  /** The constellation each of the main and the pool was considered at */
  playedAt: Partial<Record<CharacterKey, number>>
}

/** (a real build keeps its own: `SearchChoice.constellations` has none for it) */
const usedOf = (
  database: ArtCharDatabase,
  choice: SearchChoice,
  teamId: string
): SearchUsed => ({
  ...choice,
  playedAt: Object.fromEntries(
    [choice.main, ...choice.pool].map((k) => [
      k,
      choice.constellations?.[k] ??
        memberConstellation(database, k, teamId, choice.mode),
    ])
  ),
})

export type SearchState =
  | { kind: 'idle' }
  | { kind: 'failed' }
  | { kind: 'running'; progress?: BestTeamsProgress; stopping?: boolean }
  | {
      kind: 'done'
      outcome: BestTeamsOutcome
      choice: string
      used: SearchUsed
      at: number
      made: MadeFrom
      /** The data it was made from is no longer the same */
      changed: boolean
    }

/** Stopped before it could start */
const notStarted = (rollKey: string): BestTeamsOutcome => ({
  rows: [],
  tried: 0,
  left: {
    noRotation: 0,
    conflicts: 0,
    failed: 0,
    noWeapon: 0,
    noPieces: 0,
    notTried: 0,
    outOfTime: 0,
  },
  interrupted: true,
  budgetCut: false,
  close: 0,
  rollKey,
})

/**
 * One search at a time; closing the dialog cancels it. A finished one is kept (`keptResult`) and
 * shown again at the next opening: `before`, with the main it was made for
 */
export function useSearch(teamId: string, kqm: boolean) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [before] = useState(() =>
    keptResult(database, teamId, kqm, i18n.language)
  )
  const [state, setState] = useState<SearchState>(() =>
    before
      ? {
          kind: 'done',
          outcome: before.outcome,
          choice: before.choice,
          used: before.used,
          at: before.at,
          made: before.made,
          changed: isChanged(database, teamId, before.made),
        }
      : { kind: 'idle' }
  )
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
      const { language } = i18n
      run.current = own
      const set = (next: SearchState) => {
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
          const data = dataStamp(database, teamId, choice.mode)
          const used = usedOf(database, choice, teamId)
          const outcome = await findBestTeams({
            ...choice,
            database,
            openTeamId: teamId,
            kqmTab: kqm,
            library: rotations,
            gender,
            i18n,
            isCancelled: () => own.cancelled,
            onProgress: (progress) =>
              set({ kind: 'running', progress, stopping: own.cancelled }),
          })
          return { data, used, outcome }
        })
        const result = {
          outcome: found?.outcome ?? notStarted(choice.rollKey),
          choice: choiceKey(choice),
          used: found?.used ?? usedOf(database, choice, teamId),
          at: performance.now(),
          // (stopped before it started: it has no rows)
          made: { data: found?.data ?? '', mode: choice.mode },
        }
        if (found && !found.outcome.interrupted && !own.gone)
          keepResult(database, teamId, kqm, {
            ...result,
            language,
          } satisfies KeptResult)
        set({
          kind: 'done',
          ...result,
          changed: !!found && isChanged(database, teamId, result.made),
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
  /** The data is found changed since, by a save */
  const markChanged = useCallback(
    () => setState((s) => (s.kind === 'done' ? { ...s, changed: true } : s)),
    []
  )
  return { state, start, stop, before, markChanged }
}
