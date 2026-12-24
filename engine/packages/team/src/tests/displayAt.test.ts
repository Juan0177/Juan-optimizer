import { SandboxStorage } from '@genshin-optimizer/common/database'
import { crawlObject } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../data'

const MEMBERS: CharacterKey[] = ['Neuvillette', 'Furina', 'HuTao', 'Nahida']

function team() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 2,
    })
  database.weapons.ensureEquipments()
  const teamId = database.teams.new({
    loadoutData: MEMBERS.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const data = getTeamDataWith(database, teamId, {})!
  return () => uiDataForTeam(data as never, 'F', 'HuTao')
}

const entries = (display: object) => {
  const all: [path: string[], result: CalcResult][] = []
  crawlObject(
    display,
    [],
    (x) => !!(x as Partial<CalcResult>).meta,
    (x: CalcResult, path: string[]) => all.push([path, x])
  )
  return all
}

describe('UIData.getDisplayAt', () => {
  it('is the entry `getDisplay` has at the path, for every one of a member', () => {
    const calc = team()
    for (const key of MEMBERS) {
      const all = entries(calc()[key]!.target.getDisplay())
      expect(all.length).toBeGreaterThan(20)
      const target = calc()[key]!.target
      for (const [path, result] of all)
        expect(target.getDisplayAt(path), path.join('.')).toEqual(result)
      expect(target.display, 'the whole of it is not made').toBeUndefined()
    }
  })

  it('reads the made display once there is one, and has nothing for an unknown path', () => {
    const target = team()().HuTao!.target
    expect(target.getDisplayAt(['normal', 'none'])).toBeUndefined()
    const { normal } = target.getDisplay()
    expect(target.getDisplayAt(['normal', '0'])).toBe(normal!['0'])
    expect(target.getDisplayAt(['normal', 'none'])).toBeUndefined()
  })
})
