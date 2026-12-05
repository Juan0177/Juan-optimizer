import { SandboxStorage } from '@genshin-optimizer/common/database'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { DocumentConditional } from '@genshin-optimizer/gi/sheets'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { passiveLines } from './passiveLines'

const scroll = 'ScrollOfTheHeroOfCinderCity'

function teamData(members: [CharacterKey, string][]): TeamData {
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  const ids = members.map(([key, weapon]) => {
    db.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    db.weapons.new({
      key: weapon as never,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: key as never,
      lock: false,
    })
    return db.teamChars.new(key, {})
  })
  const teamId = db.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  return uiDataForTeam(
    getTeamDataWith(db, teamId, {})! as never,
    'F',
    members[0][0]
  ) as unknown as TeamData
}

// (player report: the KQM set chooser had no Pyro switch for Scroll on a Mavuika team, so Mavuika's
// Pyro DMG never got it, and Scroll lost to other sets)
describe('Scroll of the Hero of Cinder City in a chooser', () => {
  const passives = (getArtSheet(scroll).setEffectDocument(4) ?? []).filter(
    (section): section is DocumentConditional =>
      'states' in section && !!section.states
  )
  const data = teamData([
    ['Mavuika', 'AThousandBlazingSuns'],
    ['Iansan', 'SymphonistOfScents'],
  ])
  const lines = passiveLines(passives, scroll, ['Mavuika', 'Iansan'], data)
  const line = (cond: string) =>
    lines.find((l) => l.path.join('.') === `${scroll}.${cond}`)

  it('offers a switch for every element, each read from its own wearer', () => {
    expect(
      lines.filter((l) => l.path[1].startsWith('react_')).map((l) => l.path[1])
    ).toEqual(allElementKeys.map((ele) => `react_${ele}`))
    // (a wearer's own element counts with any reaction: no switch of its own)
    expect(line('react_pyro')?.members).toEqual(['Iansan'])
    expect(line('react_electro')?.members).toEqual(['Mavuika'])
    expect(line('react_cryo')?.members).toEqual(['Mavuika', 'Iansan'])
  })

  it('offers the Nightsoul switches too, which its sheet shows only once a reaction is on', () => {
    for (const ele of allElementKeys)
      expect(line(`nightsoul_${ele}`)).toBeDefined()
    expect(line('nightsoul_pyro')?.members).toEqual(['Iansan'])
  })
})
