import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { amplifiedBy, hitReaction } from '@genshin-optimizer/gi/team-play'
import { describe, expect, it } from 'vitest'
import { elementApplication } from './elementApplication'
import type { TimelineTrack } from './timelineModel'
import {
  appliedElement,
  attackDamages,
  attackKey,
  coveredRotations,
  groupArrivals,
  measuredPlay,
  measuredRange,
  measuredStrip,
  rotationConditions,
  stretchDamage,
  timelineTracks,
  trackTextAt,
  trackValueAt,
  unlistedAttacks,
} from './timelineModel'

const hit = (
  t: number,
  element: SimHit['element'],
  tag: SimHit['tag'],
  cryo: boolean
) =>
  ({
    t,
    characterKey: 'Ganyu',
    path: ['skill', 'dmg'],
    tag,
    element,
    states: [
      {
        owner: 'team',
        path: ['resonance', 'ShatteringIce'],
        value: cryo ? 'on' : '',
      },
    ],
  }) as unknown as SimHit
const track = (
  path: string[],
  segments: TimelineTrack['segments']
): TimelineTrack => ({
  key: `team|${path.join('.')}`,
  owner: 'team',
  path,
  kind: 'steps',
  group: 'team',
  segments,
  max: 12,
})

describe('a rotation’s conditions, by time and by damage', () => {
  const sim = {
    start: 0,
    frames: 1000,
    // (Cryo on for 0–400, Frozen 400–500, none after)
    auras: [
      { t: 0, auras: { cryo: 1 } },
      { t: 400, auras: { frozen: 1 } },
      { t: 500, auras: {} },
    ],
    hits: [
      hit(100, 'cryo', 'skill', true),
      { ...hit(450, 'cryo', 'burst', true), characterKey: 'Shenhe' },
      hit(700, 'physical', 'normal', false),
      // (a transformative reaction can't crit: left out)
      {
        ...hit(720, 'cryo', 'other', false),
        path: ['reaction', 'superconduct'],
      },
    ],
  } as unknown as SimulationResult
  const damage = (h: SimHit) =>
    ({ 100: 300, 450: 300, 700: 400, 720: 999 })[h.t]
  it('Cryo Resonance: the enemy Cryo-affected or Frozen, and the damage that can crit then', () => {
    const c = rotationConditions(
      sim,
      [],
      ['Ganyu', 'Shenhe', 'Xiangling', 'Bennett'],
      damage
    )
    expect(c.cryo?.time).toBeCloseTo(0.5, 6)
    expect(c.cryo?.damage).toBeCloseTo(0.6, 6)
    // (per member, of their hits that can crit: Ganyu 1 of 2, Shenhe 1 of 1; of that damage,
    // Ganyu 300 of 700 and Shenhe 300 of 300)
    const [ganyu, shenhe, ...rest] = c.cryo?.members ?? []
    expect(rest).toEqual([])
    expect(ganyu.characterKey).toBe('Ganyu')
    expect(ganyu.hits).toBe(0.5)
    expect(ganyu.damage).toBeCloseTo(3 / 7, 6)
    expect(shenhe).toEqual({ characterKey: 'Shenhe', hits: 1, damage: 1 })
    // (one Cryo member: no resonance, nothing shown)
    expect(
      rotationConditions(
        sim,
        [],
        ['Ganyu', 'Xiangling', 'Bennett', 'Xingqiu'],
        damage
      ).cryo
    ).toBeUndefined()
    // (without damage figures: time only)
    const timeOnly = rotationConditions(
      sim,
      [],
      ['Ganyu', 'Shenhe', 'Xiangling', 'Bennett']
    ).cryo
    expect(timeOnly?.time).toBe(0.5)
    expect(timeOnly?.damage).toBeUndefined()
    expect(timeOnly?.members?.map((m) => Object.keys(m))).toEqual([
      ['characterKey', 'hits'],
      ['characterKey', 'hits'],
    ])
  })
  it('Polestar Field: up, its stacks while up, and the stacks its damage got', () => {
    const tracks = [
      track(
        ['reaction', 'polestarStacks'],
        [
          { start: 0, end: 200, value: '4' },
          { start: 200, end: 600, value: '12' },
        ]
      ),
      track(
        ['reaction', 'oppInsidePole'],
        [{ start: 0, end: 600, value: 'on' }]
      ),
    ]
    const c = rotationConditions(
      sim,
      tracks,
      ['Ganyu', 'Xiangling', 'Bennett', 'Xingqiu'],
      damage
    )
    expect(c.polestar?.time).toBeCloseTo(0.6, 6)
    // (4 for 200 frames, 12 for 400: 28/3)
    expect(c.polestar?.stacks).toBeCloseTo(28 / 3, 6)
    // (the Cryo hits: 300 at 4 stacks, 300 at 12; the Physical one gets none, the reaction is out)
    expect(c.polestar?.damageStacks).toBeCloseTo(8, 6)
    expect(c.polestar?.bonus).toEqual([])
    // (per member, on the hits it boosts: Ganyu's Cryo hit up at 4 stacks, Shenhe's at 12)
    expect(
      rotationConditions(
        sim,
        tracks,
        ['Ganyu', 'Shenhe', 'Bennett', 'Xingqiu'],
        damage
      ).polestar?.members
    ).toEqual([
      { characterKey: 'Ganyu', hits: 1, stacks: 4, damageStacks: 4 },
      { characterKey: 'Shenhe', hits: 1, stacks: 12, damageStacks: 12 },
    ])
    expect(
      rotationConditions(sim, tracks, ['Anastasya', 'Ganyu', 'Bennett'])
        .polestar?.bonus
    ).toEqual([{ characterKey: 'Anastasya', stacks: 1 }])
    expect(rotationConditions(sim, [], ['Ganyu']).polestar).toBeUndefined()
  })
})

