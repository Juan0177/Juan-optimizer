import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { lastRotation } from '../../lastRotation'
import type { PlayerSkill } from '../../playerSkill'
import type { SimulationResult } from '../../simulationTypes'
import { rotationTemplates } from '../../templates'
import type { PlayOptions } from '../kit'
import { play } from '../kit'

const texts = (actions: { text: string }[]) =>
  actions.map((a) => a.text).join(' ')
const leftOut = (sim: SimulationResult) =>
  (sim.leftOut ?? []).map((o) => `${o.stance}: ${texts(o.actions)}`)
/** The actions from the `i`th written one on */
const from = (sim: SimulationResult, i: number) =>
  texts(sim.actions.filter((a) => (a.index ?? 0) >= i))

describe('what comes too late', () => {
  const huTao = (text: string, playerSkill: PlayerSkill, more?: PlayOptions) =>
    play(`HuTao ${text}`, ['HuTao'], { playerSkill, cons: 1, ...more })

  it('is played as written at Pro', () => {
    const sim = huTao('E 12[N2 CA D] Q', 'pro')
    expect(sim.leftOut).toBeUndefined()
    expect(sim.actions).toHaveLength(38)
  })

  it('attacks written for a stance that is over, with the dash that leads to them', () => {
    const sim = huTao('E 9[N2 CA D] N2 CA', 'casual')
    expect(sim.leftOut).toEqual([
      {
        characterKey: 'HuTao',
        stance: 'Paramita Papilio',
        actions: [
          { text: 'D', index: 27 },
          { text: 'N2', index: 28 },
          { text: 'CA', index: 29 },
        ],
        t: 677,
        rotation: 0,
      },
    ])
    expect(sim.actions).toHaveLength(27)
  })

  it('not a Burst, nor a jump pressed while the stance is still on', () => {
    const sim = huTao('E 7[N2 CA J] N2 CA Q', 'casual')
    expect(leftOut(sim)).toEqual(['Paramita Papilio: N2 CA'])
    expect(from(sim, 21)).toBe('J Q')
  })

  it('not a Charged Attack whose button went down in time', () => {
    const last = huTao('E 9[N2 CA D] N2 CA', 'casual').actions.slice(-2)
    expect(last.map((a) => [a.text, a.variant?.mode])).toEqual([
      ['N2', 'Paramita Papilio'],
      ['CA', undefined],
    ])
  })

  it('not what is written past the stance even frame by frame', () => {
    const text = 'Wanderer E N1 CA 4[N2 D N2 CA]'
    const at = (playerSkill: PlayerSkill) =>
      play(text, ['Wanderer'], { playerSkill })
    expect(at('pro').actions.at(-1)?.variant).toBeUndefined()
    expect(at('normal').leftOut).toBeUndefined()
    expect(texts(at('normal').actions)).toBe(texts(at('pro').actions))
    // (he falls during the N2 before it)
    expect(leftOut(at('casual'))).toEqual(['Windfavored: N2→N1 D'])
    expect(from(at('casual'), 15)).toBe('N1 N2 CA')
  })

  describe('the last hits of a string', () => {
    const raiden = (playerSkill: PlayerSkill, more?: PlayOptions) =>
      play('RaidenShogun Q 4[N4 D] N3', ['RaidenShogun'], {
        playerSkill,
        ...more,
      })

    it('once people see that the stance is over, with what goes on from them', () => {
      expect(raiden('normal').leftOut).toBeUndefined()
      const sim = raiden('casual')
      expect(sim.leftOut?.map((o) => [o.stance, o.actions])).toEqual([
        [
          'Musou Isshin',
          [
            { text: 'N4→N3', index: 7, hits: 3 },
            { text: 'D', index: 8 },
          ],
        ],
      ])
      // (the N3 is written past the Burst)
      expect(from(sim, 6)).toBe('D N3 N3')
      const [cut, after] = sim.actions.slice(-2)
      expect(cut).toMatchObject({ index: 7, variant: { mode: 'Musou Isshin' } })
      expect(sim.leftOut?.[0].t).toBeGreaterThan(cut.start)
      expect(after.variant).toBeUndefined()
    })

    it('not where the frames are the player’s own', () => {
      const sim = raiden('casual', { frameOverrides: { 7: 99 } })
      expect(sim.leftOut).toBeUndefined()
      expect(from(sim, 7)).toBe('N4 D N3')
    })
  })

  it('a Skill of the stance that is on cooldown by then, not waited for', () => {
    const sim = play('Clorinde E E 5[N3 E] N3 E? Q N1', ['Clorinde'], {
      playerSkill: 'casual',
    })
    expect(leftOut(sim)).toEqual(['Night Vigil: E N3'])
    expect(from(sim, 10)).toBe('N3 Q N1')
  })

  it.each<[string, CharacterKey[], PlayOptions?]>([
    ['Dehya E -> Xilonen N3 W9.5 -> Dehya E N1', ['Dehya', 'Xilonen']],
    ['Fischl E Q W13.4 E N1', ['Fischl'], { cons: 6 }],
  ])('a Skill used again on what it left on the field, once that is gone: %s', (text, members, more) => {
    const at = (playerSkill: PlayerSkill) =>
      play(text, members, { playerSkill, ...more })
    const pro = at('pro')
    expect(pro.stallSpans ?? []).toEqual([])
    for (const playerSkill of ['normal', 'casual'] as const) {
      const sim = at(playerSkill)
      expect(leftOut(sim)).toEqual(['undefined: E'])
      expect(texts(sim.actions)).toBe(texts(pro.actions).replace(/E N1$/, 'N1'))
      expect(sim.stallSpans ?? []).toEqual([])
    }
  })

  it('a Skill of a stance that has just ended, after an attack still in time', () => {
    const dehya = (playerSkill: PlayerSkill) =>
      play('Dehya Q 5[N1 E]', ['Dehya'], { playerSkill })
    expect(dehya('normal').leftOut).toBeUndefined()
    expect(leftOut(dehya('casual'))).toEqual(['Blazing Lioness: E N1 E'])
  })

  it('not a Skill that is waited for frame by frame too', () => {
    const text = 'Cyno Q 4[E N3] E'
    const waits = (playerSkill?: PlayerSkill) =>
      play(text, ['Cyno'], { playerSkill }).stallSpans?.length
    expect(waits()).toBe(4)
    expect(waits('casual')).toBe(4)
    expect(play(text, ['Cyno'], { playerSkill: 'casual' }).leftOut).toBe(
      undefined
    )
  })

  it('not one cast anew, however long its cooldown', () => {
    // (the attacks left out make the rotation shorter, so the next one's Skill has longer to go)
    const casts = (playerSkill: PlayerSkill) => {
      const sim = huTao('E 9[N2 CA J]', playerSkill, {
        cons: 0,
        repeats: 4,
      })
      const wait = sim.stallSpans?.findLast((s) => s.label === 'HuTao E')
      return [sim.actions.filter((a) => a.text === 'E').length, wait?.frames]
    }
    expect(casts('pro')).toEqual([4, 39])
    expect(casts('casual')).toEqual([4, 96])
  })

  it('not the next cast, once the stance’s attacks are left out', () => {
    const sim = play('Mavuika Q 6[C2 D] E N1', ['Mavuika'], {
      playerSkill: 'casual',
    })
    expect(leftOut(sim)).toEqual(['Flamestrider: D C2 D'])
    expect(from(sim, 9)).toBe('C2 E N1')
  })

  it.each([
    ['HuTao-Yelan-Columbina-Ineffa', 'pro', []],
    [
      'HuTao-Yelan-Columbina-Ineffa',
      'normal',
      ['Paramita Papilio: J N1', 'Paramita Papilio: J N2 CA J'],
    ],
    [
      'HuTao-Yelan-Columbina-Ineffa',
      'casual',
      ['Paramita Papilio: N2 CA J N1', 'Paramita Papilio: N2 CA J N2 CA J'],
    ],
    // (E? would end it)
    ['Wanderer-Furina-Faruzan-Bennett', 'normal', ['Windfavored: D N2 CA E?']],
    [
      'Xiao-Faruzan-Durin-Nicole',
      'casual',
      ['Bane of All Evil: J HP[collision]'],
    ],
    // (her bike's dash too: it would only take time on foot)
    ['Mavuika-Bennett-Citlali-Rosaria', 'normal', ['Flamestrider: D']],
    ['RaidenShogun-Bennett-Xingqiu-Xiangling', 'normal', []],
    [
      'RaidenShogun-Bennett-Xingqiu-Xiangling',
      'casual',
      ['Musou Isshin: N4→N3'],
    ],
    ['Neuvillette-Furina-Zhongli-KaedeharaKazuha', 'casual', []],
  ] as [
    string,
    PlayerSkill,
    string[],
  ][])('in %s at %s', (id, playerSkill, expected) => {
    const { members, text } = rotationTemplates.find((t) => t.id === id)!
    const sim = play(text, [...members] as CharacterKey[], {
      playerSkill,
      repeats: 3,
      keep: 'last2',
    })
    expect(leftOut(lastRotation(sim))).toEqual(expected)
  })
})
