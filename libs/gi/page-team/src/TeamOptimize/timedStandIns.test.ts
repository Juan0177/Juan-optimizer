import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import { describe, expect, it } from 'vitest'
import { teamBuffsOf, withTimedBuffs } from './buffs'

const MEMBERS: CharacterKey[] = ['Ganyu', 'Escoffier', 'Vodyanitsa', 'Pingmo']

describe("Vodyanitsa's A4 on a played hit", () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  // (the player turned both on for the character page)
  database.teamChars.set(ids[2], {
    conditional: {
      Vodyanitsa: { a4LeadVocal: 'on', a4Chorus: 'on' },
    } as never,
  })
  const teamData = getTeamDataCalc(database, teamId, 'F', '') as never
  const st = (condition: string, value: string) => ({
    owner: 'Vodyanitsa' as const,
    path: ['Vodyanitsa', condition],
    value,
  })
  // as the rotation plays it: the switches off, the stack spent on this hit
  const attack: TeamOptAttack = {
    path: ['charged', 'frostflakeBloom'],
    hits: 1,
    hitMode: 'avgHit',
    states: [
      st('a4LeadVocal', ''),
      st('a4Chorus', ''),
      st('a4Hit', 'elemental'),
    ],
  }
  const buffs = withTimedBuffs(
    teamBuffsOf(database, teamId, teamData),
    { Ganyu: [attack] },
    teamData
  )
  const vodyanitsa = buffs.filter((b) => b.ref.owner === 'Vodyanitsa')

  it('is named as her A4, not by its path', () => {
    const a4 = vodyanitsa.find((b) => b.ref.path[1] === 'a4Hit')
    expect(a4?.unnamed).toBeUndefined()
    expect(a4?.talent).toBe('passive2')
    expect(a4?.fromRotation).toBe(true)
  })

  it("leaves out the character page's switches, which a rotation turns off on every hit", () => {
    expect(vodyanitsa.map((b) => b.ref.path[1])).not.toContain('a4LeadVocal')
    expect(vodyanitsa.map((b) => b.ref.path[1])).not.toContain('a4Chorus')
  })
})
