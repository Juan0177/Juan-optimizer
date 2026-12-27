import { templateProblems } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { playProblems } from './playCheck'

describe('playProblems (juanlab)', () => {
  it('is the check of the templates for a team without Lohen', () => {
    const team = {
      members: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'] as CharacterKey[],
      text: 'Zhongli hE -> Xingqiu E Q -> Yelan E Q -> HuTao E 4[N2 CA J] Q',
    }
    expect(playProblems(team)).toEqual(templateProblems(team))
  })

  it("plays Lohen's Masterstroke, and still tells what cannot be played", () => {
    const members: CharacterKey[] = ['Lohen', 'Escoffier', 'Furina', 'Mona']
    const setup = 'Furina E Q -> Escoffier E Q -> Mona E Q N3 -> Lohen'
    const text = `${setup} E 2[N1 CA] Q 6[N1 CA] E`
    expect(templateProblems({ members, text }).problems).not.toEqual([])
    const played = playProblems({ members, text })
    expect(played.problems).toEqual([])
    expect(Object.keys(played.fieldFrames).sort()).toEqual([...members].sort())
    // (no Joy yet)
    expect(
      playProblems({ members, text: `${setup} E E` }).problems.join()
    ).toMatch(/Joy/)
  })
})
