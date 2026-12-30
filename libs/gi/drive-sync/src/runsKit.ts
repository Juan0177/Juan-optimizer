import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  type ArtCharDatabase,
  initTeamOpt,
  type TeamOptSavedRun,
} from '@genshin-optimizer/gi/db'
import { type RunKind, runsIn } from './runs'
import type { FakeDevice } from './testKit'

export const HU_TAO: CharacterKey[] = ['HuTao', 'Xingqiu']
export const RAIDEN: CharacterKey[] = ['RaidenShogun', 'Xingqiu']

export function setMembers(
  db: ArtCharDatabase,
  team: string,
  members: readonly CharacterKey[]
) {
  const loadoutData = members.map((key) => {
    db.chars.getWithInitWeapon(key)
    return { teamCharId: db.teamChars.new(key), buildType: 'equipped' }
  })
  db.teams.set(team, (value) => {
    value.loadoutData = loadoutData as never
    return value
  })
}
export function teamOf(db: ArtCharDatabase, members: readonly CharacterKey[]) {
  const team = db.teams.new({ name: 'Team' })
  setMembers(db, team, members)
  return team
}

/** What a run of the team found, told apart by its damage */
export function find(
  db: ArtCharDatabase,
  team: string,
  total: number,
  kind: RunKind = 'teamOpt'
) {
  const members = db.teams.get(team)!.loadoutData.flatMap((datum) => {
    const key = db.teamChars.get(datum?.teamCharId)?.key
    const isLeftOut = kind === 'teamOpt' && datum?.buildType === 'tc'
    return key && !isLeftOut ? [key] : []
  })
  const builds = Object.fromEntries(members.map((key) => [key, {}]))
  const savedAt = Date.now()
  const teamOpt = initTeamOpt()
  if (kind === 'teamOpt') {
    const result = { builds, weapons: {}, after: { total } }
    const run = { savedAt, seconds: 1, teamOpt, result }
    db.teamOptResults.setRun(team, run as TeamOptSavedRun)
    return
  }
  const run = { type: 'done', teamOpt, result: { builds, total } }
  db.teamKqmResults.setRun(team, { savedAt, members, run })
  db.teamKqmResults.setSummary(team, {
    savedAt,
    members,
    total,
    memberTotals: {},
    gear: {},
    settings: '',
    rotation: '',
  })
}
export function foundIn(
  db: ArtCharDatabase,
  team: string,
  kind: RunKind = 'teamOpt'
) {
  if (kind === 'kqm')
    return db.teamKqmResults.getRun(team)?.run.result['total'] as number
  const after = db.teamOptResults.getRun(team)?.result['after']
  return (after as { total: number } | undefined)?.total
}
export const found = (device: FakeDevice, team: string, kind?: RunKind) =>
  device.use(({ db }) => foundIn(db, team, kind))
/** The results in a device's active database */
export const stored = (device: FakeDevice) =>
  device.use(({ env }) => runsIn(env.device.stored))
