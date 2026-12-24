// juanlab: find the best teams, the last finished search kept in memory until the page reloads
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  frameDataKey,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import { savedLoadout } from './savedLoadout'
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
  /** The language its rotations name the characters in */
  language: string
}

let kept:
  | (KeptResult & {
      /** (weak: a database replaced by an import is not held) */
      database: WeakRef<ArtCharDatabase>
      teamId: string
      kqm: boolean
    })
  | undefined

/** One result only, of its database, open team, tab and language. Its rows are plain data, those shown only */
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
  kqm: boolean,
  language: string
): KeptResult | undefined =>
  kept?.database.deref() === database &&
  kept.teamId === teamId &&
  kept.kqm === kqm &&
  kept.language === language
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
  const team = teams.get(teamId)
  const members = team?.loadoutData ?? []
  const idOf = new Map(teamChars.entries.map(([id, value]) => [value, id]))
  return hash(
    JSON.stringify(
      [
        gender,
        chars.entries,
        weapons.entries,
        arts.entries,
        team,
        members.map(
          (m) => m && [teamChars.get(m.teamCharId), builds.get(m.buildId)]
        ),
        // (all that is read of the other teams: whose switches and bonus stats each character has)
        chars.keys.map((key) => {
          const used = savedLoadout(database, key, teamId)?.teamChar
          return used && [key, idOf.get(used), used]
        }),
        writtenRotationOf(database, teamId),
        readStored(database, manualAttacksKey(teamId)),
        readStored(database, frameDataKey),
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

/** The data a row was made from is no longer there: it is out of date, trying again changes nothing */
export class DataChanged extends Error {}

let last: Promise<unknown> = Promise.resolve()
/**
 * Saves a row: the team it makes is no change to the data its result comes from. One at a time, or
 * what one adds would count as a change for the other. Not from data that has changed (`DataChanged`)
 */
export function saveKeepingResult<T>(
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  language: string,
  save: () => T | Promise<T>
): Promise<T> {
  const next = last.then(async () => {
    const result = keptResult(database, teamId, kqm, language)
    if (result && result.data !== dataStamp(database, teamId))
      throw new DataChanged('The data of the results has changed.')
    const saved = await save()
    if (result) result.data = dataStamp(database, teamId)
    return saved
  })
  last = next.catch(() => undefined)
  return next
}
