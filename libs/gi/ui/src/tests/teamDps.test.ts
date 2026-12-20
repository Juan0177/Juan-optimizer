import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamDps } from '../components/team/TeamCard'

function team() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of ['Mitya', 'Anastasya'] as const)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const teamId = database.teams.new({
    loadoutData: ['Mitya', 'Anastasya'].map((k) => ({
      teamCharId: database.teamChars.new(k as never),
    })) as LoadoutDatum[],
  })
  return { database, teamId }
}
const saved = (total: number, rotationTime?: number) => ({
  savedAt: 1,
  seconds: 1,
  teamOpt: { ...initTeamOpt(), rotationTime },
  result: {
    builds: { Mitya: {}, Anastasya: {} },
    weapons: {},
    after: { total },
  },
})
const kqm = (members: string[], total: number, rotationTime?: number) => ({
  savedAt: 1,
  members,
  total,
  memberTotals: {},
  ...(rotationTime ? { rotationTime } : {}),
  gear: {},
  settings: '',
  rotation: '',
})

describe('a team’s DPS on the Teams page', () => {
  it('is its last Team optimize result’s and its last KQM run’s', () => {
    const { database, teamId } = team()
    expect(teamDps(database, teamId, ['Mitya', 'Anastasya'])).toEqual({})
    database.teamOptResults.setRun(teamId, saved(5_000_000, 20) as never)
    database.teamKqmResults.setSummary(
      teamId,
      kqm(['Anastasya', 'Mitya'], 3_000_000, 20) as never
    )
    expect(teamDps(database, teamId, ['Mitya', 'Anastasya'])).toEqual({
      teamOpt: 250_000,
      kqm: 150_000,
    })
  })

  it('shows none for runs with other members, or damage alone', () => {
    const { database, teamId } = team()
    database.teamOptResults.setRun(teamId, saved(5_000_000) as never)
    database.teamKqmResults.setSummary(
      teamId,
      kqm(['Mitya', 'Danica'], 3_000_000, 20) as never
    )
    expect(teamDps(database, teamId, ['Mitya', 'Anastasya'])).toEqual({
      teamOpt: undefined,
      kqm: undefined,
    })
  })
})
