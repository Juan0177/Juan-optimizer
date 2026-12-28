import {
  parseRotation,
  type SimHit,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { cycleOf, partyShield } from '../../fightApplications'

const play = (members: CharacterKey[], text: string) => {
  const sim = simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: {},
  })
  return {
    seconds: sim.frames / 60,
    looped: cycleOf(sim.hits, sim.frames, sim.start, sim)!,
    once: cycleOf(sim.hits, sim.frames, sim.start, sim, true)!,
  }
}

const shield = (
  t: number,
  characterKey: CharacterKey,
  seconds: number,
  ...rest: string[]
) =>
  ({
    t: t * 60,
    characterKey,
    path: ['_marker', 'shield', String(seconds * 60), ...rest],
    element: 'physical',
  }) as unknown as SimHit
const shields = (
  hits: SimHit[],
  seconds: number,
  actions: { characterKey: CharacterKey; start: number }[] = []
) =>
  cycleOf(
    hits,
    seconds * 60,
    0,
    {
      buffWindows: [],
      nightsoulSpans: [],
      actions: actions.map((a) => ({ ...a, start: a.start * 60 })),
    } as unknown as Parameters<typeof cycleOf>[3],
    true
  )!.shields!

describe('when the team is behind a shield', () => {
  it("reads Zhongli's own as a Geo one and a Hydro shard as another", () => {
    const { once, looped, seconds } = play(
      ['Zhongli', 'HuTao', 'Yelan', 'Xingqiu'],
      'Zhongli hE > Yelan EQ > Xingqiu EQ > Hu Tao E 7N2CD'
    )
    expect(once.shields!.geoElectro).toHaveLength(1)
    const [from, to] = once.shields!.geoElectro[0]
    expect(from).toBeGreaterThan(0.5)
    expect(from).toBeLessThan(1.5)
    expect(to - from).toBeCloseTo(20)
    expect(once.shields!.any).toEqual([[from, expect.closeTo(seconds)]])
    expect(looped.shields!.any).toEqual([[0, expect.closeTo(seconds)]])
  })

  it("takes the element Lan Yan's shield absorbed", () => {
    const { once, looped } = play(
      ['LanYan', 'Fischl', 'Bennett', 'Xiangling'],
      'Fischl E > Lan Yan E > Bennett EQ > Xiangling EQ N3'
    )
    expect(once.shields!.any).toHaveLength(1)
    expect(once.shields!.geoElectro).toEqual([])
    expect(looped.shields!.any).toHaveLength(2)
    expect(looped.shields!.any[0][0]).toBe(0)
  })

  it('ends a shield with the next one from the same kit', () => {
    expect(
      shields([shield(0, 'Zhongli', 20), shield(5, 'Zhongli', 10)], 30)
        .geoElectro
    ).toEqual([[0, 15]])
    expect(
      shields([shield(0, 'Zhongli', 20), shield(5, 'Citlali', 20)], 30)
    ).toEqual({ any: [[0, 25]], geoElectro: [[0, 20]] })
  })

  it('counts a shield of one member only while they are on the field', () => {
    expect(
      shields([shield(2, 'Beidou', 10, 'Beidou')], 20, [
        { characterKey: 'Beidou', start: 0 },
        { characterKey: 'Fischl', start: 5 },
        { characterKey: 'Beidou', start: 8 },
        { characterKey: 'Fischl', start: 10 },
      ])
    ).toEqual({
      any: [
        [2, 5],
        [8, 10],
      ],
      geoElectro: [
        [2, 5],
        [8, 10],
      ],
    })
  })

  it('knows the shields a team can bring, Geo and Electro first', () => {
    expect(partyShield(['Bennett', 'Xiangling'])).toBeUndefined()
    expect(partyShield(['Layla', 'Bennett'])).toBe('other')
    expect(partyShield(['Layla', 'Zhongli'])).toBe('geoElectro')
    expect(partyShield(['Beidou', 'Fischl'])).toBeUndefined()
  })
})

describe('Grand Accord hits', () => {
  it('are the Enlightened members’ own, and only with Grand Accord up', () => {
    const { once } = play(
      ['Citlali', 'Keqing', 'Yelan', 'Bennett'],
      'Citlali E > Yelan EQ > Bennett EQ > Keqing E E Q N3'
    )
    const hits = once.accordHits!
    expect(hits.length).toBeGreaterThan(5)
    expect(hits).toEqual([...hits].sort((a, b) => a - b))
    expect(
      play(
        ['Citlali', 'Keqing', 'Fischl', 'Bennett'],
        'Citlali E > Fischl E > Bennett EQ > Keqing E E Q N3'
      ).once.accordHits
    ).toEqual([])
  })
})
