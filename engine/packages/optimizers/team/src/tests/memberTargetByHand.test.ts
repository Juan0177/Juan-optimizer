import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { BuffRef } from '@genshin-optimizer/engine/team'
import { memberPage, setBuffsByHand } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  TeamOptAttack,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initTeamOpt,
  teamRotationTargets,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { evaluateTeamRotation } from '../evaluate'
import { memberTargetSettings, teamOptCurrentSettings } from '../memberTarget'

const xiangling: CharacterKey = 'Xiangling'
const FIELD: BuffRef = { owner: 'Bennett', path: ['Bennett', 'activeInArea'] }
const BANE: BuffRef = {
  owner: xiangling,
  path: ['DragonsBane', 'BaneOfFlameAndWater'],
}
const SUPERCONDUCT: BuffRef = {
  owner: 'team',
  path: ['reaction', 'superconduct'],
}
const nado = ['burst', 'dmgNado']
const at = ({ owner, path }: BuffRef, value: string): TeamOptBuffState => ({
  owner,
  path: [...path],
  value,
})

/** Xiangling on the field: half of her hits in Bennett's field, as his play times it */
function team(
  optimizationTarget: readonly string[],
  more: readonly (readonly [CharacterKey, WeaponKey])[] = [],
  /** What else the play times, for all of them */
  states: readonly TeamOptBuffState[] = []
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    [xiangling, 'DragonsBane'],
    ['Bennett', 'SkywardBlade'],
    ...more,
  ] as const) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    database.teamChars.new(key, {
      customMultiTargets: [
        {
          name: 'Two',
          description: '',
          targets: [
            { path: nado, weight: 2, hitMode: 'avgHit' },
            { path: ['skill', 'press'], weight: 1, hitMode: 'avgHit' },
          ],
        } as never,
      ],
    })
  }
  database.weapons.ensureEquipments()
  const [first] = database.teamChars.keys
  database.optConfigs.set(database.teamChars.get(first)!.optConfigId, {
    optimizationTarget: [...optimizationTarget],
  })
  const recipient = { ...FIELD, path: ['Bennett', 'fieldRecipient'] }
  const timeline = at({ ...FIELD, path: ['Bennett', 'timeline'] }, 'on')
  const hit = (inField: string): TeamOptAttack => ({
    path: nado,
    hits: 5,
    hitMode: 'avgHit',
    states: [timeline, at(recipient, inField), ...states],
  })
  const teamId = database.teams.new({
    loadoutData: database.teamChars.keys.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
    teamOpt: {
      ...initTeamOpt(),
      attacks: { [xiangling]: [hit('on'), hit('')] },
      rotationBuffs: [FIELD, recipient, timeline, ...states].map(
        ({ owner, path }) => ({ owner, path: [...path] })
      ),
    },
  })
  const teamOpt = () => database.teams.get(teamId)!.teamOpt!
  const rotation = () => teamOptCurrentSettings(database, teamId, teamOpt())
  const evaluate = (settings: ReturnType<typeof rotation>) =>
    evaluateTeamRotation(database, teamId, 'F', settings)!.total
  const worth = (...byHand: TeamOptBuffState[]) =>
    evaluate(
      memberTargetSettings(database, teamId, xiangling, byHand, rotation())!
    )
  return { database, teamId, rotation, evaluate, worth }
}

describe('what a member’s target deals with buffs set by hand on its pages', () => {
  it.each([
    ['a hit', nado],
    ['a custom target', ['custom', '0']],
    ['the rotation', teamRotationTargets.team],
  ])('changes with every one of them: %s', (_, target) => {
    const { worth } = team(target)
    const on = worth(at(FIELD, 'activeInArea'))
    const off = worth(at(FIELD, ''))
    expect(on).toBeGreaterThan(off * 1.2)
    // (as the rotation has it: between the two, or as most of the hits have it)
    expect(worth()).toBeGreaterThanOrEqual(off)
    expect(worth()).toBeLessThanOrEqual(on)
    // (a passive that a rule has on)
    expect(worth(at(BANE, ''))).toBeLessThan(worth())
  })

  it('changes with the team’s own switches', () => {
    const { database, teamId, worth } = team(
      ['normal', '0'],
      [['Fischl', 'TheStringless']]
    )
    const off = worth(at(SUPERCONDUCT, ''))
    const on = worth(at(SUPERCONDUCT, 'on'))
    expect(on).toBeGreaterThan(off * 1.1)
    expect(worth()).toBe(off)
    database.teams.set(teamId, {
      conditional: { reaction: { superconduct: 'on' } } as never,
    })
    expect(worth()).toBe(on)
  })

  it('has the members in a Polestar Field as its switches are', () => {
    const { database, teamId, rotation } = team(
      nado,
      [
        ['Odette', 'SacrificialSword'],
        ['Danica', 'SacrificialGreatsword'],
      ],
      [
        at({ owner: 'Odette', path: ['Odette', 'a0StellarRadiance'] }, 'ss'),
        at({ owner: 'Danica', path: ['Danica', 'a0StellarRadianceSc'] }, 'on'),
      ]
    )
    const inside = (value: string) => {
      const field = ['oppInsidePole', 'polestarStacks'].map((cond) =>
        at({ owner: 'team', path: ['reaction', cond] }, value)
      )
      const { conditionalOverrides } = memberTargetSettings(
        database,
        teamId,
        xiangling,
        field,
        rotation()
      )!
      return [
        conditionalOverrides?.Odette?.['Odette']?.['a0StellarRadiance'],
        conditionalOverrides?.Danica?.['Danica']?.['a0StellarRadianceSc'],
      ]
    }
    expect(inside('1')).toEqual(['sc', 'on'])
    // (off is said, over a member's own switch; Stellar Swirl's Radiance is no field's)
    expect(inside('')).toEqual(['ss', ''])
  })

  it('counts a buff for every hit of the rotation, or for none', () => {
    const { worth } = team(teamRotationTargets.team)
    const on = worth(at(FIELD, 'activeInArea'))
    const off = worth(at(FIELD, ''))
    expect(worth() / ((on + off) / 2)).toBeCloseTo(1, 9)
  })

  it('leaves the team’s damage as the rotation has it', () => {
    const { database, teamId, rotation, evaluate, worth } = team(
      teamRotationTargets.team
    )
    const before = evaluate(rotation())
    setBuffsByHand(database, teamId, xiangling, [{ ref: FIELD, value: '' }])
    expect(memberPage(database, teamId, xiangling)!.stateOf(FIELD).value).toBe(
      ''
    )
    expect(evaluate(rotation())).toBe(before)
    expect(worth()).toBe(before)
  })

  it('has nothing to tell without a target', () => {
    const { database, teamId, rotation } = team([])
    expect(
      memberTargetSettings(database, teamId, 'Bennett', [], rotation())
    ).toBeUndefined()
  })
})
