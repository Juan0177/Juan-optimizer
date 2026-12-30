import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'

const SURGE = 'Prism Surge (Stellar-Conduct)'

/** Kaeya's Skill as Stellar-Conduct reactions at these frames, and nothing else */
const reactionsAt = (frames: number[]): KitModel => ({
  characterKey: 'Kaeya',
  element: 'cryo',
  source: 'test',
  act(c) {
    for (const t of frames)
      for (const element of ['cryo', 'electro'] as const)
        c.hit(element === 'cryo' ? t - 1 : t, {
          path: ['skill', 'probe'],
          tag: 'skill',
          element,
          applies: true,
          icd: 'none',
          label: element,
        })
    return { frames: 1 }
  },
})

function run(text: string, constellation = 0, frames?: number[]) {
  const members: CharacterKey[] = ['Kaeya', 'Mitya']
  const sim = simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: { Mitya: constellation },
    ...(frames && { kits: { ...kitModels, Kaeya: reactionsAt(frames) } }),
    repeats: 1,
    keep: 'all',
  })
  const reactions = sim.hits
    .filter((h) => h.path.join('.') === '_reaction.stellarConduct')
    .map((h) => h.t)
  let had = 0
  const made: number[] = []
  for (const w of sim.buffWindows
    .filter((w) => w.path.join('.') === 'Mitya.gradientBeacons')
    .sort((a, b) => a.start - b.start)) {
    const count = Number(w.value) || 0
    for (let i = had; i < count; i++) made.push(w.start)
    had = count
  }
  return {
    sim,
    reactions,
    /** When each Gradient Beacon was made */
    made,
    surges: sim.hits.filter((h) => h.label === SURGE).map((h) => h.t),
  }
}

describe('Gradient Beacons from Stellar-Conduct (dump Avatar_Mitya_Shard_CreateManager)', () => {
  it('one reaction makes two, the first 1.5 s after its timer starts (0.1 s)', () => {
    const { reactions, made } = run('Kaeya E W8', 0, [10])
    expect(reactions).toEqual([10])
    expect(made).toEqual([10 + 6 + 90, 10 + 6 + 180])
  })

  it('makes four with an Overload core (A1: 6 s)', () => {
    const { reactions, made } = run('Mitya hE -> Kaeya E W9', 0, [10])
    const [at] = reactions
    expect(reactions).toHaveLength(1)
    expect(made.map((t) => t - at - 6)).toEqual([90, 180, 270, 360])
  })

  it('another reaction meanwhile gives the timer its full time again, and no Beacon of its own', () => {
    const { made } = run('Kaeya E W9', 0, [10, 110])
    // (until 110 + 6 + 180)
    expect(made).toEqual([106, 196, 286])
  })

  it('keeps what the timer had counted when it stops', () => {
    // it stops at 70 + 6 + 180, 60 frames after the second Beacon
    const { made } = run('Kaeya E W9', 0, [10, 70, 400])
    expect(made).toEqual([106, 196, 400 + 6 + 30, 400 + 6 + 30 + 90])
  })

  it('a Steady core deals its first Prism Surge 8.35 s after the first reaction (C1, as recorded in game)', () => {
    // three recordings, tap E first: 8.40, 8.55 and 8.34 s, with a reaction at least every 3 s
    const { reactions, surges } = run(
      'Mitya E -> Kaeya E W14',
      1,
      [30, 130, 230, 330, 430, 530, 630, 730]
    )
    expect(surges[0] - reactions[0]).toBe(6 + 5 * 90 + 45)
    expect(surges[1] - surges[0]).toBe(90)
  })

  it('no Prism Surge once the core has ended or is in Overload', () => {
    // a Beacon at most 0.45 s before the switch to Overload is spent by neither
    const { surges, sim } = run(
      'Mitya E -> Kaeya E W6.3 -> Mitya E W5',
      1,
      [10, 110, 210, 310, 410]
    )
    const switched = sim.actions.filter((a) => a.text === 'E').at(-1)!.start
    expect(surges.every((t) => t < switched + 45)).toBe(true)
  })
})