describe('a kit’s resource as a track', () => {
  const window = (
    start: number,
    end: number,
    value: number,
    text?: string
  ) => ({
    owner: 'Vesna' as const,
    name: 'Sword Essence',
    max: 3,
    about: 'what fills it',
    value,
    ...(text && { text }),
    start,
    end,
  })
  const sim = {
    start: 100,
    frames: 400,
    buffWindows: [],
    resources: [
      window(0, 120, 0),
      window(120, 200, 2),
      window(200, 260, 2 + 1 / 6, '2 +1/6'),
      window(260, 300, 2 + 1 / 6, '2 +1/6'),
      window(300, 900, 0),
    ],
  } as unknown as SimulationResult

  it('a steps track over the kept rotation, named by its kit, its value as its text reads', () => {
    const [essence] = timelineTracks(sim)
    expect(essence).toMatchObject({
      owner: 'Vesna',
      path: ['Vesna', 'Sword Essence'],
      kind: 'steps',
      group: 'kit',
      max: 3,
      resource: { name: 'Sword Essence', about: 'what fills it' },
    })
    expect(essence.segments).toEqual([
      { start: 100, end: 120, value: '0' },
      { start: 120, end: 200, value: '2' },
      { start: 200, end: 300, value: '2.17', text: '2 +1/6' },
      { start: 300, end: 500, value: '0' },
    ])
    expect(trackValueAt(essence, 250)).toBe('2.17')
    expect(trackTextAt(essence, 250)).toBe('2 +1/6')
    expect(trackTextAt(essence, 150)).toBe('2')
  })

  it('left out when it stays empty all rotation', () => {
    expect(
      timelineTracks({
        ...sim,
        resources: [window(0, 900, 0)],
      } as unknown as SimulationResult)
    ).toEqual([])
  })
})

describe('a member’s Energy gains as marks', () => {
  it('joins gains landing on the same moment, which would hide each other', () => {
    // (a player report: Alyosha's Favonius particles, landing with his own E's, showed +0.4)
    const gain = (frame: number, energy: number, before: number) => ({
      frame,
      energy,
      before,
      after: Math.min(70, before + energy),
      caught: true,
    })
    const groups = groupArrivals([
      gain(100, 41, 28.6),
      gain(101, 9.8, 69.6),
      gain(160, 5, 0),
      gain(400, 5, 5),
    ])
    expect(groups.map((g) => g.map((a) => a.frame))).toEqual([
      [100, 101],
      [160],
      [400],
    ])
  })
})

describe('a hit’s marks on the timeline', () => {
  it('names the element a hit applied, matched by when, whose and which', () => {
    const sim = {
      applications: [
        {
          t: 12,
          characterKey: 'Ganyu',
          label: 'Frostflake',
          element: 'cryo',
          durability: 25,
        },
      ],
    } as unknown as SimulationResult
    expect(
      appliedElement(sim, { t: 12, characterKey: 'Ganyu', label: 'Frostflake' })
    ).toBe('cryo')
    expect(
      appliedElement(sim, { t: 12, characterKey: 'Ganyu', label: 'Bloom' })
    ).toBeUndefined()
  })
})

