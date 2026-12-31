import { describe, expect, it } from 'vitest'
import { readGcsimTeam } from './gcsimTeam'

const memberOf = (lines: string) =>
  readGcsimTeam(`bennett char lvl=80/90 cons=6 talent=1,9,10;\n${lines}`)
    .members[0]!

describe('the team of a gcsim config', () => {
  it('has each member as the config sets them', () => {
    const { members, enemies } = readGcsimTeam(`
      # a comment; raiden char lvl=1/20 cons=0 talent=1,1,1;
      bennett char lvl=80/90 cons=6 talent=1,9,10 +params=[start_hp%=40,start_energy=0];
      Bennett add weapon="favoniussword" refine=5 lvl=70/80 +params=[a=1]; // another
      bennett add set="noblesseoblige" count=4 +params=[b=2];
      bennett add stats hp=4780 atk=311 er=0.518 pyro%=0.466 cr=0.311;
      bennett add stats er=0.055*4 cd=0.0662*2 hp=253.94;
      active bennett;
      bennett burst, skill;`)
    expect(enemies).toBe(0)
    expect(members).toHaveLength(1)
    expect(members[0]).toMatchObject({
      name: 'bennett',
      level: 80,
      maxLevel: 90,
      constellation: 6,
      talent: { auto: 1, skill: 9, burst: 10 },
      startHp: 40,
      startsEmpty: true,
      weapon: { name: 'favoniussword', refinement: 5, level: 70, maxLevel: 80 },
      sets: { noblesseoblige: 4 },
      mains: { sands: 'enerRech_', goblet: 'pyro_dmg_', circlet: 'critRate_' },
      fourStar: [],
    })
    const { substats } = members[0]!
    expect(substats.enerRech_).toBeCloseTo(22)
    expect(substats.critDMG_).toBeCloseTo(13.24)
    expect(substats.hp).toBeCloseTo(253.94)
  })

  it('has main stats and substats apart where they are in one line', () => {
    const { mains, substats } = memberOf(
      'bennett add stats hp=4780 atk=311 er=0.518 pyro%=0.466 cr=0.311 er=2;'
    )
    expect(mains).toEqual({
      sands: 'enerRech_',
      goblet: 'pyro_dmg_',
      circlet: 'critRate_',
    })
    expect(substats).toEqual({ enerRech_: expect.closeTo(200) })
    expect(
      memberOf('bennett add stats hp=4780 atk=311 em=187 em=187 em=187;').mains
    ).toEqual({ sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' })
  })

  it('knows a 4★ piece by its main stat', () => {
    const { mains, fourStar } = memberOf(
      'bennett add stats hp=3571 atk=232 er=0.387 pyro%=0.348 cr=0.232;'
    )
    expect(mains).toEqual({
      sands: 'enerRech_',
      goblet: 'pyro_dmg_',
      circlet: 'critRate_',
    })
    expect(fourStar).toEqual(['flower', 'plume', 'sands', 'goblet', 'circlet'])
  })

  it('knows gcsim’s short names', () => {
    const { weapon, sets } = memberOf(
      'bennett add weapon="favsword" refine=5 lvl=90/90; bennett add set="no" count=4;'
    )
    expect(weapon!.name).toBe('FavoniusSword')
    expect(sets).toEqual({ NoblesseOblige: 4 })
  })

  it('says when stats are not five artifacts’', () => {
    expect(memberOf('bennett add stats atk=2000 cr=0.8;').mains).toBeUndefined()
    expect(memberOf('').mains).toBeUndefined()
  })

  it('has the enemy, and how many there are', () => {
    const { enemy, enemies, swapFrames } = readGcsimTeam(`
      options swap_delay=5 iteration=1;
      target lvl=95 resist=0.1 pyro=0.7 radius=2 pos=0,2.4 hp=4000000 freeze_resist=1;
      target lvl=88 resist=0.1;`)
    expect(enemies).toBe(2)
    expect(swapFrames).toBe(5)
    expect(enemy).toMatchObject({
      level: 95,
      hp: 4_000_000,
      freezeImmune: true,
    })
    expect(enemy!.resistances.pyro).toBeCloseTo(70)
    expect(enemy!.resistances.hydro).toBeCloseTo(10)
    expect(
      readGcsimTeam('target lvl=100 resist=0.1 hp=999999999;').enemy
    ).not.toHaveProperty('hp')
  })
})
