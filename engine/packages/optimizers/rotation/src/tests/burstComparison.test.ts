import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BurstResults, NextPlanOptions } from '../burstComparison'
import { burstEstimates, burstWorth, nextBurstPlan } from '../burstComparison'
import { burstCombinations, burstMembers, singleKeys } from '../burstPlans'

const team: CharacterKey[] = ['Furina', 'Navia', 'Bennett']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const rotation = {
  text: 'Furina E Q -> Bennett E Q -> Navia E Q N3',
  names,
}
const members = burstMembers(rotation)
const plans = burstCombinations(rotation, members)
const most = { more: 8, near: 0.01 }

/** A team where each change is worth this much, and any two together `apart` less */
const worthOf: Record<string, number> = {
  'Furina:2': 30,
  'Furina:3': 20,
  'Furina:0': -50,
  'Bennett:2': -100,
  'Bennett:3': -200,
  'Bennett:0': -400,
  'Navia:2': 10,
  'Navia:3': -5,
  'Navia:0': -40,
}
const dpsOf = (key: string, off: Record<string, number> = {}) =>
  key
    .split(' ')
    .filter(Boolean)
    .reduce((sum, own) => sum + worthOf[own] + (off[own] ?? 0), 1000)
const known = (
  found: Record<string, number | null>,
  anchor: string | undefined = ''
): BurstResults => ({
  dps: new Map(Object.entries(found)),
  // (played with builds made for another plan: a tenth less)
  worth: new Map(plans.map(({ key }) => [key, dpsOf(key) * 0.9])),
  anchor,
})

/** Everything a comparison finds builds for, in its order */
function findAll(
  dps: (key: string) => number | null,
  options: NextPlanOptions = most,
  worth = (key: string) => dpsOf(key)
) {
  const found = new Map<string, number | null>()
  let anchor: string | undefined
  const order: string[] = []
  let { more } = options
  for (;;) {
    const next = nextBurstPlan(
      plans,
      {
        dps: found,
        worth: new Map(plans.map((p) => [p.key, worth(p.key)])),
        anchor,
      },
      { ...options, more }
    )
    if (!next) return { order, found }
    order.push(next.key)
    if (singleKeys(next).length > 1) more--
    found.set(next.key, dps(next.key))
    if (found.get(next.key) !== null) anchor ??= next.key
  }
}

describe('burstWorth: what a plan is worth with the builds of another', () => {
  const score = (dps: number, Furina: number) => ({
    dps,
    time: 20,
    warnings: [],
    er: { Furina },
  })
  const now = score(1000, 180)

  it('is its DPS where Energy Recharge has no price', () => {
    const worth = burstWorth(now, { funded: { Furina: 180 } })
    expect(worth(now)).toBeCloseTo(1000)
    expect(worth(score(980, 120))).toBeCloseTo(980)
    // (more than any build has: its own may need less)
    expect(worth(score(980, 1500))).toBeCloseTo(980)
  })

  it('counts what needing more or less Energy Recharge changes, up to the most there is', () => {
    const prices = { Furina: { roll: 5, er: 6, floor: 100, cap: 240 } }
    const worth = burstWorth(now, { prices })
    expect(worth(now)).toBeCloseTo(1000)
    expect(worth(score(980, 120))).toBeCloseTo(980 + (60 / 6) * 5)
    expect(worth(score(1000, 240))).toBeCloseTo(1000 - (60 / 6) * 5)
    expect(worth(score(1000, 1500))).toBeCloseTo(worth(score(1000, 240)))
  })
})

describe('burstEstimates: about what a plan comes to', () => {
  it('is what it is worth beside the plan the builds are of', () => {
    const estimates = burstEstimates(plans, known({ '': 1000 }))
    expect(estimates.get('')).toBe(1000)
    expect(estimates.get('Furina:2')).toBeCloseTo(1027)
    expect(estimates.get('Furina:2 Navia:2')).toBeCloseTo(1036)
    expect(burstEstimates(plans, known({}, undefined)).size).toBe(0)
  })

  it('a combination is put right by how far off each of its changes was', () => {
    const estimates = burstEstimates(
      plans,
      known({ '': 1000, 'Furina:2': 1037, 'Navia:2': 1004 })
    )
    // (Furina's change 10 more than expected, Navia's 5 less)
    expect(estimates.get('Furina:2 Navia:2')).toBeCloseTo(1036 + 10 - 5)
    // (a change with no builds says nothing)
    expect(
      burstEstimates(plans, known({ '': 1000, 'Furina:2': null })).get(
        'Furina:2 Navia:2'
      )
    ).toBeCloseTo(1036)
  })
})