describe('stretchDamage', () => {
  const at = (t: number, characterKey: string, d: number) =>
    ({ t, characterKey, path: ['skill', 'dmg'], d }) as unknown as SimHit
  const hits = [
    at(0, 'Ganyu', 100),
    at(60, 'Ganyu', 200),
    at(90, 'Bennett', 50),
    at(120, 'Ganyu', 400),
    at(200, 'Bennett', 1000),
  ]
  const damage = (h: SimHit) => (h as unknown as { d: number }).d

  it('adds the hits from its start to its end, both included, per second of it', () => {
    const s = stretchDamage(hits, damage, 60, 120)
    expect(s.total).toBe(650)
    expect(s.seconds).toBe(1)
    expect(s.dps).toBe(650)
    expect(s.members.get('Ganyu')).toBe(600)
    expect(s.members.get('Bennett')).toBe(50)
  })

  it('leaves out the hits outside it', () => {
    const s = stretchDamage(hits, damage, 61, 119)
    expect(s.total).toBe(50)
    expect(s.members.has('Ganyu')).toBe(false)
  })

  it('counts a hit with no damage as none', () => {
    const s = stretchDamage(hits, () => undefined, 0, 200)
    expect(s.total).toBe(0)
    expect(s.dps).toBe(0)
  })
})

describe('coveredRotations', () => {
  const marks = [
    { t: 0, label: 'opener' as const },
    { t: 100, label: 1 },
    { t: 220, label: 2 },
    { t: 340, label: 3 },
  ]
  it('names the rotations from one line to another, or to the end', () => {
    expect(coveredRotations(marks, 100, 220, 460)).toEqual({
      first: 1,
      last: 1,
    })
    expect(coveredRotations(marks, 100, 460, 460)).toEqual({
      first: 1,
      last: 3,
    })
    expect(coveredRotations(marks, 0, 220, 460)).toEqual({
      first: 'opener',
      last: 1,
    })
  })
  it('names none off the lines', () => {
    expect(coveredRotations(marks, 101, 220, 460)).toBeUndefined()
    expect(coveredRotations(marks, 100, 300, 460)).toBeUndefined()
    expect(coveredRotations(marks, 220, 220, 460)).toBeUndefined()
  })
})

describe('measuredPlay and measuredRange', () => {
  const at = (t: number, characterKey: string, d: number) =>
    ({ t, characterKey, path: ['skill', 'dmg'], d }) as unknown as SimHit
  const damage = (h: SimHit) => (h as unknown as { d: number }).d
  // two rotations of 120 frames; a second sample whose rotations are 180 frames and deal more
  const fast = {
    start: 0,
    frames: 240,
    rotationStarts: [0, 120],
    hits: [at(10, 'Ganyu', 100), at(130, 'Ganyu', 300), at(200, 'Bennett', 50)],
  } as unknown as SimulationResult
  const slow = {
    start: 0,
    frames: 360,
    rotationStarts: [0, 180],
    hits: [at(10, 'Ganyu', 200), at(300, 'Ganyu', 600)],
  } as unknown as SimulationResult
  const sim = {
    ...fast,
    frames: 300,
    samples: [
      { probability: 0.5, result: fast },
      { probability: 0.5, result: slow },
    ],
  } as unknown as SimulationResult
  const play = measuredPlay(sim, damage)

  it('measures the whole play as the samples average it', () => {
    expect(play.rotations).toBe(2)
    const m = measuredRange(
      play,
      { rotation: 0, through: 0 },
      { rotation: 1, through: 1 }
    )
    // (0.5 × 450 + 0.5 × 800) over (0.5 × 240 + 0.5 × 360) frames
    expect(m.total).toBeCloseTo(625)
    expect(m.frames).toBeCloseTo(300)
    expect(m.share).toBeCloseTo(1)
    expect(m.members.get('Bennett')).toBeCloseTo(25)
  })

  it('folds every rotation onto one: the average rotation', () => {
    const m = measuredRange(
      play,
      { rotation: 0, through: 0 },
      { rotation: 0, through: 1 },
      true
    )
    // per rotation: half of the whole play's damage and time
    expect(m.total).toBeCloseTo(312.5)
    expect(m.frames).toBeCloseTo(150)
    const half = measuredRange(
      play,
      { rotation: 0, through: 0 },
      { rotation: 0, through: 0.5 },
      true
    )
    // the first half of each rotation: the hits at 10 (both samples) and 130 (fast's 2nd)
    expect(half.total).toBeCloseTo((0.5 * (100 + 300) + 0.5 * 200) / 2)
    expect(half.frames).toBeCloseTo(75)
  })

  it('measures from a rotation to a point in a later one', () => {
    const m = measuredRange(
      play,
      { rotation: 1, through: 0 },
      { rotation: 1, through: 0.5 }
    )
    // fast: 120 to 180 (the hit at 130); slow: 180 to 270 (nothing)
    expect(m.total).toBeCloseTo(150)
    expect(m.frames).toBeCloseTo(0.5 * 60 + 0.5 * 90)
    expect(m.share).toBeCloseTo(150 / 625)
  })
})

