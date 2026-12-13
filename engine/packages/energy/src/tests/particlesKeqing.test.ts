/**
 * Keqing's particles as the rotation plays them: the Skill's from the hit that makes them (game
 * files' Avatar_Keqing_Electrans_Strike, kqmsim's particleCB), C2's from her attacks on an
 * Electro-affected enemy (Avatar_Keqing_DropBall_Talent, kqmsim cons.go)
 */

import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { energyFromRotation } from '../rotationEnergy'
import { energyTraceFromRotation } from '../trackedEnergy'

const team: CharacterKey[] = ['Keqing', 'Fischl']
const play = (text: string, keqing: number) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      team.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members: team,
    elements: Object.fromEntries(team.map((k) => [k, getCharEle(k)])),
    constellations: { Keqing: keqing, Fischl: 6 },
    repeats: 1,
    keep: 'all',
  })
const marked = (sim: ReturnType<typeof play>, kind: string) =>
  sim.hits
    .filter(
      (h) =>
        h.characterKey === 'Keqing' &&
        h.path[0] === '_marker' &&
        h.path[1] === kind
    )
    .map((h) => (kind === 'turretParticles' ? [h.t, Number(h.path[2])] : h.t))
const energyOf = (sim: ReturnType<typeof play>, keqing: number) =>
  energyFromRotation(sim, team, 1, { Keqing: keqing, Fischl: 6 }).members
    .Keqing!

describe("Keqing's Skill particles", () => {
  it('drop 2.5 from the recast slash (16 frames in), not at the first cast: they arrive after the Burst drain (kqmsim 313)', () => {
    const sim = play('Keqing E N2 Q E N1 CA N1 CA N1', 0)
    const recast = sim.actions.filter((a) => a.text === 'E')[1].start
    expect(marked(sim, 'particles')).toEqual([recast + 16])
    expect(marked(sim, 'turretParticles')).toEqual([[recast + 16, 2.5]])
    expect(energyOf(sim, 0)).toMatchObject({
      skillUses: 1,
      turretParticles: 2.5,
    })
    const trace = energyTraceFromRotation(sim, team, 1, { Keqing: 0 }, false)
    const burst = sim.actions.find((a) => a.text === 'Q')!.start
    const arrivals = trace!.events.flatMap((e) =>
      e.kind === 'particle' && e.source === 'Keqing' ? [e.frame] : []
    )
    expect(arrivals).toEqual([recast + 116])
    expect(arrivals[0]).toBeGreaterThan(burst + 55)
  })

  it('drop from the Thunderclap Slash’s first hit (21 frames into the Charged Attack)', () => {
    const sim = play('Keqing E N1 CA W1', 0)
    const charged = sim.actions.find((a) => a.text === 'CA')!.start
    expect(marked(sim, 'particles')).toEqual([charged + 21])
    expect(marked(sim, 'turretParticles')).toEqual([[charged + 21, 2.5]])
  })

  it('none from an E whose Lightning Stiletto expires unused', () => {
    const sim = play('Keqing E W400f N1', 0)
    expect(marked(sim, 'particles')).toEqual([])
    expect(marked(sim, 'turretParticles')).toEqual([])
    expect(energyOf(sim, 0)).toMatchObject({ skillUses: 0, turretParticles: 0 })
  })
})

// (7.4 beta: the simulator plays Keqing Enlightened, whose C2 drops a particle every time; the live
// kit's half chance, the running cooldown's share taken off, is the released build's)
describe("Keqing's C2 particles", () => {
  it('her Normal and Charged Attack hits on an Electro-affected enemy: 1 particle (Enlightened: every time), then a 5 s cooldown', () => {
    // (the Stiletto's hit at 25 leaves Electro; N1 and N2 land at 46 and 67)
    expect(marked(play('Keqing E N2', 2), 'turretParticles')).toEqual([[46, 1]])
    expect(marked(play('Keqing E N2', 1), 'turretParticles')).toEqual([])
    // (no Electro on the enemy: her Physical normals drop none)
    expect(marked(play('Keqing N2', 2), 'turretParticles')).toEqual([])
  })

  it('the cooldown ends 5 s of her clock after a drop: the full chance again', () => {
    const drops = marked(play('Keqing E N2 W5 N1', 2), 'turretParticles')
    expect(drops.map((d) => (d as number[])[1])).toEqual([1, 1])
  })

  it('the ER calculator counts them with the Skill’s (C2: 2.5 + 1 in the Burst opener)', () => {
    const sim = play('Keqing E N2 Q E N1 CA', 2)
    // (the first N1 drops one; the cooldown takes the rest)
    expect(energyOf(sim, 2).turretParticles).toBe(3.5)
    expect(energyOf(play('Keqing E N2 Q E N1 CA', 1), 1).turretParticles).toBe(
      2.5
    )
  })
})
