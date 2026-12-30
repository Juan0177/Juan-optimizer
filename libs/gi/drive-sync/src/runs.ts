import { runChangedAt } from '@genshin-optimizer/gi/db'
import type { Changes, Texts } from './entries'
import { type Fields, fieldsIn, isFields } from './json'

/*
 * What the runs of a database's teams found, as the app's storage has it: Team optimize's and KQM's
 * last result for each team. For each of the two an entry lists them in brief, and each result has a
 * key of its own. They are no part of a database's versions: each goes to Drive as a file of its own
 * (`runFiles.ts`, `syncRuns.ts`).
 */

const STORED = {
  teamOpt: { list: 'teamOptResults', result: 'teamOptRun_' },
  kqm: { list: 'teamKqmResults', result: 'teamKqmRun_' },
}
export type RunKind = keyof typeof STORED
export const RUN_KINDS = Object.keys(STORED) as RunKind[]
/** What the two list for each team */
const OF_TEAMS = ['runs', 'summaries', 'current']

export interface Run {
  kind: RunKind
  team: string
  /** The characters it found builds for, sorted */
  members: readonly string[]
  /** When it became the team's (`runChangedAt`): the later one of two is its last result */
  at: number
}
/** What a result is of: the same team with other characters has results of its own */
export const placeOf = ({ kind, team, members }: Omit<Run, 'at'>) =>
  `${kind} ${team} ${members.join()}`
export const teamIn = (place: string) => place.split(' ')[1]

/** An entry of a database's storage */
export type Stored = (key: string) => string | undefined
export const isOfRuns = (key: string) =>
  RUN_KINDS.some(
    (kind) => key === STORED[kind].list || key.startsWith(STORED[kind].result)
  )

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string')

/** (none for one from before its characters were kept with it: nothing says what it is of) */
function runOf(kind: RunKind, team: string, brief: unknown): Run | undefined {
  if (!isFields(brief)) return undefined
  const { members } = kind === 'kqm' ? brief : fieldsOf(brief['summary'])
  if (!isStrings(members) || !members.length) return undefined
  const at = Number(runChangedAt(brief as { savedAt: number })) || 0
  return { kind, team, members: [...members].sort(), at }
}
const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {})

export function runsIn(stored: Stored): Run[] {
  return RUN_KINDS.flatMap((kind) =>
    Object.entries(
      fieldsOf(fieldsIn(stored(STORED[kind].list))['runs'])
    ).flatMap(([team, brief]) => runOf(kind, team, brief) ?? [])
  )
}

/** A result with all that the storage has of it: what its file in Drive holds */
export interface FoundRun {
  run: Run
  texts: Texts
}
export function readRun(
  { kind, team }: Run,
  stored: Stored
): FoundRun | undefined {
  const { list, result } = STORED[kind]
  const { runs, summaries } = fieldsIn(stored(list))
  const text = stored(result + team)
  const texts = new Map<string, string>()
  if (text !== undefined) texts.set('result', text)
  for (const [name, all] of [
    ['brief', runs],
    ['summary', summaries],
  ] as const) {
    const value = fieldsOf(all)[team]
    if (value) texts.set(name, JSON.stringify(value))
  }
  return foundIn({ kind, team }, texts)
}
/** The result that these are (none: they are not whole) */
export function foundIn(
  { kind, team }: Pick<Run, 'kind' | 'team'>,
  texts: Texts
): FoundRun | undefined {
  const run = runOf(kind, team, fieldsIn(texts.get('brief')))
  return run && texts.has('result') ? { run, texts } : undefined
}

/** What to change in a storage for it to have these results */
export function changesWith(
  found: readonly FoundRun[],
  stored: Stored
): Changes {
  return RUN_KINDS.flatMap((kind): Changes => {
    const all = found.filter(({ run }) => run.kind === kind)
    if (!all.length) return []
    const { list, result } = STORED[kind]
    const { runs, summaries, ...rest } = fieldsIn(stored(list))
    const next = {
      ...rest,
      runs: withTexts(runs, all, 'brief'),
      ...(kind === 'kqm' && {
        summaries: withTexts(summaries, all, 'summary'),
      }),
    }
    return [
      ...all.map(({ run, texts }): Changes[number] => [
        result + run.team,
        texts.get('result')!,
      ]),
      [list, JSON.stringify(next)],
    ]
  })
}
function withTexts(teams: unknown, found: readonly FoundRun[], name: string) {
  const next = { ...fieldsOf(teams) }
  for (const { run, texts } of found) {
    delete next[run.team]
    if (texts.has(name)) next[run.team] = fieldsIn(texts.get(name))
  }
  return next
}

/** What to change in a storage for it to have nothing of teams that are gone */
export function changesWithoutGone(
  isHere: (team: string) => boolean,
  stored: Stored
): Changes {
  return RUN_KINDS.flatMap((kind): Changes => {
    const { list, result } = STORED[kind]
    const lists = fieldsIn(stored(list))
    const gone = new Set<string>()
    for (const name of OF_TEAMS) {
      const teams = Object.entries(fieldsOf(lists[name]))
      const left = teams.filter(([team]) => isHere(team))
      if (left.length === teams.length) continue
      for (const [team] of teams) if (!isHere(team)) gone.add(team)
      lists[name] = Object.fromEntries(left)
    }
    if (!gone.size) return []
    return [
      ...[...gone].map((team): Changes[number] => [result + team, null]),
      [list, JSON.stringify(lists)],
    ]
  })
}

/**
 * Whether a result is for the characters its team has now. One that is not stays saved where it is
 * (they can come back), but the team shows none
 */
export function isForTeam({ kind, team, members }: Run, stored: Stored) {
  const { loadoutData } = fieldsIn(stored(team))
  if (!Array.isArray(loadoutData)) return false
  const now = loadoutData.flatMap((datum) => {
    const { teamCharId, buildType, buildTcId } = fieldsOf(datum)
    // (Team optimize leaves a theorycraft build as it is, and has none for that member)
    if (kind === 'teamOpt' && buildType === 'tc' && buildTcId) return []
    const { key } = fieldsIn(stored(String(teamCharId)))
    return typeof key === 'string' ? [key] : []
  })
  return now.sort().join() === members.join()
}
