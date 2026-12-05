import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'

const members: CharacterKey[] = ['Bennett', 'Xiangling']
const play = (energyWaits?: Partial<Record<CharacterKey, number[]>>) =>
  simulateRotation({
    rotation: parseRotation(
      'Bennett E Q Xiangling Q E',
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: {},
    elements: Object.fromEntries(
      members.map((m) => [m, getCharEle(m)])
    ) as never,
    repeats: 2,
    keep: 'all',
    energyWaits,
  })

describe('Bursts waiting for their Energy', () => {
  it('waits before the Burst named by its place, and the rest of the rotation after it', () => {
    const plain = play()
    const waited = play({ Xiangling: [undefined as never, 90] })
    const bursts = (sim: ReturnType<typeof play>) =>
      sim.actions
        .filter((a) => a.characterKey === 'Xiangling' && a.text === 'Q')
        .map((a) => a.start)
    expect(bursts(waited)[0]).toBe(bursts(plain)[0])
    expect(bursts(waited)[1] - bursts(plain)[1]).toBe(90)
    expect(waited.frames - plain.frames).toBe(90)
    const span = waited.stallSpans?.find((w) => w.energy)
    expect(span).toMatchObject({
      label: 'Xiangling Q',
      frames: 90,
      energy: true,
    })
  })

  it('plays as before without any', () => {
    expect(play({}).actions).toEqual(play().actions)
  })
})
