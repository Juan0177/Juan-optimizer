import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import { createRotationTeam } from './rotationTeam'

const i18n = { t: (k: string) => k.split(':').pop() } as never

describe('createRotationTeam', () => {
  it('makes a team of the rotation’s characters, adds the ones the player lacks, and writes the rotation on both tabs', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.getWithInitWeapon('Bennett')
    const text = 'Furina E -> Bennett Q E -> Xiangling Q E -> Furina Q'
    const teamId = await createRotationTeam(
      database,
      ['Furina', 'Bennett', 'Xiangling'],
      { name: '  Furina vape  ', text, opener: 'Bennett E', i18n, gender: 'F' }
    )
    const team = database.teams.get(teamId)!
    expect(team.name).toBe('Furina vape')
    expect(
      team.loadoutData.map(
        (l) => l && database.teamChars.get(l.teamCharId)?.key
      )
    ).toEqual(['Furina', 'Bennett', 'Xiangling', undefined])
    expect(team.teamOpt.onField).toBe('Furina')
    expect(database.chars.get('Furina')).toBeDefined()
    expect(database.chars.get('Xiangling')).toBeDefined()
    for (const rid of [teamId, kqmRotationId(teamId)])
      expect(writtenRotationOf(database, rid)).toMatchObject({
        text,
        opener: 'Bennett E',
      })
  })

  it('names the team as new teams are named when no name is given', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const expected = database.teams.newName()
    const teamId = await createRotationTeam(database, ['Furina'], {
      name: ' ',
      text: 'Furina E',
      opener: '',
      i18n,
      gender: 'F',
    })
    expect(database.teams.get(teamId)?.name).toBe(expected)
  })

  it('rejects teams with more than 4 members and cleans up orphan teamChars if creation fails', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    expect(
      await createRotationTeam(
        database,
        ['Furina', 'Bennett', 'Xiangling', 'Xingqiu', 'Sucrose'],
        { name: '', text: 'Furina E', opener: '', i18n, gender: 'F' }
      )
    ).toBe('')
    expect(database.teamChars.keys).toHaveLength(0)

    const origNew = database.teams.new.bind(database.teams)
    database.teams.new = () => ''
    expect(
      await createRotationTeam(database, ['Furina', 'Bennett'], {
        name: '',
        text: 'Furina E',
        opener: '',
        i18n,
        gender: 'F',
      })
    ).toBe('')
    expect(database.teamChars.keys).toHaveLength(0)
    database.teams.new = origNew
  })
})
