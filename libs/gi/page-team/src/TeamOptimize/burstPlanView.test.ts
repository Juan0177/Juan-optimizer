import type { BurstChoices } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { PlanBuilds } from '@genshin-optimizer/gi/rotation-search'
import {
  burstBoards,
  burstStore,
  forgetBursts,
  otherPlan,
} from '@genshin-optimizer/gi/rotation-search'
import type { TFunction } from 'i18next'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  changedBursts,
  comparedSteps,
  everyOf,
  gainOf,
  gearRows,
  planBursts,
  planText,
  shortNeeds,
  shortReasons,
  shownEr,
} from './burstPlanView'

const team: CharacterKey[] = ['Navia', 'Furina', 'Bennett']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const text = 'Furina E Q -> Bennett E Q -> Navia E Q N3'

/** `t` with the English defaults */
const t = ((
  _: string,
  own: string | (Record<string, unknown> & { defaultValue?: string })
) => {
  const values = typeof own === 'string' ? {} : own
  const base = typeof own === 'string' ? own : own.defaultValue!
  return base.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values[k]))
}) as unknown as TFunction

const board = () =>
  burstBoards({
    text,
    names,
    opener: { text: '' },
    edits: {},
    set: {},
  }).boardOf(burstStore('team', 'team').get())
const planOf = (choices: BurstChoices) => board().planOf(choices)!
const buildsOf = (dps: number, more?: object) =>
  ({
    shown: { dps, time: 20 },
    every: {},
    result: { builds: {} },
    source: {},
    ...more,
  }) as unknown as PlanBuilds

afterEach(forgetBursts)

describe('comparedSteps: a rotation beside the one it was made of', () => {
  const compared = (now: string, before: string) => {
    const { steps, gone, isChanged } = comparedSteps(
      rotationWords(now, names),
      rotationWords(before, names)
    )
    return {
      isChanged,
      text: steps
        .map(({ name, words }, i) =>
          [name, ...words.map((w, k) => (gone[i][k] ? `-${w}-` : w))].join(' ')
        )
        .join(' > '),
    }
  }

  it('has a word that was taken out where it was', () => {
    expect(compared('Furina E Q -> Navia E N3', 'Furina E Q -> Navia E Q N3'))
      // (Navia's Burst only)
      .toEqual({ isChanged: true, text: 'Furina E Q > Navia E -Q- N3' })
  })

  it('has it beside what is in its place, unless that still has it', () => {
    expect(compared('Navia E N1 N3', 'Navia E Q N3').text).toBe(
      'Navia E -Q- N1 N3'
    )
    expect(compared('Navia E Q/N1 N3', 'Navia E Q N3')).toEqual({
      isChanged: true,
      text: 'Navia E Q/N1 N3',
    })
  })

  it('has a whole visit that is gone', () => {
    expect(
      compared(
        'Furina E -> Navia E Q N3 -> Furina E',
        'Furina E -> Bennett Q -> Navia E Q N3 -> Furina E'
      )
    ).toEqual({
      isChanged: true,
      text: 'Furina E > Bennett -Q- > Navia E Q N3 > Furina E',
    })
  })

  it('tells the visits of one member apart by what they play', () => {
    expect(
      compared(
        'Navia E N3 -> Furina E',
        'Navia Q -> Furina Q -> Navia E N3 -> Furina E'
      ).text
    ).toBe('Navia -Q- > Furina -Q- > Navia E N3 > Furina E')
  })

  it('has nothing to say of the same rotation', () => {
    expect(compared(text, text)).toEqual({
      isChanged: false,
      text: 'Furina E Q > Bennett E Q > Navia E Q N3',
    })
  })
})

describe('a Burst plan as it is told', () => {
  it('names its members in the order they play, with what is played instead', () => {
    const plan = planOf({
      Navia: { cadence: 0, instead: 'N3 CA' },
      Furina: { cadence: 2 },
    })
    expect(planText(t, plan, names)).toBe(
      'Furina every 2nd, Navia never (N3 CA instead)'
    )
    expect(changedBursts(plan, names).map((b) => b.characterKey)).toEqual([
      'Furina',
      'Navia',
    ])
    expect(planText(t, planOf({}), names)).toBe('Your rotation')
    expect(planText(t, otherPlan('Furina E'), names)).toBe('Other rotation')
  })

  it('has every Burst as often as its builds’ play counted it', () => {
    const plan = planOf({ Furina: { cadence: 2 } })
    const everyIn = (builds?: PlanBuilds) =>
      everyOf(planBursts(plan, board(), names, builds))
    expect(everyIn()).toEqual({ Furina: 2, Bennett: 1, Navia: 1 })
    expect(
      everyIn(buildsOf(100, { every: { Furina: 2, Bennett: 3 } }))
    ).toEqual({ Furina: 2, Bennett: 3, Navia: 1 })
    // (a Burst that is never used stays so)
    expect(
      everyOf(
        planBursts(
          planOf({ Furina: { cadence: 0 } }),
          board(),
          names,
          buildsOf(100, { every: { Furina: 1 } })
        )
      )
    ).toEqual({ Furina: 0, Bennett: 1, Navia: 1 })
  })

  it('has another rotation’s own Bursts', () => {
    expect(
      planBursts(otherPlan('Navia E Q -> Bennett E'), board(), names)
    ).toEqual([{ characterKey: 'Navia', name: 'Navia', every: 1, instead: '' }])
  })
})

