/**
 * The random Energy of Normal and Charged Attack hits and of Favonius CRITs, worked out exactly,
 * against the same rules drawn many times over (a seeded Monte Carlo of gcsim/kqmsim's rules)
 */

import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { attackEnergyFromRotation } from '../attackEnergy'
import {
  favoniusCrit,
  favoniusFromRotation,
  favoniusHit,
} from '../weaponTriggers'

const RUNS = 100_000

const playTeam = (team: CharacterKey[], rotation: string) =>
  simulateRotation({
    rotation: parseRotation(
      rotation,
      team.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members: team,
    elements: Object.fromEntries(team.map((m) => [m, getCharEle(m)])) as never,
    constellations: {},
    repeats: 4,
    keep: 'last2',
  })

/** mulberry32 */
const generator = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}

const ATTACK_RULES: Record<string, { base: number; step: number }> = {
  sword: { base: 0.1, step: 0.05 },
  claymore: { base: 0, step: 0.1 },
  polearm: { base: 0, step: 0.04 },
  bow: { base: 0, step: 0.05 },
  catalyst: { base: 0, step: 0.1 },
}

function drawnAttackEnergy(
  sim: ReturnType<typeof playTeam>,
  keys: CharacterKey[],
  rotations: number
) {
  const end = sim.start + sim.frames
  const hits = sim.hits
    .filter(
      (h) =>
        (h.tag === 'normal' || h.tag === 'charged') &&
        !h.path[0].startsWith('_') &&
        keys.includes(h.characterKey) &&
        h.t < end
    )
    .sort((a, b) => a.t - b.t)
  const swaps = (sim.swaps ?? []).map((s) => s.start).sort((a, b) => a - b)
  const totals = new Map<CharacterKey, number>()
  const random = generator(7)
  for (let run = 0; run < RUNS; run++) {
    const chance = new Map<CharacterKey, number>()
    let pauseUntil = Number.NEGATIVE_INFINITY
    let swap = 0
    for (const h of hits) {
      for (; swap < swaps.length && swaps[swap] <= h.t; swap++) chance.clear()
      if (h.t < pauseUntil) continue
      const k = h.characterKey
      const { base, step } = ATTACK_RULES[getCharStat(k).weaponType]
      const p = chance.get(k) ?? base
      if (random() > p) {
        chance.set(k, p + step)
        continue
      }
      chance.set(k, base)
      pauseUntil = h.t + 12
      if (h.t >= sim.start) totals.set(k, (totals.get(k) ?? 0) + 1)
    }
  }
  return Object.fromEntries(
    [...totals].map(([k, n]) => [k, n / RUNS / rotations])
  )
}

function drawnFavonius(
  sim: ReturnType<typeof playTeam>,
  key: CharacterKey,
  rotations: number
) {
  const end = sim.start + sim.frames
  const hits = sim.hits
    .filter((h) => h.characterKey === key && h.t < end && favoniusHit(h))
    .map((h) => h.t)
    .sort((a, b) => a - b)
  const crit = favoniusCrit(key)
  const random = generator(11)
  let procs = 0
  for (let run = 0; run < RUNS; run++) {
    let ready = Number.NEGATIVE_INFINITY
    for (const t of hits) {
      if (t < ready || random() >= crit) continue
      ready = t + 360
      if (t >= sim.start) procs++
    }
  }
  return procs / RUNS / rotations
}

describe('the random Energy of attack hits, worked out exactly', () => {
  it.each([
    [
      ['RaidenShogun', 'Bennett', 'Xingqiu', 'Xiangling'],
      'Xingqiu E D Q N1 -> Bennett Q N1 E -> Xiangling N1 Q N1 E D -> Raiden E Q 3[N4 CA]',
    ],
    [
      ['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'],
      'Xingqiu E Q -> Yelan E Q -> Zhongli hE -> HuTao E 8[N2 CA] Q',
    ],
    [['Xiao', 'Faruzan'], 'Faruzan E Q -> Xiao E E Q 10[J HP]'],
  ] as [
    CharacterKey[],
    string,
  ][])('matches %j drawn 100,000 times', (team, rotation) => {
    const sim = playTeam(team, rotation)
    const exact = attackEnergyFromRotation(sim, team, 2)
    const drawn = drawnAttackEnergy(sim, team, 2)
    expect(Object.keys(exact).sort()).toEqual(Object.keys(drawn).sort())
    for (const [k, n] of Object.entries(drawn))
      expect(exact[k as CharacterKey]).toBeCloseTo(n, 1)
  })

  it('reports each hit’s expected Energy, summing to the total', () => {
    const team: CharacterKey[] = ['RaidenShogun', 'Bennett']
    const sim = playTeam(team, 'Bennett E Q -> Raiden E Q 4[N4 CA]')
    let gained = 0
    const exact = attackEnergyFromRotation(sim, team, 1, (_, k, amount) => {
      if (k === 'RaidenShogun') gained += amount
    })
    expect(gained).toBeCloseTo(exact.RaidenShogun!, 2)
  })
})

describe('Favonius triggers, worked out exactly', () => {
  it('matches the CRITs drawn 100,000 times', () => {
    const team: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const sim = playTeam(
      team,
      'Xingqiu E N3 Q N1 -> Bennett Q E N2 -> Xiangling Q N1 E N3'
    )
    const exact = favoniusFromRotation(sim, team, 2)
    for (const key of team)
      expect(exact[key]?.procs ?? 0).toBeCloseTo(drawnFavonius(sim, key, 2), 1)
  })

  it('counts a CRIT at most once a cooldown', () => {
    const hits = Array.from({ length: 30 }, (_, i) => ({
      t: i * 10,
      characterKey: 'Xingqiu' as CharacterKey,
      onField: 'Xingqiu' as CharacterKey,
      path: ['normal', 'dmg'],
    }))
    // (30 hits in 290 frames, inside one 360-frame cooldown: one CRIT at most)
    const out = favoniusFromRotation(
      { start: 0, frames: 300, hits: hits as never },
      ['Xingqiu'],
      1
    )
    expect(out.Xingqiu!.procs).toBeCloseTo(1, 6)
  })
})
