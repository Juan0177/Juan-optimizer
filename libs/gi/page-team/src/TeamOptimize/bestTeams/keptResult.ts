// juanlab: find the best teams, the last finished search kept in memory until the page reloads
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  frameDataKey,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import type { SourceMode } from './memberSource'
import { memberSource } from './memberSource'
import { playedLoadout, savedLoadout } from './savedLoadout'
import type { BestTeamsOutcome } from './search'
import { shownRows } from './shownRows'
import type { SearchUsed } from './useBestTeams'

/** The data results were made from (`dataStamp`), one object for all that show them: a save moves it on */
export interface MadeFrom {
  data: string
  /** What the search made its teams of: which builds of a character it read */
  mode?: SourceMode
}

export const isChanged = (
  database: ArtCharDatabase,
  teamId: string,
  { data, mode }: MadeFrom
) => data !== dataStamp(database, teamId, mode)

export interface KeptResult {
  /** The choices it was made with (`choiceKey`) */
  choice: string
  used: SearchUsed
  outcome: BestTeamsOutcome
  /** When it ended (`performance.now()`) */
  at: number
  made: MadeFrom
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

/** The data of the kept result, whichever team and tab it is of */
export const keptOne = (
  database: ArtCharDatabase
): { made: MadeFrom; teamId: string } | undefined =>
  kept?.database.deref() === database
    ? { made: kept.made, teamId: kept.teamId }
    : undefined

/** What a tab records of a rotation by itself, when it is opened or played */
const RECORDED = ['Played', 'Copied']

/**
 * The data a search reads, in short: another one, another stamp. By content, so that a change
 * undone counts as none; without what changes no result (when a team was last touched, a lock)
 */
export function dataStamp(
  database: ArtCharDatabase,
  teamId: string,
  mode?: SourceMode
): string {
  const { chars, weapons, arts, builds, teamChars, teams, gender } = database
  const team = teams.get(teamId)
  const members = team?.loadoutData ?? []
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
        // (all that is read of the other teams: the switches and bonus stats each real build plays
        // with. By content: a team just saved holds a copy of them, and may be deleted)
        chars.keys.map((key) => {
          const source = memberSource(database, key, teamId, mode)
          if (source.kind === 'none') return [key]
          if (source.kind === 'free')
            return [
              key,
              playedLoadout(key, savedLoadout(database, key, teamId)?.teamChar),
            ]
          return source.kind === 'tc'
            ? [key, source.owned]
            : [
                key,
                playedLoadout(
                  key,
                  savedLoadout(database, key, teamId, source.buildTcId)
                    ?.teamChar
                ),
                ...(source.buildTcId
                  ? [source.buildTcId, database.buildTcs.get(source.buildTcId)]
                  : []),
              ]
        }),
        writtenRotationOf(database, teamId),
        readStored(database, manualAttacksKey(teamId)),
        // (a tab stores an empty one when it is opened: as none)
        readStored(database, frameDataKey) ?? '{}',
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
 * Saves a row of results made from this data: the team it makes is no change to it, nor to the data
 * of the kept result. One at a time, or what one adds would count as a change for the other. Not from
 * data that has changed (`DataChanged`)
 */
export function saveKeepingResult<T>(
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  language: string,
  made: MadeFrom,
  save: () => T | Promise<T>
): Promise<T> {
  const next = last.then(async () => {
    const before = dataStamp(database, teamId, made.mode)
    if (made.data !== before)
      throw new DataChanged('The data of the results has changed.')
    // (after a stopped search, the kept one is another, maybe out of date already)
    const keptFrom = keptResult(database, teamId, kqm, language)?.made
    const current = !!keptFrom && !isChanged(database, teamId, keptFrom)
    const saved = await save()
    made.data = dataStamp(database, teamId, made.mode)
    if (keptFrom && current)
      keptFrom.data = dataStamp(database, teamId, keptFrom.mode)
    return saved
  })
  last = next.catch(() => undefined)
  return next
}

/** A save, after which the other results that were current still are: it is no change to them */
export async function keepingCurrent<T>(
  database: ArtCharDatabase,
  /** With the open team their data was read from */
  others: readonly { made: MadeFrom; teamId: string }[],
  save: () => T | Promise<T>
): Promise<T> {
  const current = others.flatMap(({ made, teamId }) =>
    isChanged(database, teamId, made) ? [] : [{ made, teamId }]
  )
  const saved = await save()
  for (const { made, teamId } of current)
    made.data = dataStamp(database, teamId, made.mode)
  return saved
}
