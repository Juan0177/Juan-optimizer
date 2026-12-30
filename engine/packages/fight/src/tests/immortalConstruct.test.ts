import { describe, expect, it } from 'vitest'
import {
  IMMORTAL_CONSTRUCT,
  IMMORTAL_CONSTRUCT_BOSS,
} from '../bosses/immortalConstruct'
import { dpsAt, FIGHT_LIMIT } from '../fightModel'
import type { FightCycle, FightSettings, FightTeam } from '../fightTypes'
import { stygianBoss } from '../stygianBosses'
import { stygianFight } from '../stygianFights'

const all = (v: number) => ({
  physical: v,
  anemo: v,
  geo: v,
  electro: v,
  dendro: v,
  hydro: v,
  pyro: v,
  cryo: v,
})
const C = IMMORTAL_CONSTRUCT
const boss = stygianBoss(IMMORTAL_CONSTRUCT_BOSS)!
const cycle = (over: Partial<FightCycle> = {}): FightCycle => ({
  seconds: 20,
  radiance: [],
  nightsoul: [],
  cryoHits: [],
  shields: { any: [], geoElectro: [] },
  ...over,
})
const team = (dps: number, over: Partial<FightTeam> = {}): FightTeam => ({
  dps: { cryo: dps },
  baseRes: all(0.1),
  effRes: all(0.1),
  cycle: cycle(),
  ...over,
})
const fight = (t: FightTeam, settings: FightSettings = { hitsTaken: 0 }) =>
  stygianFight(boss, 'fearless', t, undefined, settings)
type Fight = ReturnType<typeof fight>
const part = (f: Fight, key: string) => f.parts.find((p) => p.key === key)
const events = (f: Fight, kind: string) =>
  f.timeline.events.filter((e) => e.kind === kind)
const hp = boss.hp.fearless
const layered = boss.phases.find((p) => p.key === 'shielded')!.res
const entered = C.first + C.spent