describe('what a plan’s builds come to', () => {
  it('compares only DPS that counts', () => {
    expect(gainOf(buildsOf(110), buildsOf(100))).toBeCloseTo(0.1)
    expect(gainOf(buildsOf(110), undefined)).toBeUndefined()
    const short = { short: { Furina: { needs: 250, reached: 180 } } }
    expect(gainOf(buildsOf(110, short), buildsOf(100))).toBeUndefined()
    expect(gainOf(buildsOf(110), buildsOf(100, short))).toBeUndefined()
    expect(
      gainOf({ failure: { cause: 'x' } } as never, buildsOf(100))
    ).toBeUndefined()
  })

  it('shows no Energy Recharge that no build has', () => {
    expect(shownEr(182.4)).toBe(182)
    expect(shownEr(1500)).toBeUndefined()
    expect(shownEr(undefined)).toBeUndefined()
  })

  it('says whose Energy Recharge is short', () => {
    const short = {
      Bennett: { needs: 251.4, reached: 180 },
      Furina: { needs: 1500, reached: 180 },
    }
    expect(shortReasons(t, { short }, names)).toEqual([
      'Not enough Energy Recharge: Furina can’t have a Burst ready in time, Bennett needs 251% and has 180%.',
    ])
    // (on one line: a need no build has is no number)
    expect(shortNeeds(t, short, names)).toBe('Bennett needs 251% ER')
    expect(
      shortNeeds(t, { ...short, Navia: { needs: 130, reached: 120 } }, names)
    ).toBe('Navia needs 130% ER, Bennett needs 251% ER')
  })
})

describe('shortReasons: a minimum that is missed for the Energy Recharge', () => {
  // juanlab: i nomi delle statistiche (KeyMap) in inglese, come i testi attesi
  beforeAll(() => globalThis.localStorage?.setItem('i18nextLng', 'en'))
  const missed = (path: string, value: number, min: number) => ({
    path: ['total', path],
    value,
    min,
  })
  const failure = {
    type: 'requirements',
    shortfalls: {
      Furina: [missed('enerRech_', 1.2, 1.7)],
      Navia: [missed('critRate_', 0.854, 1)],
    },
  } as never

  it('says which one, not that it needs what it has', () => {
    const short = { Navia: { needs: 167.3, reached: 167.3 } }
    expect(shortReasons(t, { short, failure }, names)).toEqual([
      'With the 167% Energy Recharge Navia needs, another minimum you set is out of reach: CRIT Rate 85.4%, needs 100%.',
    ])
    expect(
      shortReasons(
        t,
        { short: { ...short, Furina: { needs: 170, reached: 120 } }, failure },
        names
      )
    ).toEqual([
      'Not enough Energy Recharge: Furina needs 170% and has 120%.',
      expect.stringMatching(/^With the 167% Energy Recharge Navia needs/),
    ])
  })
})

describe('gearRows: what is new in a plan’s builds', () => {
  const kqm = (weapon: string, sands: string, sets: object) =>
    buildsOf(100, {
      er: { Navia: weapon === 'Akuoumaru' ? 100 : 120 },
      result: {
        builds: {
          Navia: {
            weapon: { key: weapon, refinement: 1 },
            sets,
            mains: { sands, goblet: 'geo_dmg_', circlet: 'critRate_' },
          },
        },
      },
    })

  it('marks another weapon, other sets and other main stats (KQM)', () => {
    const before = kqm('Akuoumaru', 'atk_', { GoldenTroupe: 4 })
    const [same] = gearRows({} as never, names, before, before)
    expect(same).toMatchObject({
      isNewWeapon: false,
      areNewSets: false,
      mains: [],
      newArtifacts: 0,
    })
    const [row, , last] = gearRows(
      {} as never,
      names,
      kqm('Verdict', 'enerRech_', { GoldenTroupe: 2, NoblesseOblige: 2 }),
      before
    )
    expect(row).toMatchObject({
      characterKey: 'Navia',
      er: 120,
      erBefore: 100,
      isNewWeapon: true,
      areNewSets: true,
      mains: [{ slot: 'sands', from: 'atk_', to: 'enerRech_' }],
    })
    // (a member without builds has a row all the same)
    expect(last).toMatchObject({ characterKey: 'Bennett', gear: undefined })
  })

  it('counts the artifacts that change (Team optimize)', () => {
    const arts = Object.fromEntries(
      ['a1', 'a2', 'a3', 'a4', 'a5', 'b5'].map((id) => [
        id,
        {
          setKey:
            id === 'a5' || id === 'b5' ? 'NoblesseOblige' : 'GoldenTroupe',
          mainStatKey: id === 'b5' ? 'hp_' : 'atk_',
        },
      ])
    )
    const database = {
      arts: { get: (id: string) => arts[id] },
      weapons: { get: () => ({ key: 'Verdict', refinement: 1 }) },
    } as unknown as ArtCharDatabase
    const own = (circlet: string) =>
      buildsOf(100, {
        result: {
          weapons: { Navia: 'w' },
          builds: {
            Navia: {
              flower: 'a1',
              plume: 'a2',
              sands: 'a3',
              goblet: 'a4',
              circlet,
            },
          },
        },
      })
    const [row] = gearRows(database, names, own('b5'), own('a5'))
    expect(row).toMatchObject({
      gear: { sets: { GoldenTroupe: 4 } },
      isNewWeapon: false,
      areNewSets: false,
      newArtifacts: 1,
      mains: [{ slot: 'circlet', from: 'atk_', to: 'hp_' }],
    })
  })
})
