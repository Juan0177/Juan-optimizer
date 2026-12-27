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
        t: 670,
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
    const pro = play(text, ['Wanderer'])
    expect(pro.actions.at(-1)?.variant).toBeUndefined()
    for (const playerSkill of ['normal', 'casual'] as const) {
      const sim = play(text, ['Wanderer'], { playerSkill })
      expect(sim.leftOut).toBeUndefined()
      expect(sim.actions).toHaveLength(pro.actions.length)
    }
  })

  it('a Skill of the stance that is on cooldown by then, not waited for', () => {
    const sim = play('Clorinde E E 5[N3 E] N3 E? Q N1', ['Clorinde'], {
      playerSkill: 'casual',
    })
    expect(leftOut(sim)).toEqual(['Night Vigil: E N3'])
    expect(from(sim, 10)).toBe('N3 Q N1')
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
    ['RaidenShogun-Bennett-Xingqiu-Xiangling', 'casual', []],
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