describe('Immortal Construct: Petrified Delusion', () => {
  it('has its HP and its RES behind its restoring shields (+40%)', () => {
    expect(boss.seasons).toEqual([5269015])
    expect(boss.freezeImmune).toBe(true)
    expect(boss.hp).toEqual({ fearless: 10026897, dire: 38414391 })
    expect(boss.phases.map((p) => p.res)).toEqual([
      { ...all(10), pyro: 50 },
      { ...all(50), pyro: 90 },
    ])
  })

  it('spends 9% of its HP for 9 layers of 4.5%, each broken costing it 1%; all broken: no heal', () => {
    const t = team(1000000)
    const f = fight(t)
    const first = f.timeline.events[0]
    expect(first).toMatchObject({ t: entered, kind: 'layersCost' })
    expect(first.hp).toBeCloseTo(0.09, 9)
    const rate = dpsAt(t, layered)
    const each = (C.layerHp * hp) / rate
    expect(events(f, 'layerBroken')[0].t).toBeCloseTo(entered + each, 6)
    expect(events(f, 'layerBroken')[8].t).toBeCloseTo(entered + 9 * each, 6)
    expect(events(f, 'finisherHeal')).toEqual([])
    const stretch = f.timeline.segments.find((s) => s.state === 'layered')!
    expect([stretch.meterStart, stretch.meterEnd]).toEqual([9, 8])
    // (9% spent and 9 layers at 1%)
    expect(part(f, 'layers')).toMatchObject({ gained: 9, broken: 9 })
    expect((part(f, 'layers') as { hp: number }).hp).toBeCloseTo(0.18, 9)
  })

  it('Radiance as it enters: 2 layers fewer, their 1% each still lost', () => {
    const f = fight(team(1000000, { cycle: cycle({ radiance: [[8, 14]] }) }))
    expect(f.timeline.events[0].hp).toBeCloseTo(0.11, 9)
    expect(part(f, 'layers')).toMatchObject({
      gained: 7,
      broken: 7,
      radiance: 1,
    })
    // (gone again before it enters: all 9)
    const late = fight(team(1000000, { cycle: cycle({ radiance: [[0, 7]] }) }))
    expect(part(late, 'layers')).toMatchObject({ gained: 9, radiance: 0 })
  })

  it('layers left after 50 s: its finisher heals 15%, never past its HP before; twice in the fight, 20 s apart', () => {
    const f = fight(team(20000))
    const heals = events(f, 'finisherHeal')
    const end = C.first + C.entry + C.window + C.finisher
    expect(heals[0].t).toBeCloseTo(end, 6)
    // (9% spent, no layer broken in time: 9% back, not 15%)
    const broken = events(f, 'layerBroken').filter((e) => e.t < end).length
    expect(heals[0].hp).toBeCloseTo(-(0.09 + 0.01 * broken), 9)
    expect(part(f, 'layers')).toMatchObject({ count: 2 })
    expect(events(f, 'layersCost')[1].t).toBeCloseTo(end + C.again + C.spent, 6)
    expect(f.timeline.segments.at(-1)!.end).toBeLessThanOrEqual(FIGHT_LIMIT)
  })

  it('1 layer left: its finisher starts at once, stopped by breaking that layer first', () => {
    const rate = (seconds: number) =>
      ((C.layerHp * hp) / seconds / dpsAt(team(1), layered)) * 1
    // (a layer takes 4.2 s: longer than its finisher; then 3 s: broken in time)
    const slow = fight(team(rate(4.2)))
    const last = events(slow, 'layerBroken').filter((e) => e.t < 60)
    expect(last.length).toBe(8)
    expect(events(slow, 'finisherHeal')[0].t).toBeCloseTo(
      last[7].t + C.finisher,
      6
    )
    const fast = fight(team(rate(3)))
    expect(events(fast, 'finisherHeal')).toEqual([])
  })

  it('9% of its HP or less left: a layer for each 1%, and nothing spent on them', () => {
    // (its second state begins with that much left at these)
    const states = [250000, 255000, 260000, 265000, 270000]
      .map((dps) => {
        const f = fight(team(dps))
        const up = f.timeline.segments.filter(
          (s, i, all) =>
            s.state === 'layered' && all[i - 1]?.state !== 'layered'
        )
        return up[1]
      })
      .filter((s) => s && s.hpStart <= 0.09)
    expect(states.length).toBeGreaterThan(0)
    for (const s of states)
      expect(s.meterStart).toBe(Math.max(1, Math.floor(s.hpStart / 0.01)))
  })

  it('its hits heal 3%, a third under Radiance, none on a shielded character', () => {
    const slow = 20000
    const plain = fight(team(slow), {})
    const heals = events(plain, 'hitHeal')
    expect(heals.length).toBe(2 * C.hits)
    expect(heals[0].hp).toBeCloseTo(-0.03, 9)
    expect(plain.notes).toContain('hitsAssumed')
    const lit = fight(team(slow, { cycle: cycle({ radiance: [[0, 20]] }) }), {})
    expect(events(lit, 'hitHeal')[0].hp).toBeCloseTo(-0.03 * 0.33, 9)
    const safe = cycle({ shields: { any: [[0, 20]], geoElectro: [] } })
    expect(events(fight(team(slow, { cycle: safe }), {}), 'hitHeal')).toEqual(
      []
    )
    // (as set by hand: that many land, shield or not)
    const set = fight(team(slow, { cycle: safe }), { hitsTaken: 1 })
    expect(events(set, 'hitHeal').length).toBe(2)
    expect(set.notes).toContain('playSet')
  })

  it('never heals past its HP before the state, and is defeated in the end', () => {
    for (const dps of [30000, 90000, 300000, 2000000]) {
      const f = fight(team(dps), { hitsTaken: 12 })
      let entry = 1
      for (const s of f.timeline.segments) {
        if (s.state !== 'layered') entry = s.hpEnd
        expect(s.hpEnd).toBeLessThanOrEqual(entry + 1e-9)
        expect(s.hpEnd).toBeLessThanOrEqual(s.hpStart + 1e-9)
      }
      if (f.seconds !== undefined)
        expect(f.timeline.segments.at(-1)!.end).toBeCloseTo(f.seconds, 6)
    }
  })

  it('no written rotation: a shielder’s shield, and Radiance from Stellar Glimmer DMG, said to be assumed', () => {
    const f = fight(
      team(1000000, { cycle: undefined, shielder: 'other', stellarShare: 0.5 }),
      {}
    )
    expect(part(f, 'layers')).toMatchObject({ gained: 7 })
    expect(events(f, 'hitHeal')).toEqual([])
    expect(f.notes).toEqual(
      expect.arrayContaining(['radianceAssumed', 'shieldAssumed'])
    )
  })
})
