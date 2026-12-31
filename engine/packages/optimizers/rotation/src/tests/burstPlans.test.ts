import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  energyFromRotation,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  everyNthBursts,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import type { PlannedRotation } from '../burstPlans'
import {
  burstCombinations,
  burstMembers,
  burstPlan,
  currentPlan,
  eachBurstPlan,
  playedPlan,
  withScenarioBurstEvery,
} from '../burstPlans'
import type { BurstChoices } from '../burstRewrite'

const team: CharacterKey[] = ['Columbina', 'Illuga', 'Linnea', 'Zibai']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const example =
  'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'
const rotation = (text: string, more?: Partial<PlannedRotation>) => ({
  text,
  names,
  ...more,
})
const planOf = (own: PlannedRotation, choices: BurstChoices) =>
  burstPlan(own, burstMembers(own), choices)

describe('burstMembers: who uses their Burst, and how often', () => {
  it('has only the members who use theirs, in the order they play', () => {
    expect(burstMembers(rotation(example))).toEqual([
      { characterKey: 'Columbina', name: 'Columbina', now: 1, instead: '' },
      { characterKey: 'Illuga', name: 'Illuga', now: 1, instead: '' },
      { characterKey: 'Zibai', name: 'Zibai', now: 1, instead: '' },
    ])
    const inFallbacks = 'Zibai E?/Q -> Illuga E[recast]Q -> Linnea E'
    expect(
      burstMembers(rotation(inFallbacks)).map((m) => m.characterKey)
    ).toEqual(['Zibai', 'Illuga'])
  })

  it('takes how often from what the tab measured or has set, not from the text', () => {
    const text = 'Columbina E Q? -> Illuga E Q -> Zibai E N1 Q/N4 N4 E'
    const now = (every?: PlannedRotation['every']) =>
      burstMembers(rotation(text, { every })).map((m) => m.now)
    // (not played yet: a Burst used only when ready is every 2nd rotation)
    expect(now()).toEqual([2, 1, 2])
    // (or as often as it is written)
    expect(
      burstMembers(
        rotation('Columbina E Q[every=3] -> Illuga E Q -> Zibai E Q?[every=2]')
      ).map((m) => m.now)
    ).toEqual([3, 1, 2])
    expect(now({})).toEqual([1, 1, 1])
    expect(now({ Columbina: 1, Illuga: 3, Zibai: 2 })).toEqual([1, 3, 2])
    // (0 on the calculator is a Burst that needs no Energy, not one that is never used)
    expect(now({ Illuga: 0 })).toEqual([1, 1, 1])
  })

  it('knows what is written for the rotations without it', () => {
    const text =
      'Columbina E [Q N1]?/[N2] -> Illuga [Q? N1 E : N4 E] -> Zibai Q'
    expect(burstMembers(rotation(text)).map((m) => m.instead)).toEqual([
      'N2',
      'N4 E',
      '',
    ])
  })
})

describe('burstPlan: a rotation with Bursts used more or less often', () => {
  it('has the text to play and the cadences to set for it', () => {
    expect(
      planOf(rotation(example), {
        Columbina: { cadence: 2 },
        Zibai: { cadence: 0, instead: 'N4' },
      })
    ).toMatchObject({
      key: 'Columbina:2 Zibai:0/N4',
      text: 'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 N4 N4 E N4 E N4 E N4 E',
      burstEvery: { Columbina: 2, Zibai: 0 },
    })
  })

  it('a change to what a member does now is none', () => {
    const own = rotation('Columbina E Q? -> Zibai E Q/N4', {
      every: { Columbina: 1, Zibai: 2 },
    })
    expect(
      planOf(own, {
        Columbina: { cadence: 1 },
        Zibai: { cadence: 2, instead: 'N4' },
      })
    ).toMatchObject({ key: '', choices: {}, text: own.text })
    // (another fallback is one)
    expect(planOf(own, { Zibai: { cadence: 2, instead: 'N1' } })).toMatchObject(
      {
        key: 'Zibai:2/N1',
        text: 'Columbina E Q? -> Zibai E Q/N1',
      }
    )
  })

  it('takes the frames set by hand along to where their actions are now', () => {
    const own = rotation('Columbina E Q -> Zibai E N1 Q N4', {
      edits: {
        1: { characterKey: 'Columbina', text: 'Q', frames: 90 },
        5: { characterKey: 'Zibai', text: 'N4', frames: 70 },
      },
    })
    expect(planOf(own, { Columbina: { cadence: 0 } })?.edits).toEqual({
      4: { characterKey: 'Zibai', text: 'N4', frames: 70 },
    })
    expect(
      planOf(own, { Columbina: { cadence: 2, instead: 'N1' } })?.edits
    ).toEqual({
      1: { characterKey: 'Columbina', text: 'Q/N1', frames: 90 },
      5: { characterKey: 'Zibai', text: 'N4', frames: 70 },
    })
  })

  it('is none when nothing is left to play or it does not read', () => {
    expect(
      planOf(rotation('Zibai Q'), { Zibai: { cadence: 0 } })
    ).toBeUndefined()
    expect(
      planOf(rotation(example), { Zibai: { cadence: 2, instead: 'banana' } })
    ).toBeUndefined()
  })
})

