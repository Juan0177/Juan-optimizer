// juanlab: three teams for Stygian Onslaught, the last finished search kept in memory until the page reloads, and the teams it was saved as
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { MadeFrom } from '../keptResult'
import type { ThreeOutcome, ThreeUsed } from './types'

export interface KeptThree {
  /** The choices it was made with (`threeChoiceKey`) */
  choice: string
  outcome: ThreeOutcome
  /** When it ended (`performance.now()`) */
  at: number
  made: MadeFrom
  /** Absent: stopped before it could start */
  used?: ThreeUsed
  /** The language its rotations name the characters in */
  language: string
}

let kept:
  | (KeptThree & {
      /** (weak: a database replaced by an import is not held) */
      database: WeakRef<ArtCharDatabase>
    })
  | undefined

/** One result only, of its database and language: the same whichever team the dialog is opened from */
export function keepThree(database: ArtCharDatabase, result: KeptThree) {
  kept = { ...result, database: new WeakRef(database) }
}

export const keptThree = (
  database: ArtCharDatabase,
  language: string
): KeptThree | undefined =>
  kept?.database.deref() === database && kept.language === language
    ? kept
    : undefined

/** (weak: as long as the outcome is shown or kept) */
const saved = new WeakMap<ThreeOutcome, readonly string[]>()
const saving = new WeakMap<ThreeOutcome, Promise<string[]>>()

/**
 * The teams this very outcome was saved as, '' for one no longer there; undefined: never saved, or
 * none is left
 */
export function savedThree(
  database: ArtCharDatabase,
  outcome: ThreeOutcome
): string[] | undefined {
  const ids = saved
    .get(outcome)
    ?.map((id) => (database.teams.get(id) ? id : ''))
  return ids?.some((id) => id) ? ids : undefined
}

/** Its save under way, if any: ends once the results are said to be of the data it leaves */
export const savingThree = (
  outcome: ThreeOutcome
): Promise<string[]> | undefined => saving.get(outcome)

/** One save at a time, also across a dialog closed and opened again; not while its teams are there */
export function saveThreeOnce(
  database: ArtCharDatabase,
  outcome: ThreeOutcome,
  save: (outcome: ThreeOutcome) => Promise<string[]>
): Promise<string[]> {
  const before = savedThree(database, outcome)
  if (before) return Promise.resolve(before)
  const already = saving.get(outcome)
  if (already) return already
  const made = save(outcome)
    .then((ids) => {
      saved.set(outcome, ids)
      return ids
    })
    .finally(() => saving.delete(outcome))
  saving.set(outcome, made)
  return made
}
