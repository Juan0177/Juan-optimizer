import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { Health } from '../../health'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type {
  BondChange,
  HpChange,
  KitModel,
  RotationCalculation,
} from '../../types'

it('stops thresholded drains, caps heals, and reports effective change separately from overheal', () => {
  const health = new Health(() => 20000)
  expect(health.drain('Furina', 0.49, { threshold: 0.5 }).ratio).toBeCloseTo(
    0.49
  )
  expect(health.drain('Furina', 0.03, { threshold: 0.5 }).ratio).toBeCloseTo(
    0.03
  )
  expect(health.ratio('Furina')).toBeCloseTo(0.48)
  expect(health.drain('Furina', 0.03, { threshold: 0.5 }).amount).toBe(0)
  const healed = health.heal('Furina', 15000)
  expect(healed.amount).toBeCloseTo(10400)
  expect(healed.ratio).toBeCloseTo(0.52)
  expect(healed.overheal).toBeCloseTo(4600)
  expect(healed.bondAbsorbed).toBe(0)
  expect([healed.before, healed.after]).toEqual([expect.closeTo(0.48), 1])
  expect(health.ratio('Furina')).toBe(1)
})

it('keeps the HP share when Max HP changes (kqmsim hp.go)', () => {
  let maximum = 20000
  const health = new Health(() => maximum)
  health.drain('Furina', 0.25)
  maximum = 30000
  expect(health.ratio('Furina')).toBe(0.75)
  maximum = 10000
  expect(health.ratio('Furina')).toBe(0.75)
  expect(health.heal('Furina', 2500).amount).toBeCloseTo(2500)
  expect(() => new Health(() => Number.NaN).heal('Furina', 1)).toThrow(
    'positive, finite Max HP'
  )
})

it('drains a share of current HP, and never below a floor', () => {
  const health = new Health(() => 10000)
  // (Hu Tao's Skill: 30% of current HP)
  for (const expected of [0.7, 0.49, 0.343])
    expect(health.drain('HuTao', 0.3, { ofCurrent: true }).after).toBeCloseTo(
      expected
    )
  // (Kuki's Skill never takes her below 20%; Lyney's Prop Arrow only above 60% and not below it)
  health.drain('KukiShinobu', 0.75)
  expect(
    health.drain('KukiShinobu', 0.3, { ofCurrent: true, floor: 0.2 }).after
  ).toBeCloseTo(0.2)
  health.drain('Lyney', 0.3)
  expect(
    health.drain('Lyney', 0.2, { threshold: 0.6, floor: 0.6 }).ratio
  ).toBeCloseTo(0.1)
  expect(health.drain('Lyney', 0.2, { threshold: 0.6, floor: 0.6 }).ratio).toBe(
    0
  )
})

it('ignores what isn’t a positive amount, and float noise above a threshold or floor', () => {
  const health = new Health(() => 10000)
  for (const bad of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
    expect(health.drain('Lyney', bad).amount).toBe(0)
    expect(health.heal('Lyney', bad).amount).toBe(0)
    expect(health.addBond('Lyney', bad).after).toBe(0)
  }
  expect(health.ratio('Lyney')).toBe(1)
  // (0.1 + 0.1 + 0.2 leaves 0.6000000000000001: at the floor, not above it)
  health.drain('Lyney', 0.1)
  health.drain('Lyney', 0.1)
  health.drain('Lyney', 0.2)
  expect(health.ratio('Lyney')).not.toBe(0.6)
  expect(
    health.drain('Lyney', 0.2, { threshold: 0.6, floor: 0.6 }).amount
  ).toBe(0)
})

it('starts each member at their starting share, full when unset', () => {
  const health = new Health(
    () => 10000,
    (key) => (key === 'HuTao' ? 0.4 : undefined)
  )
  expect(health.ratio('HuTao')).toBe(0.4)
  expect(health.ratio('Xingqiu')).toBe(1)
})

