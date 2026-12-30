import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { actionCode, writtenWords } from './rotationCodes'

const members: RotationMember[] = [
  { characterKey: 'YumemizukiMizuki', name: 'Mizuki' },
  { characterKey: 'Bennett', name: 'Bennett' },
]
const codes = (text: string) =>
  parseRotation(text, members).steps.flatMap((s) => s.actions.map(actionCode))

describe("the writer's codes (parser audit RP-62)", () => {
  it('writes a fallback of several actions as one, read back the same', () => {
    expect(codes('Mizuki Q?/[OUT0.8 E]')).toEqual(['Q?/[OUT0.8 E]'])
    expect(codes('Bennett Q?/[W1 N2]')).toEqual(['Q?/[W1 N2]'])
    expect(codes('Bennett Q?/N2')).toEqual(['Q?/N2'])
    const [code] = codes('Mizuki Q?/[OUT0.8 E]')
    expect(parseRotation(`Mizuki ${code}`, members).warnings).toEqual([])
  })
  it('writes how long an optional action waits, read back the same', () => {
    for (const code of ['Q?1', 'E?0.5/N2', 'hE?20f', 'Q?1/[W1 N2]', 'D?0.25'])
      expect(codes(`Bennett ${code}`)).toEqual([code])
    expect(codes('Bennett Q?90f E?1s')).toEqual(['Q?1.5', 'E?1'])
  })
  it('writes how often an action is played, read back the same', () => {
    for (const code of [
      'Q[every=2]',
      'Q[every=2]?/N2',
      'E[every=3]',
      'N3[every=2]',
      'D[every=6]',
    ])
      expect(codes(`Bennett ${code}`)).toEqual([code])
  })
  it('keeps Ganyu’s shot at the ground, read back the same', () => {
    const ganyu: RotationMember[] = [{ characterKey: 'Ganyu', name: 'Ganyu' }]
    const read = (text: string) =>
      parseRotation(text, ganyu).steps.flatMap((s) => s.actions.map(actionCode))
    expect(read('Ganyu CA[ground] CA')).toEqual(['CA[ground]', 'CA'])
    expect(parseRotation('Ganyu CA[ground]', ganyu).warnings).toEqual([])
  })
  it('keeps the Beacons Mitya stops after, read back the same', () => {
    const mitya: RotationMember[] = [{ characterKey: 'Mitya', name: 'Mitya' }]
    const { steps, warnings } = parseRotation('Mitya CA[beacons=2] D CA', mitya)
    expect(warnings).toEqual([])
    expect(steps.flatMap((s) => s.actions.map(actionCode))).toEqual([
      'CA[beacons=2]',
      'D',
      'CA',
    ])
  })
  it('keeps Qingping’s Subtle Foresight order, read back the same', () => {
    const qingping: RotationMember[] = [
      { characterKey: 'Qingping', name: 'Qingping' },
    ]
    const read = (text: string) =>
      parseRotation(text, qingping).steps.flatMap((s) =>
        s.actions.map(actionCode)
      )
    const codes = read('Qingping E[foresight=crit]? E[foresight=avg] E')
    expect(codes).toEqual([
      'E[foresight=crit,dmg,er]?',
      'E[foresight=average]',
      'E',
    ])
    expect(read(`Qingping ${codes.join(' ')}`)).toEqual(codes)
  })
  it('keeps Gaming’s Man Chai walk back on his Burst and plunges', () => {
    const gaming: RotationMember[] = [
      { characterKey: 'Gaming', name: 'Gaming' },
    ]
    const written = 'Gaming Q[man_chai_delay=40] E P[man_chai_delay=36]'
    const back = parseRotation(written, gaming).steps.flatMap((s) =>
      s.actions.map(actionCode)
    )
    expect(back).toEqual(['Q[man_chai_delay=40]', 'E', 'P[man_chai_delay=36]'])
    expect(parseRotation(`Gaming ${back.join(' ')}`, gaming).warnings).toEqual(
      []
    )
  })
  it('splits a written step into its words, spaced or not', () => {
    expect(writtenWords('E Q / N2 [Q N1] ? / [N2] 2 [N1 CA]')).toEqual([
      'E',
      'Q/N2',
      '[Q N1]?/[N2]',
      '2[N1 CA]',
    ])
  })
})
