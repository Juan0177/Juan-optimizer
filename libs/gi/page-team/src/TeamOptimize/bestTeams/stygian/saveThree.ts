// juanlab: the three teams of Stygian Onslaught, saved together or not at all
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { SavedRow, SaveOptions } from '../saveTeam'
import { attempt, saveRow } from '../saveTeam'
import type { BestTeamRow } from '../searchRows'
import { bossEnemy, hpOverDps } from './season'
import type { ThreeOutcome, TrioRow } from './types'

/**
 * A new team for each settled row, against its boss at the outcome's difficulty, its TC members dealt
 * none of the weapons that the other rows' teams use, as it was run. Its description says when its time
 * is only HP ÷ DPS. Returns their ids, in the order of the rows. When one cannot be saved, none is, and
 * it throws: the database is as before, but for what the user did meanwhile (a character added and
 * changed since stays, `SavedRow.undo`)
 */
export async function saveThreeTeams(
  database: ArtCharDatabase,
  { rows, difficulty, worn }: ThreeOutcome,
  {
    nameOf,
    ...options
  }: Pick<SaveOptions, 'i18n' | 'gender'> & {
    nameOf: (boss: StygianBoss, row: BestTeamRow) => string
  }
): Promise<string[]> {
  const settled = rows.flatMap((of) =>
    of.settled && of.row ? [{ of, row: of.row }] : []
  )
  if (!settled.length) throw new Error('Nothing to save.')
  const { t } = options.i18n
  const { lastEdit } = database.dbMeta.get()
  const before = contentsOf(database)
  const saved: SavedRow[] = []
  try {
    // (one after the other: each sees the names and ids of those before)
    for (const { of, row } of settled)
      saved.push(
        await saveRow(database, row, {
          ...options,
          name: nameOf(of.boss, row),
          openTeamId: '',
          kqm: false,
          ...(hpOverDps(of.boss.id) && {
            note: `${t('juanlab:bestTeams.stygian.hpOverDps')}. ${t('juanlab:bestTeams.stygian.hpOverDpsTip')}.`,
          }),
          enemy: bossEnemy(of.boss, difficulty),
          gameMode: 'stygian',
          taken: new Set([
            ...worn,
            ...rows.flatMap((other) => (other === of ? [] : weaponsOf(other))),
          ]),
        })
      )
    return saved.map(({ teamId }) => teamId)
  } catch (e) {
    for (const { undo } of saved.reverse()) attempt(undo)
    // (nor was it edited, unless something else has changed meanwhile)
    const now = contentsOf(database)
    if (now.length === before.length && now.every((x, i) => x === before[i]))
      attempt(() => database.dbMeta.set({ lastEdit }))
    throw e
  }
}

/** The owned weapons (ids) a row's team uses: its real builds' and its TC builds' */
const weaponsOf = ({ row, copies }: TrioRow): string[] => [
  ...Object.values(row?.gear ?? {}).map(({ weaponId }) => weaponId),
  ...copies,
]

/** All that is stored, but for what says when it was last edited */
const contentsOf = ({ storage }: ArtCharDatabase): string[] =>
  storage.entries.flatMap(([key, value]) =>
    key === 'dbMeta' ? [] : [key, value]
  )
