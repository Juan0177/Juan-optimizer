import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamKqmRunSummary,
} from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { keepsTeammates, signatureOf, versionName } from './kqmVersions'
import { memberNamesOf } from './memberNames'
import { kqmRotationId, scopeAttacks, writtenRotationOf } from './rotationStore'
import { kqmSummaryFresh } from './useKqmRun'

/** A team of the family as its row shows it: its members, last run and whether it still holds */
export interface VersionRow {
  id: string
  name: string
  members: CharacterKey[]
  summary?: TeamKqmRunSummary
  /** Its last run is for its settings, rotation and members now */
  fresh: boolean
  /** Team DPS (damage per rotation without a rotation time) */
  value?: number
  /** Its own constellations, over the family's */
  cons: Partial<Record<CharacterKey, number>>
  /** Its own signature weapon choices */
  sig: Partial<Record<CharacterKey, number>>
  /** Whether it is also shown on the main Teams tab */
  showInTeams: boolean
  /** juanlab: it keeps its teammates' gear from the original (`TeamOptKqm.keepTeammates`) */
  keeps: boolean
  hasRotation: boolean
}

/** Whether a team's KQM tab has something to run: a rotation written, or attacks entered by hand */
export const hasRotation = (database: ArtCharDatabase, id: string) =>
  !!writtenRotationOf(database, kqmRotationId(id)).text.trim() ||
  Object.values(scopeAttacks(database, id, true)).some((a) => !!a?.length)

export function rowOf(
  database: ArtCharDatabase,
  id: string,
  rootName: string
): VersionRow {
  const team = database.teams.get(id)
  const members = teamOptMembers(database, id).map((m) => m.characterKey)
  const summary = database.teamKqmResults.getSummary(id)
  const prefix = `${rootName} · `
  const name = team?.name ?? ''
  return {
    id,
    name: name.startsWith(prefix) ? name.slice(prefix.length) : name,
    members,
    summary,
    fresh: kqmSummaryFresh(database, id),
    cons: team?.versionCons ?? {},
    sig: signatureOf(database, id, members),
    showInTeams: !!team?.showInTeams,
    keeps: keepsTeammates(database, id),
    hasRotation: hasRotation(database, id),
    value: summary
      ? summary.rotationTime
        ? summary.total / summary.rotationTime
        : summary.total
      : undefined,
  }
}

/** A member by name, with the investment that is its own in a team: "Odette C2 R1" */
export const investedName = (
  name: string,
  k: CharacterKey,
  { cons, sig }: Pick<VersionRow, 'cons' | 'sig'>,
  /** What stands for "without its signature weapon" */
  noSig: string
) =>
  [
    name,
    cons[k] !== undefined && `C${cons[k]}`,
    sig[k] !== undefined && (sig[k] ? `R${sig[k]}` : noSig),
  ]
    .filter(Boolean)
    .join(' ')

/** What a team has that the original has not: "Fischl C6 for Alyosha", "Odette C2 R1" */
export function versionChanges(
  { members, cons, sig }: Pick<VersionRow, 'members' | 'cons' | 'sig'>,
  rootMembers: readonly CharacterKey[],
  { i18n, gender }: { i18n: i18n; gender: GenderKey }
): string[] {
  const nameOf = (characterKey: CharacterKey) =>
    memberNamesOf([{ characterKey }], i18n, gender)[0].name
  const noSig = i18n.t('page_team:teamOpt.versions.noSig', 'no sig')
  const invested = (k: CharacterKey) =>
    investedName(nameOf(k), k, { cons, sig }, noSig)
  const gone = rootMembers.filter((k) => !members.includes(k))
  // (one swapped in is for the member whose slot it has)
  const goneFor = (i: number) => {
    const at = gone.indexOf(rootMembers[i])
    return gone.splice(at >= 0 ? at : 0, 1)[0]
  }
  const swaps: string[] = []
  const kept: string[] = []
  members.forEach((k, i) => {
    if (rootMembers.includes(k)) {
      if (k in cons || k in sig) kept.push(invested(k))
      return
    }
    const from = goneFor(i)
    swaps.push(
      from
        ? i18n.t('page_team:teamOpt.versions.swapFor', {
            defaultValue: '{{to}} for {{from}}',
            to: invested(k),
            from: nameOf(from),
          })
        : invested(k)
    )
  })
  return [...swaps, ...kept]
}

/** A variant by its name, or (one never named) by what it has that the original has not */
export function versionTitle(
  row: VersionRow,
  rootMembers: readonly CharacterKey[],
  loc: { i18n: i18n; gender: GenderKey }
) {
  const autoName = versionName(row.members, row.cons, loc, row.sig)
  const isAutoNamed =
    row.name === autoName || row.name.startsWith(`${autoName} (`)
  return {
    autoName,
    isAutoNamed,
    /** " (2)": another of the same members */
    number: isAutoNamed ? row.name.slice(autoName.length) : '',
    changes: versionChanges(row, rootMembers, loc),
  }
}