it('pays Bond of Life off before healing HP, and counts what was cleared since it grew from 0', () => {
  const health = new Health(() => 10000)
  health.drain('Arlecchino', 0.5)
  expect(health.addBond('Arlecchino', 0.65)).toEqual({
    before: 0,
    after: 0.65,
    cleared: 0,
  })
  // (capped at twice Max HP)
  expect(health.addBond('Arlecchino', 5).after).toBe(2)
  health.consumeBond('Arlecchino', 1.4)
  const healed = health.heal('Arlecchino', 7000)
  expect(healed.bondAbsorbed).toBeCloseTo(6000)
  expect(healed.amount).toBeCloseTo(1000)
  expect(health.bondRatio('Arlecchino')).toBe(0)
  expect(health.ratio('Arlecchino')).toBeCloseTo(0.6)
  // (cleared: the 1.4 consumed plus the 0.6 healed off, in HP)
  expect(health.bondClearedOf('Arlecchino')).toBeCloseTo(20000)
  expect(health.addBond('Arlecchino', 0.25).cleared).toBe(0)
})

const calculate: RotationCalculation = (_character, path) => {
  if (path.join('.') === 'total.hp') return 20000
  if (path[0] === 'total') return 0
  return 3000
}

it('applies Prototype Amber healing to each recipient’s HP on their own hitlag-paused clock', () => {
  for (const [refinement, amount] of [
    [1, 800],
    [5, 1200],
  ] as const) {
    const heals: { member: CharacterKey; t: number; amount: number }[] = []
    const healer: KitModel = {
      characterKey: 'Vodyanitsa',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        c.at(0, (at) => {
          for (const member of at.members) at.drainHp(member, 0.6)
        })
      },
      onHpChange(c, _s, change) {
        if (change.kind === 'heal')
          heals.push({
            member: change.characterKey,
            t: c.now,
            amount: change.amount,
          })
      },
      act: () => ({ frames: 1 }),
    }
    const melee: KitModel = {
      characterKey: 'Skirk',
      element: 'cryo',
      source: 'test',
      act(c) {
        c.hit(106, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 8,
          label: 'Pause before first heal',
        })
        c.hit(226, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 4,
          label: 'Pause again',
        })
        return { frames: 1 }
      },
    }
    const team: CharacterKey[] = ['Vodyanitsa', 'Skirk']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Vodyanitsa Q -> Skirk E W7',
        team.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: team,
      constellations: {},
      elements: { Vodyanitsa: 'hydro', Skirk: 'cryo' },
      repeats: 1,
      keep: 'all',
      calculate,
      kits: { Vodyanitsa: healer, Skirk: melee },
      gear: { Vodyanitsa: { weapon: 'PrototypeAmber', refinement } },
    })
    expect(sim.warnings).toEqual([])
    expect(
      heals.filter((h) => h.member === 'Vodyanitsa').map((h) => h.t)
    ).toEqual([120, 240, 360])
    expect(heals.filter((h) => h.member === 'Skirk').map((h) => h.t)).toEqual([
      128, 252, 372,
    ])
    expect(heals.map((h) => h.amount)).toEqual(Array(6).fill(amount))
  }
})
const members: CharacterKey[] = ['Furina', 'Bennett', 'Kaeya', 'Lisa']
const run = (text: string) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: { Bennett: 6 },
    repeats: 1,
    keep: 'all',
    calculate,
    elements: {
      Furina: 'hydro',
      Bennett: 'pyro',
      Kaeya: 'cryo',
      Lisa: 'electro',
    },
  })

it('counts real HP drains without inventing the matching heal or draining allies below the threshold', () => {
  const sim = run('Furina E Q W30')
  expect(sim.warnings).toEqual([])
  expect(sim.notes.some((n) => n.includes('being healed back'))).toBe(false)
  const fanfare = sim.buffWindows
    .filter((w) => w.path[1] === 'burstFanfare' && w.value)
    .map((w) => Number(w.value))
  expect(Math.max(...fanfare)).toBeGreaterThan(100)
  expect(Math.max(...fanfare)).toBeLessThan(220)
  const salon = sim.hits.filter(
    (h) =>
      h.characterKey === 'Furina' && h.label === 'Surintendante Chevalmarin'
  )
  expect(
    salon.some((h) =>
      h.states?.some(
        (s) => s.path[1] === 'skillHpConsumeStacks' && s.value === '4'
      )
    )
  ).toBe(true)
  expect(
    salon.some((h) =>
      h.states?.some(
        (s) => s.path[1] === 'skillHpConsumeStacks' && s.value === '0'
      )
    )
  ).toBe(true)
})