describe('measuredStrip: the DPS figures of the play shown', () => {
  const at = (t: number, characterKey: string, d: number) =>
    ({ t, characterKey, path: ['skill', 'dmg'], d }) as unknown as SimHit
  const damage = (h: SimHit) => (h as unknown as { d: number }).d
  // two counted rotations of 120 frames, a hit every 20 frames
  const everyTwenty = (from: number, to: number) =>
    Array.from({ length: (to - from) / 20 }, (_, i) =>
      at(from + i * 20, 'Ganyu', 10)
    )
  const counted = {
    sim: {
      start: 0,
      frames: 240,
      rotationStarts: [0, 120],
      hits: everyTwenty(0, 240),
    } as unknown as SimulationResult,
    damage,
  }
  // the same with Energy: a warm-up before them, and 600 frames' wait in the second one, in which
  // only a teammate's hit lands
  const WAIT = 600
  const shownSim = (
    wait: Partial<NonNullable<SimulationResult['stallSpans']>[number]>
  ) =>
    ({
      start: 0,
      frames: 360 + WAIT,
      rotationStarts: [0, 120, 240],
      stallSpans: [{ label: 'Ganyu Q', t: 300, frames: WAIT, ...wait }],
      actions: [],
      hits: [
        ...everyTwenty(0, 300),
        at(400, 'Bennett', 5),
        ...everyTwenty(900, 960),
      ],
    }) as unknown as SimulationResult
  const range = (sim: SimulationResult, from: number, to: number) => {
    const strip = measuredStrip(
      counted,
      { sim, damage },
      { start: sim.start, length: sim.frames }
    )!
    const a = strip.pointAt(from)
    const b = strip.pointAt(to)
    return a && b && measuredRange(strip.play, a, b, strip.fold)
  }

  it('deals in a wait for Energy only what lands in it (player report)', () => {
    const sim = shownSim({ energy: true })
    const wait = range(sim, 301, 899)!
    expect(wait.total).toBeCloseTo(5)
    expect(wait.members.get('Ganyu')).toBeUndefined()
    expect(wait.frames).toBeCloseTo(598)
    // (its share of what the counted rotations shown deal: 12 hits and the teammate's)
    expect(wait.share).toBeCloseTo(5 / 125)
  })

  it('lowers the DPS so far while the wait lasts', () => {
    const sim = shownSim({ energy: true })
    const soFar = (to: number) => {
      const m = range(sim, 120, to)!
      return m.total / m.frames
    }
    expect(soFar(600)).toBeLessThan(soFar(299) * 0.5)
    expect(soFar(890)).toBeLessThan(soFar(600))
  })

  it('leaves out the rotations before the counted ones, as without the wait', () => {
    expect(range(shownSim({ energy: true }), 60, 300)).toBeUndefined()
  })

  it('measures the counted play, every sample of it, while no counted rotation waits', () => {
    const plain = {
      ...counted.sim,
      stallSpans: [{ label: 'Ganyu Q', t: 60, frames: 20 }],
      actions: [],
      hits: [],
    } as unknown as SimulationResult
    expect(range(plain, 0, 240)!.total).toBeCloseTo(120)
    // (a warm-up's wait leaves the counted rotations as they are)
    const warmUp = {
      ...plain,
      start: 0,
      frames: 960,
      rotationStarts: [0, 720, 840],
      stallSpans: [{ label: 'Ganyu Q', t: 60, frames: WAIT, energy: true }],
    } as unknown as SimulationResult
    expect(range(warmUp, 720, 960)!.total).toBeCloseTo(120)
  })
})

