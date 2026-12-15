import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptResultGear } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import { describe, expect, it } from 'vitest'
import { teamOptResultBuffs } from './buffs'

const TTDS = 'ThrillingTalesOfDragonSlayers'

/** Mona with Apprentice's Notes, Diluc; a spare Thrilling Tales the result gives Mona */
function setup(switchOn: boolean) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const add = (key: WeaponKey, owner?: CharacterKey) =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: owner ? charKeyToLocCharKey(owner) : '',
      lock: false,
    })
  const roster: [CharacterKey, WeaponKey][] = [
    ['Mona', 'ApprenticesNotes'],
    ['Diluc', 'WolfsGravestone'],
  ]
  const ids = roster.map(([key, weapon]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    add(weapon, key)
    return database.teamChars.new(key)
  })
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  if (switchOn)
    database.teamChars.set(ids[0], {
      conditional: { [TTDS]: { Heritage: 'on' } } as never,
    })
  const ttds = add(TTDS)
  const teamData = getTeamDataCalc(database, teamId, 'F', '')!
  const overrides = teamOptResultGear(database, teamId, {
    builds: {},
    weapons: { Mona: ttds },
  })
  // (Diluc's hit after Mona leaves the field, as the run played it)
  const attacks: Partial<Record<CharacterKey, TeamOptAttack[]>> = {
    Diluc: [
      {
        path: ['skill', 'firstHit'],
        hits: 1,
        hitMode: 'avgHit',
        onField: 'Diluc',
        states: [{ owner: 'Mona', path: [TTDS, 'Heritage'], value: 'on' }],
      },
    ],
  }
  const buffs = teamOptResultBuffs(
    database,
    teamId,
    'F',
    teamData,
    overrides,
    attacks
  )
  return buffs?.find((b) => b.ref.owner === 'Mona' && b.ref.path[0] === TTDS)
}

describe('a Team optimize result’s buffs', () => {
  it('counts the weapon the result gives a member as held, its switch unset', () => {
    const buff = setup(false)
    expect(buff).toBeDefined()
    expect(buff?.inactive).toBeUndefined()
    expect(buff?.value).toBe('on')
  })

  it('counts it as held with its switch on', () => {
    const buff = setup(true)
    expect(buff).toBeDefined()
    expect(buff?.inactive).toBeUndefined()
  })
})