it('lets Bennett’s conditional healing restore the active character and contribute to Fanfare', () => {
  const sim = run('Furina E Q -> Bennett Q W20')
  expect(sim.warnings).toEqual([])
  expect(sim.hits.some((h) => h.label === 'Inspiration Field (Heal)')).toBe(
    true
  )
  expect(
    sim.hits.some(
      (h) => h.label === 'Tracked HP heal' && h.characterKey === 'Bennett'
    )
  ).toBe(true)
  expect(
    sim.hits.filter(
      (h) => h.label === 'Tracked HP heal' && h.characterKey !== 'Bennett'
    )
  ).toEqual([])
})

describe('tracked HP in the simulation', () => {
  const play = (kits: Partial<Record<CharacterKey, KitModel>>, startHp = {}) =>
    simulateRotation({
      rotation: parseRotation('Vodyanitsa W1', [
        { characterKey: 'Vodyanitsa', name: 'Vodyanitsa' },
        { characterKey: 'Skirk', name: 'Skirk' },
      ]),
      members: ['Vodyanitsa', 'Skirk'],
      elements: { Vodyanitsa: 'hydro', Skirk: 'cryo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      calculate,
      kits,
      startHp,
    })
  const markers = (sim: ReturnType<typeof play>, kind: string) =>
    sim.hits
      .filter((h) => h.path[0] === '_marker' && h.path[1] === kind)
      .map((h) => `${h.characterKey}:${h.path[2]}`)

  it('starts members at their starting HP, which their kits can read at the start', () => {
    const seen: (number | undefined)[] = []
    const kit: KitModel = {
      characterKey: 'Vodyanitsa',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        seen.push(c.hpRatio('Vodyanitsa'), c.hpRatio('Skirk'))
      },
      act: () => ({ frames: 1 }),
    }
    play({ Vodyanitsa: kit }, { Vodyanitsa: 0.4 })
    expect(seen).toEqual([0.4, 1])
  })

  it('lets the target’s kit block or lower a heal, which then changes no HP (Arlecchino)', () => {
    const changes: HpChange[] = []
    const healer: KitModel = {
      characterKey: 'Vodyanitsa',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        c.at(0, (at) => {
          at.drainHp('Skirk', 0.5)
          at.healAmount('Vodyanitsa', 'Skirk', 4000, 'test heal')
          at.healAmount('Vodyanitsa', 'Skirk', 4000, 'own heal')
        })
      },
      onHpChange(_c, _s, change) {
        changes.push(change)
      },
      act: () => ({ frames: 1 }),
    }
    const immune: KitModel = {
      characterKey: 'Skirk',
      element: 'cryo',
      source: 'test',
      onBeforeHeal: (_c, _s, heal) =>
        heal.label === 'own heal' ? undefined : 0,
      act: () => ({ frames: 1 }),
    }
    const sim = play({ Vodyanitsa: healer, Skirk: immune })
    const heals = changes.filter((c) => c.kind === 'heal')
    expect(heals.map((h) => h.amount)).toEqual([0, 4000])
    expect(heals.map((h) => [h.overheal, h.blocked])).toEqual([
      [0, 4000],
      [0, 0],
    ])
    expect(heals[1].after).toBeCloseTo(0.7)
    expect(markers(sim, 'hpChange')).toEqual(['Skirk:drain', 'Skirk:heal'])
    // (a blocked heal is still a heal performed: healers' gear can count it)
    expect(
      sim.hits
        .filter((h) => h.path.join('.') === '_marker.healed')
        .map((h) => [h.hpChange?.amount, h.hpChange?.blocked])
    ).toEqual([
      [0, 4000],
      [4000, 0],
    ])
    expect(
      sim.hits.filter((h) => h.path.join('.') === '_heal._amount').length
    ).toBe(2)
  })

  it('tracks Bond of Life: gains and clears are marked, and heals pay it off first', () => {
    const bonds: BondChange[] = []
    const kit: KitModel = {
      characterKey: 'Vodyanitsa',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        c.at(0, (at) => {
          at.addBond('Skirk', 0.3)
          at.healAmount('Vodyanitsa', 'Skirk', 10000)
        })
      },
      onBondChange(_c, _s, change) {
        bonds.push(change)
      },
      act: () => ({ frames: 1 }),
    }
    const sim = play({ Vodyanitsa: kit })
    expect(markers(sim, 'bondOfLife')).toEqual(['Skirk:gain', 'Skirk:clear'])
    expect(bonds.map((b) => [b.kind, b.after])).toEqual([
      ['gain', 0.3],
      ['loss', 0],
    ])
    expect(bonds[1].cleared).toBeCloseTo(6000)
  })
})

