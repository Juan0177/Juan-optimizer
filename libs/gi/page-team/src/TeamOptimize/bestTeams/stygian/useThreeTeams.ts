// juanlab: three teams for Stygian Onslaught, the search as its page runs it: started, stopped, its results
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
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
import type { ThreeRun } from './threeRun'
import {
  beginThree,
  latestThree,
  onThree,
  setThree,
  stopThree,
} from './threeRun'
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
      /** Its save from before the page was left: still under way, or failed since */
      save?: 'saving' | 'failed'
    }

const IDLE: ThreeState = { kind: 'idle' }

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

type DoneState = Extract<ThreeState, { kind: 'done' }>

/** The latest search's state, else the last finished one's: as a page just opened finds them */
function stateAtOpening(
  database: ArtCharDatabase,
  language: string
): ThreeState {
  const run = latestThree()
  const own = run?.database.deref() === database ? run : undefined
  if (own?.state.kind === 'running') return own.state
  const before =
    own?.state.kind === 'done' && own.language === language
      ? own.state
      : keptThree(database, language)
  if (!before) return own?.state.kind === 'failed' ? own.state : IDLE
  const { outcome, choice, at, made } = before
  const saving = !!savingThree(outcome)
  return {
    kind: 'done',
    outcome,
    choice,
    at,
    made,
    // (what a save has written so far is no change: known once it ends)
    changed:
      // (stopped before it started: it has no rows)
      !!made.data && !saving && made.data !== dataStamp(database, NO_TEAM),
    ...(saving && { save: 'saving' }),
  }
}

/** The data of every result there is for this database, shown or not, and of a search under way */
export const threeMade = (
  database: ArtCharDatabase,
  language: string
): MadeFrom[] => {
  const run = latestThree()
  const kept = keptThree(database, language)?.made
  return [
    ...new Set([
      ...(run?.made && run.database.deref() === database ? [run.made] : []),
      ...(kept ? [kept] : []),
    ]),
  ]
}

/**
 * One search at a time, with "One team"'s too (`inTurn`); it goes on with its page left (`threeRun`),
 * and is shown again at the next opening, as is the last finished one (`keptThree`)
 */
export function useThreeTeams() {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const { language } = i18n
  /** The latest search's state as last shown */
  const seen = useRef<ThreeState>()
  const [state, setState] = useState<ThreeState>(() => {
    seen.current = latestThree()?.state
    return stateAtOpening(database, language)
  })
  useEffect(() => {
    const show = () => {
      const run = latestThree()
      if (!run || run.state === seen.current) return
      seen.current = run.state
      if (run.database.deref() === database) setState(run.state)
    }
    // (it may have gone on between the first drawing and now)
    show()
    return onThree(show)
  }, [database])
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
  const start = useCallback(
    async (choice: ThreeChoice, library: RotationLibrary | null) => {
      const before = latestThree()
      // (another database's is stopped, or this one would wait for it)
      if (
        before?.state.kind === 'running' &&
        before.database.deref() === database
      )
        return
      const own: ThreeRun = {
        database: new WeakRef(database),
        language,
        cancelled: false,
        state: { kind: 'running' },
      }
      beginThree(own)
      try {
        await yieldToPage()
        const outcome = await inTurn(async () => {
          // (not loaded at opening: tried again)
          const rotations =
            library ?? (own.cancelled ? {} : await loadRotationLibrary())
          // (stopped while it waited: not even a copy of the database is made)
          if (own.cancelled) return undefined
          own.made = { data: dataStamp(database, NO_TEAM) }
          return findThreeTeams({
            ...choice,
            database,
            library: rotations,
            gender,
            i18n,
            isCancelled: () => own.cancelled,
            onProgress: (progress) =>
              setThree(own, {
                kind: 'running',
                progress,
                stopping: own.cancelled,
              }),
          })
        })
        const result = {
          outcome: outcome ?? notStarted(choice.difficulty),
          choice: threeChoiceKey(choice),
          at: performance.now(),
          // (stopped before it started: it has no rows)
          made: own.made ?? { data: '' },
        }
        if (outcome && !outcome.interrupted)
          keepThree(database, { ...result, language })
        setThree(own, {
          kind: 'done',
          ...result,
          changed:
            !!outcome && result.made.data !== dataStamp(database, NO_TEAM),
        } satisfies DoneState)
      } catch (e) {
        console.error(e)
        setThree(own, { kind: 'failed' })
      }
    },
    [database, gender, i18n, language]
  )
  /** The data is found changed since, by a save */
  const markChanged = useCallback(
    () => setState((s) => (s.kind === 'done' ? { ...s, changed: true } : s)),
    []
  )
  return { state, start, stop: stopThree, markChanged }
}