describe('burstCombinations', () => {
  it('has every combination once, those that change the fewest members first', () => {
    const plans = burstCombinations(
      rotation(example),
      burstMembers(rotation(example)),
      { Zibai: 'N4' }
    )
    expect(plans).toHaveLength(4 ** 3)
    expect(new Set(plans.map((p) => p.key)).size).toBe(4 ** 3)
    expect(plans.slice(0, 5).map((p) => p.key)).toEqual([
      '',
      'Columbina:2',
      'Columbina:3',
      'Columbina:0',
      'Illuga:2',
    ])
    const changed = plans.map((p) => Object.keys(p.choices).length)
    expect(changed).toEqual([...changed].sort((a, b) => a - b))
    expect(changed.filter((n) => n === 1)).toHaveLength(9)
    expect(plans.map((p) => p.key)).toContain('Columbina:3 Illuga:2 Zibai:2/N4')
  })

  it('has something else played in a Burst’s place as a change of its own', () => {
    const own = rotation(example, { set: { Zibai: 2 } })
    const keys = (instead: string) =>
      burstCombinations(
        own,
        burstMembers(own).filter((m) => m.characterKey === 'Zibai'),
        { Zibai: instead }
      ).map((p) => p.key)
    expect(keys('N4')).toEqual([
      '',
      'Zibai:1',
      'Zibai:2/N4',
      'Zibai:3/N4',
      'Zibai:0/N4',
    ])
    // (nothing is what is written)
    expect(keys('')).toEqual(['', 'Zibai:1', 'Zibai:3', 'Zibai:0'])
  })

  it('gives them one at a time', () => {
    const own = rotation(example)
    const plans = eachBurstPlan(own, burstMembers(own))
    expect(plans.next().value).toMatchObject({ key: '', text: example })
    expect(plans.next().value).toMatchObject({ key: 'Columbina:2' })
    expect([...plans]).toHaveLength(4 ** 3 - 2)
  })

  it('has every rotation for a Burst set to every 2nd, though its text is the same', () => {
    const keys = (own: PlannedRotation) =>
      burstCombinations(own, burstMembers(own)).map((p) => p.key)
    const text = 'Zibai E Q N4'
    expect(keys(rotation(text, { set: { Zibai: 2 } }))).toEqual([
      '',
      'Zibai:1',
      'Zibai:3',
      'Zibai:0',
    ])
    const set = rotation(text, { set: { Zibai: 2 } })
    const every = planOf(set, { Zibai: { cadence: 1 } })!
    expect(playedPlan(set, every)).toBe(
      playedPlan({}, currentPlan(rotation(text)))
    )
    expect(playedPlan(set, currentPlan(set))).not.toBe(playedPlan(set, every))
  })

  it('leaves out what plays the same as another', () => {
    // (a Burst inside a Skill's group is played whenever that is: every rotation is as it is)
    const own = rotation('Zibai [E Q]?/[N2] N4')
    const plans = burstCombinations(own, [
      { characterKey: 'Zibai', name: 'Zibai', now: 2, instead: '' },
    ])
    expect(plans.map((p) => p.key)).toEqual(['', 'Zibai:3', 'Zibai:0'])
  })
})

describe('withScenarioBurstEvery', () => {
  const calculator = defaultEnergyCalculator(team, 20)
  const editedOf = (own: typeof calculator, k: CharacterKey) => [
    own.members[k]?.burstEvery,
    own.members[k]?.edited,
  ]
  it('sets cadences as a Burst chip does', () => {
    const own = withScenarioBurstEvery(calculator, { Zibai: 1, Illuga: 3 })
    expect(editedOf(own, 'Zibai')).toEqual([1, ['burstEvery']])
    expect(editedOf(own, 'Illuga')).toEqual([3, ['burstEvery']])
    expect(own.members.Columbina).toBe(calculator.members.Columbina)
  })
  it("a plan's: none for every rotation or never, its text says those", () => {
    const set = withScenarioBurstEvery(calculator, {
      Zibai: 2,
      Illuga: 2,
      Columbina: 2,
    })
    const own = withScenarioBurstEvery(
      set,
      { Zibai: 1, Illuga: 0, Columbina: 3 },
      false
    )
    expect(editedOf(own, 'Zibai')).toEqual([1, undefined])
    expect(editedOf(own, 'Illuga')).toEqual([0, undefined])
    expect(editedOf(own, 'Columbina')).toEqual([3, ['burstEvery']])
  })
})

it('a Burst every 2nd rotation needs less Energy, and what is played in its place is', () => {
  const play = (choices: BurstChoices) => {
    const { text, burstEvery } = planOf(rotation(example), choices)!
    const parsed = parseRotation(text, names)
    const nth = everyNthBursts(parsed, burstEvery)
    const sim = simulateRotation({
      rotation: nth?.rotation ?? parsed,
      members: team,
      elements: Object.fromEntries(
        team.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: {},
      repeats: 4,
      keep: 'last2',
    })
    const counted = 2 * (nth?.loops ?? 1)
    const calculator = withScenarioBurstEvery(
      withRotationEnergy(
        defaultEnergyCalculator(team, sim.frames / 60 / counted),
        team,
        energyFromRotation(sim, team, counted, {})
      ),
      burstEvery
    )
    const hits = (tag: string) =>
      sim.hits.filter((h) => h.characterKey === 'Zibai' && h.tag === tag)
        .length / counted
    return {
      er: calculateEnergyRecharge(team, calculator).targets,
      normals: hits('normal'),
      bursts: hits('burst'),
    }
  }
  const now = play({})
  const rarer = play({
    Columbina: { cadence: 2 },
    Zibai: { cadence: 2, instead: 'N4' },
  })
  expect(rarer.er.Columbina!).toBeLessThan(now.er.Columbina!)
  expect(rarer.er.Zibai!).toBeLessThanOrEqual(now.er.Zibai!)
  expect(rarer.bursts).toBeLessThan(now.bursts)
  expect(rarer.normals).toBeGreaterThan(now.normals)
})
