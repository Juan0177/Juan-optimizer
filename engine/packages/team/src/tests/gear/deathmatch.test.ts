import { describe, expect, it } from 'vitest'
import { itemConditionals } from '../../itemConditionals'

describe('Deathmatch by rule', () => {
  it('counts one target (KQM’s standard enemy): ATK +24%, not the +16% of 2 or more opponents', () => {
    const { picked } = itemConditionals(
      { attacks: ['normal', 'skill', 'burst'], auras: [] } as never,
      { sets: [], weapons: ['Deathmatch'] }
    )
    expect(picked.map((p) => p.value)).toEqual(['oneOrNone'])
  })
})

describe('Slingshot by rule', () => {
  it('has its arrows land within 0.3 s: +DMG, not the -10% of a longer flight', () => {
    const { picked } = itemConditionals(
      { attacks: ['normal', 'charged'], auras: [] } as never,
      { sets: [], weapons: ['Slingshot'] }
    )
    expect(picked.map((p) => p.value)).toEqual(['less'])
  })
})

describe('Nighttime Whispers by rule', () => {
  const picked = (element: string, attacks: string[], auras: string[]) =>
    itemConditionals({ attacks, auras, element } as never, {
      sets: ['NighttimeWhispersInTheEchoingWoods'],
      weapons: [],
    }).picked.map((p) => p.path[1])

  it('counts its Crystallize half for a Geo attacker on the field with an element to crystallize', () => {
    const both = ['afterSkill', 'crystallize']
    expect(picked('geo', ['normal', 'skill'], ['geo', 'hydro'])).toEqual(both)
    expect(picked('geo', ['skill'], ['geo', 'hydro'])).toEqual(['afterSkill'])
    expect(picked('geo', ['normal', 'skill'], ['geo'])).toEqual(['afterSkill'])
  })
})
