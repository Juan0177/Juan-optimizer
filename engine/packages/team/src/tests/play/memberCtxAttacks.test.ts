import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { memberCtx } from '../../ruleConditionals'

function team(members: CharacterKey[]) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  return { database, teamId }
}

describe('a member’s attack kinds for the rule conditionals', () => {
  it('come from each attack’s talent, a Burst hit named "skillDmg" being a Burst', () => {
    const { database, teamId } = team(['Furina'])
    const attacks = (list: TeamOpt['attacks'][CharacterKey]) =>
      memberCtx(
        database,
        teamId,
        'Furina',
        { ...initTeamOpt(), attacks: { Furina: list } },
        false
      ).attacks
    expect(
      attacks([{ path: ['burst', 'skillDmg'], hits: 1, hitMode: 'avgHit' }])
    ).toEqual(['burst'])
    // (a passive's or constellation's hit by its name)
    expect(
      attacks([
        {
          path: ['constellation1', 'secondAimedCharged'],
          hits: 1,
          hitMode: 'avgHit',
        },
      ])
    ).toEqual(['charged'])
    // (a row with no hits is not played)
    expect(
      attacks([{ path: ['skill', 'press'], hits: 0, hitMode: 'avgHit' }])
    ).toEqual([])
  })
})