describe('attackKey', () => {
  const held = {
    Flins: { weapon: 'CalamityQueller', sets: { NightOfTheSkysUnveiling: 4 } },
    Ineffa: {
      weapon: 'FracturedHalo',
      sets: { AubadeOfMorningstarAndMoon: 4 },
    },
    Sucrose: { weapon: 'WanderingEvenstar', sets: { ViridescentVenerer: 4 } },
  }
  const sucroseA4 = {
    characterKey: 'Sucrose',
    recipient: 'Ineffa',
    level: 'total',
    buff: { owner: 'Sucrose', path: ['Sucrose', 'skillHit'] },
    stat: 'eleMas',
    path: ['display', 'passive2', 'asc4OptNode'],
    onField: 'Sucrose',
  } as const
  const played = (
    states: TeamOptAttack['states'],
    snapshots: NonNullable<TeamOptAttack['statSnapshots']>,
    contributor: TeamOptAttack['states'] = []
  ): TeamOptAttack => ({
    path: ['reaction', 'lunarcharged'],
    hits: 1,
    hitMode: 'avgHit',
    onField: 'Flins',
    states,
    statSnapshots: snapshots,
    reactionContributorStates: { Ineffa: contributor },
  })
  const kit = {
    owner: 'Sucrose',
    path: ['Sucrose', 'skillHit'],
    value: '',
  } as const
  const moon = (value: string) =>
    ({
      owner: 'Flins',
      path: ['NightOfTheSkysUnveiling', '4GleamingMoon'],
      value,
    }) as const
  const candidate = {
    owner: 'Flins',
    path: ['Instructor', 'set4'],
    value: 'on',
  } as const

  // (a run's replay plays every allowed set and weapon as a candidate: its attacks name them, the
  // timeline's play of the shown builds does not)
  it('leaves out gear the builds do not hold, in stat snapshots and reaction contributors too', () => {
    const run = played(
      [kit, candidate],
      [
        { ...sucroseA4, states: [kit, moon('on'), candidate] },
        {
          ...sucroseA4,
          buff: { owner: 'Flins', path: ['PaleFlame', 'stacks'] },
          states: [kit],
        },
      ],
      [{ owner: 'Ineffa', path: ['PaleFlame', 'stacks'], value: '1' }]
    )
    const timeline = played(
      [kit],
      [{ ...sucroseA4, states: [kit, moon('on')] }]
    )
    expect(attackKey(run, held)).toBe(attackKey(timeline, held))
    expect(attackKey(run, held, true)).toBe(attackKey(timeline, held, true))
  })
  it('tells apart a held set’s state in a stat snapshot', () => {
    const on = played([kit], [{ ...sucroseA4, states: [kit, moon('on')] }])
    const off = played([kit], [{ ...sucroseA4, states: [kit, moon('')] }])
    expect(attackKey(on, held)).not.toBe(attackKey(off, held))
    expect(attackKey(on, held, true)).toBe(attackKey(off, held, true))
  })
})