describe('nextBurstPlan', () => {
  it('begins with the rotation as it is, then the changes expected to bring the most', () => {
    const { order } = findAll((key) => dpsOf(key), { more: 0, near: 0 })
    expect(order).toEqual([
      '',
      'Furina:2',
      'Furina:3',
      'Navia:2',
      'Navia:3',
      'Navia:0',
      'Furina:0',
      'Bennett:2',
      'Bennett:3',
      'Bennett:0',
    ])
  })

  it('tries a combination as soon as it may be the best and its changes have builds', () => {
    const { order, found } = findAll((key) => dpsOf(key))
    expect(order.slice(0, 5)).toEqual([
      '',
      'Furina:2',
      'Furina:3',
      'Navia:2',
      'Furina:2 Navia:2',
    ])
    // (each change on its own, whatever it is worth)
    expect(
      plans.filter((p) => Object.keys(p.choices).length === 1)
    ).toHaveLength(9)
    for (const plan of plans)
      if (Object.keys(plan.choices).length === 1)
        expect(found.has(plan.key)).toBe(true)
    // (none that is out of the running)
    expect(order.filter((key) => key.includes(' '))).not.toContain(
      'Furina:2 Bennett:2'
    )
  })

  it('finds the best where the builds of the plan played tell it wrong', () => {
    // (Bennett's Burst every 2nd rotation frees an Energy Recharge Sands: much better than it looks)
    const off = { 'Bennett:2': 140 }
    const { found } = findAll((key) => dpsOf(key, off))
    const best = Math.max(...plans.map((p) => dpsOf(p.key, off)))
    expect(Math.max(...[...found.values()].map((v) => v ?? 0))).toBe(best)
  })

  it('several at once: whichever ends first, the same plans get builds, the best one too', () => {
    const off = { 'Navia:2': 15, 'Bennett:2': 90 }
    const isSingle = (key: string) => !key.includes(' ')
    const findAtOnce = (endsNext: (going: string[]) => number) => {
      const found = new Map<string, number | null>([['', dpsOf('')]])
      const going: string[] = []
      let { more } = most
      for (;;) {
        const next =
          going.length < 3 &&
          nextBurstPlan(plans, known(Object.fromEntries(found)), {
            near: 0.03,
            more,
            going: new Set(going),
          })
        if (next) {
          expect(going).not.toContain(next.key)
          // (combinations: once every change of one member has builds)
          if (!isSingle(next.key)) {
            more--
            expect([...found.keys()].filter(isSingle)).toHaveLength(10)
          }
          going.push(next.key)
          continue
        }
        if (!going.length) return found
        const [key] = going.splice(endsNext(going), 1)
        found.set(key, dpsOf(key, off))
      }
    }
    const first = findAtOnce(() => 0)
    const combinations = [...first.keys()].filter((key) => !isSingle(key))
    expect(combinations.length).toBeGreaterThan(2)
    expect(combinations.length).toBeLessThanOrEqual(most.more)
    expect(Math.max(...[...first.values()].map((v) => v ?? 0))).toBe(
      Math.max(...plans.map(({ key }) => dpsOf(key, off)))
    )
    for (const endsNext of [
      (going: string[]) => going.length - 1,
      (going: string[]) => Math.floor(going.length / 2),
    ])
      expect(findAtOnce(endsNext)).toEqual(first)
  })

  it('stops at the most combinations it may try, unless one is asked for', () => {
    const { order, found } = findAll((key) => dpsOf(key), { more: 2, near: 1 })
    expect(order.filter((key) => key.includes(' '))).toHaveLength(2)
    const asked = ['Bennett:0 Navia:0', 'nobody:2'].map(
      (key) =>
        nextBurstPlan(
          plans,
          { dps: found, worth: new Map(), anchor: '' },
          { more: 0, near: 1, asked: [key] }
        )?.key
    )
    expect(asked).toEqual(['Bennett:0 Navia:0', undefined])
  })

  it('finds nothing but what is asked for where only that is wanted', () => {
    const next = (dps: Record<string, number>) =>
      nextBurstPlan(plans, known(dps), {
        ...most,
        asked: ['', 'Navia:2 Bennett:2', 'Furina:2 Navia:2'],
        onlyAsked: true,
      })?.key
    expect(next({})).toBe('')
    expect(next({ '': 1000 })).toBe('Furina:2 Navia:2')
    expect(next({ '': 1000, 'Furina:2 Navia:2': 1040 })).toBeUndefined()
  })

  it('where the rotation as it is has no builds, eases the members it is out of reach for first', () => {
    const none = { more: 0, near: 0 }
    // (Bennett can't fund his Burst every rotation, whatever the others do)
    const needsFewer = (key: string) =>
      key.includes('Bennett:') ? dpsOf(key) : null
    const short: CharacterKey[] = ['Bennett']
    const { order } = findAll(needsFewer, { ...none, short })
    expect(order.slice(0, 2)).toEqual(['', 'Bennett:2'])
    expect(order).toHaveLength(10)
    // (two of them: both at once)
    const both = findAll(
      (key) =>
        key.includes('Bennett:') && key.includes('Furina:') ? dpsOf(key) : null,
      { ...most, short: ['Bennett', 'Furina'] }
    )
    expect(both.order.slice(0, 2)).toEqual(['', 'Furina:2 Bennett:2'])
    // (nothing they can do has builds: each change once, and no more than those few together)
    const never = findAll(() => null, { ...most, short: ['Bennett', 'Furina'] })
    expect(never.order).toHaveLength(1 + 8 + 9)
    // (not known who: as they come)
    expect(findAll(needsFewer, none).order.slice(0, 5)).toEqual([
      '',
      'Furina:2',
      'Furina:3',
      'Furina:0',
      'Bennett:2',
    ])
  })
})
