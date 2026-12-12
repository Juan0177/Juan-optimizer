import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { rotationCalculation } from '../../rotationCalculation'

/** The team at level 90, talents 9, as given: its calculation in a rotation's buff context */
function team(members: [CharacterKey, WeaponKey, number][]) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon, constellation] of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map(([k]) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  return rotationCalculation(database, teamId, 'F')
}

describe('Qiqi A1 as the rotation gives it', () => {
  const calculate = team([
    ['Qiqi', 'HarbingerOfDawn', 0],
    ['HuTao', 'DragonsBane', 0],
  ])
  const incHeal = (
    member: CharacterKey,
    onField: CharacterKey,
    path?: string
  ) =>
    calculate(
      member,
      ['total', 'incHeal_'],
      path ? [{ owner: 'Qiqi', path: ['Qiqi', path], value: 'on' }] : [],
      onField
    )

  it('reaches the member that triggered the reaction, on or off the field', () => {
    expect(incHeal('HuTao', 'Qiqi', 'a1Recipient')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'HuTao', 'a1Recipient')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'Qiqi')).toBe(0)
  })

  it('keeps the sheet’s switch for the active member only', () => {
    expect(incHeal('HuTao', 'HuTao', 'QiqiA1')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'Qiqi', 'QiqiA1')).toBe(0)
  })
})

describe('Kokomi C2 heals for a member at 50% HP or less', () => {
  const calculate = team([
    ['SangonomiyaKokomi', 'EverlastingMoonglow', 2],
    ['HuTao', 'DragonsBane', 0],
  ])
  const value = (path: string, c2?: string) =>
    calculate(
      'SangonomiyaKokomi',
      ['display', ...path.split('.')],
      c2 === undefined
        ? []
        : [
            {
              owner: 'SangonomiyaKokomi',
              path: ['SangonomiyaKokomi', 'c2'],
              value: c2,
            },
          ],
      'SangonomiyaKokomi'
    )!

  it('are her heals with C2’s bonus whatever the switch says (the rotation turns it off)', () => {
    for (const talent of ['skill', 'burst']) {
      const low = value(`constellation2.${talent}Heal`, '')
      expect(low).toBeCloseTo(value(`${talent}.heal`, 'on'), 6)
      expect(low).toBeGreaterThan(value(`${talent}.heal`, '') + 1)
    }
  })
})