describe('Bond of Life without the team’s stats', () => {
  it('is kept in Max HP units while HP itself is untracked: kits still play by it', () => {
    const seen: [number | undefined, number, boolean][] = []
    const kit: KitModel = {
      characterKey: 'Vodyanitsa',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        c.at(0, (at) => {
          at.addBond('Vodyanitsa', 0.65)
          at.drainHp('Vodyanitsa', 0.5)
          at.healAmount('Skirk', 'Vodyanitsa', 0.2)
          at.consumeBond('Vodyanitsa', 0.15)
          seen.push([
            at.hpRatio('Vodyanitsa'),
            at.bondRatio('Vodyanitsa'),
            at.healthTracked,
          ])
        })
      },
      act: () => ({ frames: 1 }),
    }
    const sim = simulateRotation({
      rotation: parseRotation('Vodyanitsa W1', [
        { characterKey: 'Vodyanitsa', name: 'Vodyanitsa' },
        { characterKey: 'Skirk', name: 'Skirk' },
      ]),
      members: ['Vodyanitsa', 'Skirk'],
      elements: { Vodyanitsa: 'hydro', Skirk: 'cryo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Vodyanitsa: kit },
    })
    // (no HP read, drain or heal; the Bond only as kits change it)
    expect(seen).toEqual([[undefined, 0.5, false]])
    expect(
      sim.hits
        .filter((h) => h.path[0] === '_marker')
        .map((h) => h.path.slice(1).join('.'))
    ).toEqual(['bondOfLife.gain', 'bondOfLife.loss'])
  })
})

describe('HP and Bond of Life on the timeline', () => {
  const run = (kit: KitModel, tracked: boolean, startHp = {}) =>
    simulateRotation({
      rotation: parseRotation('Vodyanitsa W1', [
        { characterKey: 'Vodyanitsa', name: 'Vodyanitsa' },
        { characterKey: 'Skirk', name: 'Skirk' },
      ]),
      members: ['Vodyanitsa', 'Skirk'],
      elements: { Vodyanitsa: 'hydro', Skirk: 'cryo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      ...(tracked && { calculate }),
      kits: { Vodyanitsa: kit },
      startHp,
    })
  const rows = (sim: ReturnType<typeof run>) =>
    (sim.resources ?? []).map(
      (w) => `${w.owner} ${w.name} ${w.start}:${w.text}`
    )
  const kit: KitModel = {
    characterKey: 'Vodyanitsa',
    element: 'hydro',
    source: 'test',
    onStart(c) {
      c.at(30, (at) => {
        at.drainHp('Vodyanitsa', 0.25)
        at.addBond('Vodyanitsa', 0.4)
      })
    },
    act: () => ({ frames: 1 }),
  }

  it('shows the HP of members whose HP moves or starts below full, and Bond of Life once held', () => {
    expect(rows(run(kit, true, { Skirk: 0.6 }))).toEqual([
      'Skirk HP 0:60%',
      'Vodyanitsa HP 0:100%',
      'Vodyanitsa HP 30:75%',
      'Vodyanitsa Bond of Life 0:0%',
      'Vodyanitsa Bond of Life 30:40%',
    ])
  })

  it('without tracked HP: Bond of Life only', () => {
    expect(rows(run(kit, false, { Skirk: 0.6 }))).toEqual([
      'Vodyanitsa Bond of Life 0:0%',
      'Vodyanitsa Bond of Life 30:40%',
    ])
  })
})
