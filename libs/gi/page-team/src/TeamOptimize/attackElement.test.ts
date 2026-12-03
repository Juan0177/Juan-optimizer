import { SandboxStorage } from '@genshin-optimizer/common/database'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { attackElement, attackKind } from './attackElement'

function vesnaTeamData(radiance?: 'ss'): TeamData {
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  db.chars.set('Vesna', {
    key: 'Vesna',
    level: 90,
    ascension: 6,
    talent: { auto: 6, skill: 10, burst: 10 },
    constellation: 1,
  })
  db.weapons.new({
    key: 'DullBlade',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'Vesna',
    lock: false,
  })
  const vesna = db.teamChars.new('Vesna', {
    conditional: radiance ? { Vesna: { a0StellarRadiance: radiance } } : {},
  })
  const teamId = db.teams.new({
    loadoutData: [{ teamCharId: vesna }] as LoadoutDatum[],
  })
  return uiDataForTeam(
    getTeamDataWith(db, teamId, {})! as never,
    'F',
    'Vesna'
  ) as unknown as TeamData
}

const attack = (path: string[]): TeamOptAttack => ({
  path,
  hits: 1,
  hitMode: 'avgHit',
  element: 'anemo',
})

// (player report: Vesna's team showed 48% "Anemo", her Stellar Swirl Spirit Blades among it)
describe("Vesna's damage by element", () => {
  for (const radiance of ['ss', undefined] as const)
    it(`counts her Spirit Blades as Stellar Anemo ${radiance ? 'with' : 'without'} the team's Stellar Radiance on`, () => {
      const teamData = vesnaTeamData(radiance)
      for (const path of [
        ['skill', 'sword2SpiritStellarswirlDmg'],
        ['skill', 'sword3SpiritStellarswirlDmg'],
        ['skill', 'sword3SpiritFinalStellarswirlDmg'],
        ['burst', 'spiritStellarswirlDmg'],
      ]) {
        expect(attackKind(teamData, 'Vesna', attack(path))).toEqual({
          kind: 'stellar',
        })
        expect(attackElement(teamData, 'Vesna', attack(path))).toBe('anemo')
      }
    })
  it('keeps her plain Skill hits Anemo', () => {
    const teamData = vesnaTeamData()
    for (const path of [
      ['skill', 'windPinionDmg'],
      ['skill', 'sword1Dmg'],
      ['skill', 'sword2SpiritDmg'],
    ])
      expect(attackKind(teamData, 'Vesna', attack(path))).toBeUndefined()
  })
})
