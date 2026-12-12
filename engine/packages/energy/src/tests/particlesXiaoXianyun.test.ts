/**
 * Skill particles that only some uses make: Xiao's Lemniscatic Wind Cycling drops none inside Bane
 * of All Evil (game DevilDash_DropBall_Handler, kqmsim xiao/skill.go), and Xianyun's 5 come from
 * the Driftcloud Wave hit, none for a cycle C6 made free (game Avatar_Liuyun_DropBall_Handler,
 * kqmsim xianyun/skill.go and plunge.go).
 */

import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { particleDelay } from '../energyParticles'
import { energyFromRotation } from '../rotationEnergy'
import { energyTraceFromRotation } from '../trackedEnergy'

const play = (text: string, key: CharacterKey, cons: number) =>
  simulateRotation({
    rotation: parseRotation(text, [{ characterKey: key, name: key }]),
    members: [key],
    elements: { [key]: getCharEle(key) },
    constellations: { [key]: cons },
    repeats: 1,
    keep: 'all',
  })
const particles = (sim: ReturnType<typeof play>, key: CharacterKey) =>
  energyTraceFromRotation(sim, [key], 1, {}, false)!.events.flatMap((e) =>
    e.kind === 'particle' && e.source === key ? [[e.frame, e.amount]] : []
  )

describe('Xiao and Xianyun particles', () => {
  it('Xiao: a Skill used in Bane of All Evil makes none, nor counts as a use', () => {
    const sim = play('Xiao E E Q E W3', 'Xiao', 0)
    expect(sim.actions.map((a) => a.text)).toEqual(['E', 'E', 'Q', 'E'])
    const hits = sim.hits
      .filter((h) => h.path.join('.') === 'skill.press')
      .map((h) => h.t)
    expect(hits).toHaveLength(3)
    expect(particles(sim, 'Xiao')).toEqual(
      hits.slice(0, 2).map((t) => [t + particleDelay('Xiao'), 3])
    )
    expect(energyFromRotation(sim, ['Xiao'], 1).members.Xiao?.skillUses).toBe(2)
  })

  it('Xianyun: 5 from the Driftcloud Wave hit, none for a cycle without one or made free by C6', () => {
    const sim = play('Xianyun E W12 E P W3', 'Xianyun', 0)
    const wave = sim.hits.find((h) => h.label.startsWith('Driftcloud'))!
    expect(particles(sim, 'Xianyun')).toEqual([
      [wave.t + particleDelay('Xianyun'), 5],
    ])
    expect(
      energyFromRotation(sim, ['Xianyun'], 1).members.Xianyun?.skillUses
    ).toBe(1)
    expect(particles(play('Xianyun E W3', 'Xianyun', 0), 'Xianyun')).toEqual([])
    expect(
      particles(play('Xianyun Q E P E E P W3', 'Xianyun', 6), 'Xianyun')
    ).toEqual([])
  })
})