describe('attackDamages', () => {
  const held = { HuTao: { weapon: 'StaffOfHoma' } }
  const charged = (
    umbra: string,
    { homa = 'on', hits = 1 }: { homa?: string; hits?: number } = {}
  ): TeamOptAttack => ({
    path: ['charged', 'dmg'],
    hits,
    hitMode: 'avgHit',
    states: [
      { owner: 'HuTao', path: ['HuTao', 'c1Umbra'], value: umbra },
      {
        owner: 'HuTao',
        path: ['StaffOfHoma', 'RecklessCinnabar'],
        value: homa,
      },
      { owner: 'HuTao', path: ['HuTao', 'a4Below75'], value: homa },
    ],
  })
  const normal: TeamOptAttack = { ...charged(''), path: ['normal', '0'] }
  // (counted: 3 Charged Attacks with 4 stacks, 4 with none, over two rotations)
  const listed = [charged('4', { hits: 1.5 }), charged('', { hits: 4 })]
  const run = { listed, damage: [1.5 * 800, 4 * 300], held }

  it('gives a counted hit what the run’s same attack deals, per hit', () => {
    expect(attackDamages([charged('4'), charged('')], run)).toEqual([800, 300])
    expect(unlistedAttacks([charged('4'), charged('')], run)).toEqual(new Map())
  })

  // (a player report: the first rotations' Charged Attacks, above half HP, all read the same)
  it('tells the hits of a rotation before the counted ones apart, by their own damage', () => {
    const early = [charged('4', { homa: '' }), charged('', { homa: '' })]
    const own = unlistedAttacks(early, run)
    expect([...own.values()]).toEqual(early)
    const worked = new Map(
      [...own.keys()].map((key, i) => [key, [700, 250][i]])
    )
    expect(attackDamages(early, { ...run, worked })).toEqual([700, 250])
    // (the counted ones keep the run's)
    expect(attackDamages([listed[0], early[1]], { ...run, worked })).toEqual([
      800, 250,
    ])
  })

  it('works out an attack once, however often it lands', () => {
    const early = charged('4', { homa: '' })
    const again = charged('4', { homa: '', hits: 2 })
    expect(unlistedAttacks([early, again, listed[0]], run).size).toBe(1)
  })

  it('works out a hit under another state of the held gear, whose other buffs the run has', () => {
    const lowHp = charged('4')
    lowHp.states = lowHp.states!.map((s) =>
      s.path[0] === 'StaffOfHoma' ? { ...s, value: '' } : s
    )
    const own = unlistedAttacks([lowHp], run)
    expect(own.size).toBe(1)
    // (until it is known: the run's attack under the same buffs but gear's)
    expect(attackDamages([lowHp], run)).toEqual([800])
    const worked = new Map([[[...own.keys()][0], 740]])
    expect(attackDamages([lowHp], { ...run, worked })).toEqual([740])
  })

  it('reads the run’s average hit of that name until its own is worked out', () => {
    const early = [charged('4', { homa: '' }), charged('', { homa: '' })]
    const average = (1.5 * 800 + 4 * 300) / 5.5
    expect(attackDamages(early, run)).toEqual([average, average])
  })

  it('knows nothing of an attack the run never had, until it is worked out', () => {
    expect(attackDamages([normal], run)).toEqual([undefined])
    const own = unlistedAttacks([normal], run)
    const worked = new Map([[[...own.keys()][0], 90]])
    expect(attackDamages([normal], { ...run, worked })).toEqual([90])
  })

  it('has no figure for a run’s attack without its damage', () => {
    expect(attackDamages([charged('')], { ...run, damage: [1200] })).toEqual([
      undefined,
    ])
    expect(attackDamages([charged('')], { listed: [], held })).toEqual([
      undefined,
    ])
  })
})

describe('the reactions on the timeline', () => {
  const at = (
    path: string[],
    more: Partial<SimHit> = {}
  ): Pick<SimHit, 'path' | 'reaction' | 'tag' | 'element'> &
    Partial<SimHit> => ({
    path,
    tag: 'other',
    element: 'physical',
    ...more,
  })

  it('names a hit it amplified, a reaction’s own damage, and a Swirl by what it swirled', () => {
    expect(
      hitReaction(
        at(['burst', 'dmg'], {
          reaction: 'vaporize',
          element: 'pyro',
          tag: 'burst',
        })
      )
    ).toEqual({
      key: 'vaporize',
      palette: 'vaporize',
      elements: ['pyro', 'hydro'],
      own: false,
    })
    expect(hitReaction(at(['reaction', 'electrocharged']))).toEqual({
      key: 'electrocharged',
      palette: 'electrocharged',
      elements: ['electro', 'hydro'],
      own: true,
    })
    expect(hitReaction(at(['reaction', 'hydroSwirl']))).toEqual({
      key: 'hydroSwirl',
      palette: 'swirl',
      elements: ['anemo', 'hydro'],
      own: true,
    })
  })

  it('leaves Lunar and Stellar damage alone: in their teams nearly every hit is one (player report)', () => {
    for (const tag of [
      'directStellarConduct',
      'directStellarSwirl',
      'directLunarCrystallize',
      'reactionLunarCrystallize',
    ] as const)
      expect(hitReaction(at(['skill', 'dmg'], { tag }))).toBeUndefined()
    for (const node of [
      'stellarswirl',
      'stellarswirl_vortex2',
      'stellarconduct',
      'lunarcharged',
      'lunarbloom',
      'lunarcrystallize',
    ])
      expect(hitReaction(at(['reaction', node]))).toBeUndefined()
  })

  it('none for a plain hit, or a reaction it has no name for', () => {
    expect(hitReaction(at(['normal', '0'], { tag: 'normal' }))).toBeUndefined()
    expect(hitReaction(at(['reaction', 'polestarStacks']))).toBeUndefined()
  })

  it('an amplifying reaction’s multiplier by its trigger, none for an additive one', () => {
    expect(amplifiedBy({ reaction: 'vaporize', element: 'pyro' })).toBe(1.5)
    expect(amplifiedBy({ reaction: 'vaporize', element: 'hydro' })).toBe(2)
    expect(amplifiedBy({ reaction: 'melt', element: 'pyro' })).toBe(2)
    expect(amplifiedBy({ reaction: 'melt', element: 'cryo' })).toBe(1.5)
    expect(
      amplifiedBy({ reaction: 'spread', element: 'dendro' })
    ).toBeUndefined()
  })
})

