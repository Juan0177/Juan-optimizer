/**
 * Grand Accord's trigger as the 7.4 beta game files have it (ConfigAbility_Team's
 * TeamAbility_LydwtSkill): when a cast counts, what pairs, and its cooldown.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { play } from '../kit'

describe('Grand Accord', () => {
  const run = (text: string, members: CharacterKey[]) => {
    const sim = play(text, members)
    const casts = (key: CharacterKey, kind: 'E' | 'Q') =>
      sim.actions
        .filter((a) => a.characterKey === key && a.text === kind)
        .map((a) => a.start)
    const windows = sim.buffWindows
      .filter((w) => w.path[1] === 'grandAccord' && w.value)
      .map((w) => [w.owner, w.start, w.end - w.start])
    return { casts, windows }
  }

  it('counts a Skill 0.03 s after its cast', () => {
    const { casts, windows } = run('Xianyun E -> HuTao E W1', [
      'Xianyun',
      'HuTao',
    ])
    expect(windows).toEqual([['HuTao', casts('HuTao', 'E')[0] + 2, 1800]])
  })

  it('counts a Burst 0.03 s after it can be cancelled, before their hits for Keqing and Pingmo', () => {
    const xianyun = run('HuTao E -> Xianyun Q W1', ['HuTao', 'Xianyun'])
    expect(xianyun.windows).toEqual([
      ['Xianyun', xianyun.casts('Xianyun', 'Q')[0] + 99 + 2, 1800],
    ])
    const keqing = run('Shenhe E -> Keqing Q W1', ['Shenhe', 'Keqing'])
    expect(keqing.windows).toEqual([
      ['Keqing', keqing.casts('Keqing', 'Q')[0] + 53 + 2, 1800],
    ])
    const pingmo = run('HuTao E -> Pingmo Q W1', ['HuTao', 'Pingmo'])
    expect(pingmo.windows).toEqual([
      ['Pingmo', pingmo.casts('Pingmo', 'Q')[0] + 72 + 2, 1800],
    ])
  })

  it('pairs casts up to 8 s apart, of two characters on opposite sides', () => {
    const pair = (text: string, members: CharacterKey[]) =>
      run(text, members).windows.length
    expect(pair('Xianyun E W6 -> HuTao E W1', ['Xianyun', 'HuTao'])).toBe(1)
    expect(pair('Xianyun E W8 -> HuTao E W1', ['Xianyun', 'HuTao'])).toBe(0)
    // Pingmo and Zhongli are on both sides: with each other, never with themselves
    expect(pair('Pingmo E W1 Q W1', ['Pingmo'])).toBe(0)
    expect(pair('Pingmo E -> Zhongli E W1', ['Pingmo', 'Zhongli'])).toBe(1)
    // Xianyun and Shenhe are both Profound Yin
    expect(
      pair('Xianyun E -> Shenhe E W1', ['Xianyun', 'Shenhe', 'HuTao'])
    ).toBe(0)
  })

  it('a cast during its 18 s cooldown does not count for the next one', () => {
    const { casts, windows } = run(
      'Xianyun E -> HuTao E W14 -> Xianyun E W5 -> HuTao E W1 -> Xianyun Q W1',
      ['Xianyun', 'HuTao']
    )
    const [first, second] = casts('HuTao', 'E')
    expect(second).toBeGreaterThan(first + 2 + 18 * 60)
    // (Hu Tao's second Skill finds no cast to pair with; Xianyun's Burst pairs with it)
    expect(windows.map(([owner, start]) => [owner, start])).toEqual([
      ['HuTao', first + 2],
      ['Xianyun', casts('Xianyun', 'Q')[0] + 99 + 2],
    ])
  })
})
