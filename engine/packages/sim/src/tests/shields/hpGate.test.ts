import { describe, expect, it } from 'vitest'
import { needsRotationCalculation } from '../../rotationCalculation'

describe('when a rotation tracks HP (plays with the team’s stats)', () => {
  it('always for members who read back their own HP drains or turn heals into Bond of Life', () => {
    for (const member of ['HuTao', 'Furina', 'Clorinde', 'Sigewinne'] as const)
      expect(needsRotationCalculation([member, 'Xingqiu'])).toBe(true)
  })

  it('for members who drain HP only others read, only with a reader (Xiao and Vermillion Hereafter)', () => {
    expect(needsRotationCalculation(['Xiao', 'Faruzan'])).toBe(false)
    expect(
      needsRotationCalculation(['Xiao', 'Faruzan'], {
        Xiao: { sets: { VermillionHereafter: 4 } },
      })
    ).toBe(true)
    expect(needsRotationCalculation(['Lynette', 'Bennett'])).toBe(true)
    // (Arlecchino's Bond of Life needs no stats: only heals she blocks, once HP can fall)
    expect(needsRotationCalculation(['Arlecchino', 'Bennett'])).toBe(false)
    expect(needsRotationCalculation(['Arlecchino', 'Xiao'])).toBe(true)
  })

  it('for members who only read HP, only with a starting HP below full (else it stays full)', () => {
    expect(needsRotationCalculation(['Bennett', 'Xingqiu'])).toBe(false)
    expect(
      needsRotationCalculation(['Bennett', 'Xingqiu'], undefined, {
        Xingqiu: 1,
      })
    ).toBe(false)
    expect(
      needsRotationCalculation(['Bennett', 'Xingqiu'], undefined, {
        Xingqiu: 0.6,
      })
    ).toBe(true)
    // (Vodyanitsa: her C4 reads the healed member's HP, which stays full without a drain)
    expect(needsRotationCalculation(['Vodyanitsa', 'Faruzan'])).toBe(false)
    expect(needsRotationCalculation(['Vodyanitsa', 'Xiao'])).toBe(true)
    // (one kept for a character no longer in the team)
    expect(
      needsRotationCalculation(['Bennett', 'Xingqiu'], undefined, {
        HuTao: 0.4,
      })
    ).toBe(false)
  })

  it('for Prototype Amber’s heals (shares of Max HP) only where its wielder’s Ocean-Hued Clam counts them', () => {
    const kokomi = (weapon: string, set: string) =>
      needsRotationCalculation(['SangonomiyaKokomi', 'Xingqiu'], {
        SangonomiyaKokomi: { weapon, sets: { [set]: 4 } },
      })
    expect(kokomi('PrototypeAmber', 'OceanHuedClam')).toBe(true)
    expect(kokomi('PrototypeAmber', 'TenacityOfTheMillelith')).toBe(false)
    expect(kokomi('ThrillingTalesOfDragonSlayers', 'OceanHuedClam')).toBe(false)
  })

  it('for gear: Bond and heal amounts always, HP thresholds only with a starting HP below full', () => {
    expect(
      needsRotationCalculation(['Xingqiu'], {
        Xingqiu: { weapon: 'FinaleOfTheDeep' },
      })
    ).toBe(true)
    expect(
      needsRotationCalculation(['Xingqiu'], {
        Xingqiu: { sets: { SongOfDaysPast: 4 } },
      })
    ).toBe(true)
    // (a KQM candidate's Bond is its own: only a worn one needs the stats)
    expect(
      needsRotationCalculation(['Xingqiu'], {
        Xingqiu: { candidates: { weapons: ['FinaleOfTheDeep'] } },
      })
    ).toBe(false)
    const homa = { Xiangling: { weapon: 'StaffOfHoma' } }
    expect(needsRotationCalculation(['Xiangling'], homa)).toBe(false)
    expect(
      needsRotationCalculation(['Xiangling'], homa, { Xiangling: 0.4 })
    ).toBe(true)
    // (a KQM candidate counts as worn)
    expect(
      needsRotationCalculation(
        ['Xiangling'],
        {
          Xiangling: { candidates: { sets: ['MarechausseeHunter'] } },
        },
        { Xiangling: 0.4 }
      )
    ).toBe(true)
  })
})
