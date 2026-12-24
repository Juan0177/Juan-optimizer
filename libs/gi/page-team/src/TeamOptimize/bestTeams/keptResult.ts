// juanlab: find the best teams, the last finished search kept in memory until the page reloads
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import type { BestTeamsOutcome } from './search'
import { shownRows } from './shownRows'

export interface KeptResult {
  main: CharacterKey
  /** The choices it was made with (`choiceKey`) */
  choice: string
  outcome: BestTeamsOutcome
  /** When it ended (`performance.now()`) */
  at: number
  /** The data it was made from (`dataStamp`) */
  data: string
}

let kept:
  | (KeptResult & {
      /** (weak: a database replaced by an import is not held) */
      database: WeakRef<ArtCharDatabase>
      teamId: string
      kqm: boolean
    })
  | undefined

/** One result only, of its database, open team and tab. Its rows are plain data, those shown only */
export function keepResult(
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  result: KeptResult
) {
  const { outcome } = result
  const rows = shownRows(outcome.rows).map(({ row }) => row)
  kept = {
    ...result,
    outcome: { ...outcome, rows },
    database: new WeakRef(database),
    teamId,
    kqm,
  }
}

export const keptResult = (
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean
): KeptResult | undefined =>
  kept?.database.deref() === database &&
  kept.teamId === teamId &&
  kept.kqm === kqm
    ? kept
    : undefined

/** What a tab records of a rotation by itself, when it is opened or played */
const RECORDED = ['Played', 'Copied']

/**
 * The data a search reads, in short: another one, another stamp. By content, so that a change
 * undone counts as none; without what changes no result (when a team was last touched, a lock)
 */
export function dataStamp(database: ArtCharDatabase, teamId: string): string {
  const { chars, weapons, arts, builds, teamChars, teams, gender } = database
  return hash(
    JSON.stringify(
      [
        gender,
        chars.entries,
        weapons.entries,
        arts.entries,
        builds.entries,
        teamChars.entries,
        // (of the other teams: their members, builds and rotations)
        teams.entries.map(([id, team]) =>
          id === teamId ? team : { ...team, teamOpt: undefined, id }
        ),
        writtenRotationOf(database, teamId),
        readStored(database, manualAttacksKey(teamId)),
      ],
      (key, value) =>
        key === 'lastEdit' || key === 'lock' || RECORDED.includes(key)
          ? undefined
          : value
    )
  )
}

/** 53 bits of a text (cyrb53) */
function hash(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909)
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909)
  return `${b >>> 0}.${a >>> 0}`
}

/** Saves a row: the team it makes is no change to the data its result comes from */
export async function saveKeepingResult(
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  save: () => void | Promise<void>
) {
  const result = keptResult(database, teamId, kqm)
  const current = result && result.data === dataStamp(database, teamId)
  await save()
  if (current) result.data = dataStamp(database, teamId)
}
