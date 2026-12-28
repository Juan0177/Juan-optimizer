/** Which weapons a run plays the rotation again for: those its play turns out otherwise with */
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allWeaponKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { allStats } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { evaluateTeamRotation } from '../evaluate'
import { teamOptRotationForRun } from '../runRotation'
import { formulaTeam, members, near } from './formulaTeam'

const typeOf = (key: WeaponKey) => allStats.weapon.data[key].weaponType
const ofType = (type: string) =>
  allWeaponKeys.filter((key) => typeOf(key) === type)
const holders = { Ineffa: 'polearm', Sucrose: 'catalyst' } as const

describe('the plays of a run that chooses weapons', () => {
  const spares = Object.values(holders).flatMap((type) =>
    ofType(type).flatMap((key) =>
      ([1, 5] as const).map((refinement) => ({ key, refinement }))
    )
  )
  const { database, teamId, settings, build } = formulaTeam(spares)
  const rotation = {
    names: members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    text: 'Ineffa E Q N3 -> Aino E Q -> Sucrose E N2 CA -> Flins E N3 N3 Q N3 -> Ineffa',
    opener: '',
    timing: { rotations: 1, edits: {} },
    frameData: {},
  }
  const run = () =>
    teamOptRotationForRun(database, {
      teamId,
      gender: 'F',
      teamOpt: {
        ...initTeamOpt(),
        optimizeWeapons: true,
        attacks: {},
      },
      rotation,
    })!
  const spare = (member: keyof typeof holders) =>
    database.weapons.values.filter(
      ({ key, location }) => typeOf(key) === holders[member] && !location
    )
  const arts = Object.fromEntries(
    members.filter((key) => key !== 'Aino').map((key) => [key, build()])
  )

  it.each([
    'Ineffa',
    'Sucrose',
  ] as const)('deal for each of %s’s what a play made with that weapon deals', (member) => {
    const { forWeapons } = run()
    const held = database.weapons.values.find(
      ({ location }) => location === charKeyToLocCharKey(member)
    )!
    const plays = new Set<unknown>()
    for (const weapon of spare(member)) {
      const shared = forWeapons!({ [member]: weapon })!
      plays.add(shared)
      database.weapons.set(weapon.id, { location: charKeyToLocCharKey(member) })
      const { base } = run()
      database.weapons.set(held.id, { location: charKeyToLocCharKey(member) })
      const dealt = (attacks: typeof base.attacks) =>
        evaluateTeamRotation(database, teamId, 'F', {
          ...settings,
          attacks,
          arts,
          weapons: { [member]: weapon },
        })!.total
      near(dealt(shared.attacks), dealt(base.attacks))
      expect(shared.rotationTime).toBe(base.rotationTime)
    }
    // (most only open buff windows of their own, which one play has for all)
    expect(spare(member).length).toBeGreaterThan(60)
    expect(plays.size).toBeLessThan(spare(member).length / 3)
  })

  it('are the same whatever was played before', () => {
    const [there, back] = [run(), run()].map(({ forWeapons }, i) => {
      const weapons = spare('Sucrose').filter((w) => w.refinement === 1)
      if (i) weapons.reverse()
      return Object.fromEntries(
        weapons.map((weapon) => [
          weapon.id,
          evaluateTeamRotation(database, teamId, 'F', {
            ...settings,
            attacks: forWeapons!({ Sucrose: weapon })!.attacks,
            arts,
            weapons: { Sucrose: weapon },
          })!.total,
        ])
      )
    })
    for (const [id, total] of Object.entries(there)) near(total, back[id])
  })

  it('are told apart by their keys before they are played', () => {
    const { forWeapons } = run()
    const keys = new Map<string, unknown>()
    for (const weapon of spare('Ineffa')) {
      const play = forWeapons!({ Ineffa: weapon })
      const key = forWeapons!.playKey!({ Ineffa: weapon })
      expect(keys.get(key) ?? play).toBe(play)
      keys.set(key, play)
    }
    expect(new Set(keys.values()).size).toBe(keys.size)
  })
})