describe('the elements a rotation applies to the enemy', () => {
  const applied = (
    t: number,
    characterKey: string,
    element: SimHit['element'],
    durability = 25
  ) => ({ t, characterKey, label: 'hit', element, durability })
  // (two 10 s rotations: Hydro 4 times a rotation from Xingqiu, 1 from Furina; Electro 2U once)
  const sim = {
    start: 0,
    frames: 1200,
    rotationStarts: [0, 600],
    applications: [
      ...[0, 600].flatMap((r) => [
        applied(r + 10, 'Xingqiu', 'hydro'),
        applied(r + 100, 'Xingqiu', 'hydro'),
        applied(r + 200, 'Xingqiu', 'hydro'),
        applied(r + 300, 'Furina', 'hydro'),
        applied(r + 400, 'Xingqiu', 'hydro'),
        applied(r + 500, 'Raiden', 'electro', 50),
      ]),
      // (after the rotations shown: left out)
      applied(1300, 'Xingqiu', 'hydro'),
    ],
    // (Hydro on 0–900; Electro alongside it 900–1200)
    auras: [
      { t: 0, auras: { hydro: 20 } },
      { t: 900, auras: { electro: 20 } },
    ],
    hits: [],
  } as unknown as SimulationResult

  it('per second, per rotation, in gauge units, and how long its aura stays on', () => {
    const { elements } = elementApplication(sim)!
    expect(elements.map((e) => e.element)).toEqual(['hydro', 'electro'])
    const [hydro, electro] = elements
    expect(hydro.perRotation).toBe(5)
    expect(hydro.perSecond).toBeCloseTo(0.5, 9)
    expect(hydro.unitsPerSecond).toBeCloseTo(0.5, 9)
    expect(hydro.aura).toBeCloseTo(0.75, 9)
    expect(electro.perRotation).toBe(1)
    expect(electro.unitsPerSecond).toBeCloseTo(0.2, 9)
    expect(electro.aura).toBeCloseTo(0.25, 9)
  })

  it("each member's own, without the enemy's aura", () => {
    const { members } = elementApplication(sim)!
    const xingqiu = members.find((m) => m.characterKey === 'Xingqiu')!
    expect(xingqiu.elements).toEqual([
      expect.objectContaining({ element: 'hydro', perRotation: 4 }),
    ])
    expect(xingqiu.elements[0].aura).toBeUndefined()
  })

  it("a play with random effects: every sample's own, by its chance", () => {
    const play = (frames: number, hydro: number) =>
      ({
        start: 0,
        frames,
        rotationStarts: [0],
        applications: Array.from({ length: hydro }, (_, i) =>
          applied(i * 10, 'Xingqiu', 'hydro')
        ),
        auras: [{ t: 0, auras: { hydro: 20 } }],
        hits: [],
      }) as unknown as SimulationResult
    const short = play(600, 3)
    const long = play(900, 6)
    // (as the samples are summed up: the first's play, the samples' average length)
    const sampled = {
      ...short,
      frames: 750,
      samples: [
        { probability: 0.5, result: short },
        { probability: 0.5, result: long },
      ],
    } as unknown as SimulationResult
    const [hydro] = elementApplication(sampled)!.elements
    expect(hydro.perSecond).toBeCloseTo(0.5 * (3 / 10) + 0.5 * (6 / 15), 9)
    expect(hydro.perRotation).toBeCloseTo(4.5, 9)
    expect(hydro.aura).toBeCloseTo(1, 9)
    const [xingqiu] = elementApplication(sampled)!.members
    expect(xingqiu.elements[0].perRotation).toBeCloseTo(4.5, 9)
  })

  it('nothing when the play did not record its applications', () => {
    expect(elementApplication({ ...sim, applications: undefined })).toBe(
      undefined
    )
  })
})
