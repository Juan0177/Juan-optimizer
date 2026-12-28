/** Which weapons the members may hold when all are given out at once */
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { SmallTeam } from './smallTeam'
import { everyArms, smallTeam } from './smallTeam'

const [FLINS, INEFFA] = [0, 1]
const keysOf = (
  { choices, database }: SmallTeam,
  held: readonly number[] | undefined
) =>
  held &&
  choices
    .handOut(held)
    ?.map(({ id }) => database.weapons.get(id)!.key)
    .slice(0, 2)
/** The kind of each weapon, by its key */
const kindsOf = ({ choices }: SmallTeam) =>
  Object.fromEntries(choices.weapons.map(({ key }, kind) => [key, kind]))
const excluded =
  (key: string, by: readonly string[]) =>
  ({ weapons }: ArtCharDatabase): Partial<TeamOpt> => ({
    excludedWeaponMembers: {
      [weapons.values.find((w) => w.key === key)!.id]: by,
    } as TeamOpt['excludedWeaponMembers'],
  })

beforeEach(() => clearTeamOptSolveMemo())

describe('the weapons of a team', () => {
  it('are given out one copy each', () => {
    const small = smallTeam(1, { weapons: ['StaffOfHoma', 'FavoniusLance'] })
    const { choices } = small
    const { FavoniusLance, StaffOfHoma } = kindsOf(small)
    expect(choices.copies[StaffOfHoma].length).toBe(1)
    expect(choices.copies[FavoniusLance].length).toBe(2)
    const [, , own] = choices.now!
    expect(choices.handOut([StaffOfHoma, StaffOfHoma, own])).toBeUndefined()
    const two = choices.handOut([FavoniusLance, FavoniusLance, own])!
    expect(new Set(two.map(({ id }) => id)).size).toBe(3)
    // (each keeps the copy it has)
    expect(two[INEFFA].location).toBe('Ineffa')
  })

  it('may be held by all at once when they are shared', () => {
    const small = smallTeam(1, {
      weapons: ['StaffOfHoma'],
      settings: { shareWeapons: true },
    })
    const { StaffOfHoma } = kindsOf(small)
    const [, , own] = small.choices.now!
    expect(keysOf(small, [StaffOfHoma, StaffOfHoma, own])).toEqual([
      'StaffOfHoma',
      'StaffOfHoma',
    ])
  })

  it('go to a member from a teammate in trade for its own', () => {
    const small = smallTeam(1, { weapons: ['StaffOfHoma'] })
    const { choices } = small
    const { FavoniusLance, PrimordialJadeWingedSpear, StaffOfHoma } =
      kindsOf(small)
    const [, , own] = choices.now!
    expect(choices.withKind(choices.now!, FLINS, StaffOfHoma)).toEqual([
      [StaffOfHoma, FavoniusLance, own],
    ])
    expect(choices.withKind(choices.now!, FLINS, FavoniusLance)).toEqual([
      [FavoniusLance, PrimordialJadeWingedSpear, own],
    ])
    expect(
      choices.withKind(choices.now!, FLINS, PrimordialJadeWingedSpear)
    ).toEqual([])
  })

  it('that are not ticked stay with a member only while no ticked one is left', () => {
    const spear = 'PrimordialJadeWingedSpear'
    const small = smallTeam(1, {
      weapons: ['StaffOfHoma'],
      settings: excluded(spear, ['Flins', 'Ineffa']),
    })
    const { choices } = small
    const { [spear]: left, FavoniusLance, StaffOfHoma } = kindsOf(small)
    const [, , own] = choices.now!
    expect(choices.isTicked(FLINS, left)).toBe(false)
    expect(choices.leftFor(choices.now!, FLINS)).toEqual([StaffOfHoma])
    expect(choices.isAllowed(choices.now!)).toBe(false)
    expect(choices.start).toEqual([StaffOfHoma, FavoniusLance, own])
    for (const { kinds: held } of everyArms(small))
      expect(choices.isAllowed(held)).toBe(true)
  })

  it('that are not ticked are left for a copy of the same weapon that is', () => {
    const ownOf = ({ weapons }: ArtCharDatabase) =>
      weapons.values.find(({ location }) => location === 'Flins')!
    const { choices, database } = smallTeam(1, {
      weapons: ['PrimordialJadeWingedSpear'],
      settings: (database) => ({ excludedWeapons: [ownOf(database).id] }),
    })
    const own = ownOf(database)
    const [given] = choices.handOut(choices.start!)!
    expect(given.key).toBe(own.key)
    expect(given.id).not.toBe(own.id)
  })

  it('that are not ticked are a choice where the others may take all that are', () => {
    const spear = 'PrimordialJadeWingedSpear'
    const small = smallTeam(1, {
      settings: (database) => ({
        optimizeWeapons: true,
        ...excluded(spear, ['Flins', 'Ineffa'])(database),
      }),
    })
    const { choices } = small
    const { [spear]: left, FavoniusLance } = kindsOf(small)
    const [, , own] = choices.now!
    // (one ticked polearm for two: Flins keeps its own, or takes it and Ineffa has none)
    expect(choices.choices[FLINS]).toContain(left)
    expect(choices.leftFor(choices.now!, FLINS)).toEqual([])
    expect(keysOf(small, choices.start)).toEqual([spear, 'FavoniusLance'])
    expect(choices.handOut([FavoniusLance, left, own])).toBeUndefined()
  })
})
