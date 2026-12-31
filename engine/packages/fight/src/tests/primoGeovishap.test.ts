import { describe, expect, it } from 'vitest'
import { PRIMO_GEOVISHAP, PRIMO_GEOVISHAP_BOSS } from '../bosses/primoGeovishap'
import { dpsAt } from '../fightModel'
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
const G = PRIMO_GEOVISHAP
const boss = stygianBoss(PRIMO_GEOVISHAP_BOSS)!
const cycle = (over: Partial<FightCycle> = {}): FightCycle => ({
  seconds: 20,
  radiance: [],
  nightsoul: [],
  cryoHits: [],
  shields: { any: [], geoElectro: [] },
  accordHits: [],
  ...over,
})
const team = (dps: number, over: Partial<FightTeam> = {}): FightTeam => ({
  dps: { pyro: dps },
  baseRes: all(0.1),
  effRes: all(0.1),
  ...over,
})
const fight = (t: FightTeam, settings?: FightSettings) =>
  stygianFight(boss, 'fearless', t, undefined, settings)
const part = (f: ReturnType<typeof fight>, key: string) =>
  f.parts.find((p) => p.key === key)
const hp = boss.hp.fearless
const ups = [G.summonAt, G.summonAt + G.every]
const blasts = ups.map((up) => up + G.showerAfter)
const goneBy = blasts.map((blast) => blast - G.selfDestruct)

describe('Primo Geovishap: Flashing Thunderscales', () => {
  it('has its HP, its RES with its Geovishap up (+200%) and after a Shower into a shield (−30%), and can’t be frozen', () => {
    expect(boss.seasons).toEqual([5269015])
    expect(boss.freezeImmune).toBe(true)
    expect(boss.hp).toEqual({ fearless: 17340567, dire: 36380548 })
    const own = { ...all(10), electro: 30, geo: 50, physical: 30 }
    const plus = (add: number) =>
      Object.fromEntries(Object.entries(own).map(([e, v]) => [e, v + add]))
    const res = Object.fromEntries(boss.phases.map((p) => [p.key, p.res]))
    expect(res['regular']).toEqual(own)
    expect(res['enhanced']).toEqual(plus(200))
    expect(res['weakened']).toEqual(plus(-30))
  })

  it('without Grand Accord or a shield: hit at +200% RES until each Geovishap self-destructs, then at its own RES', () => {
    const t = team(100000, { cycle: cycle() })
    const f = fight(t)
    expect(f.timeline.segments.map((s) => s.state)).toEqual([
      'regular',
      'enhanced',
      'regular',
      'enhanced',
      'regular',
    ])
    const enhanced = f.timeline.segments.filter((s) => s.state === 'enhanced')
    expect(enhanced.map((s) => [s.start, s.end])).toEqual([
      [ups[0], goneBy[0]],
      [ups[1], goneBy[1]],
    ])
    expect(f.timeline.events).toEqual([])
    const [regular, up] = ['regular', 'enhanced'].map((key) =>
      dpsAt(t, boss.phases.find((p) => p.key === key)!.res)
    )
    const upFor = 2 * (G.showerAfter - G.selfDestruct)
    expect(f.seconds).toBeCloseTo((hp - up * upFor) / regular + upFor, 6)
    expect(part(f, 'summon')).toMatchObject({ count: 2, defeatedAt: [], hp: 0 })
    expect(part(f, 'showers')).toMatchObject({ count: 2, shielded: 0, hp: 0 })
    expect(f.notes).toEqual(expect.arrayContaining(['noAccord', 'noShield']))
    expect(f.modelled).toBe(true)
  })

  it('Grand Accord halves each Geovishap’s HP and drops its RES by 50%; defeated before the Shower: −12% of the boss’s HP', () => {
    const t = team(150000, { cycle: cycle({ accordHits: [5, 15] }) })
    const f = fight(t)
    const before = f.timeline.segments.filter((s) => s.state === 'summoned')
    const after = f.timeline.segments.filter(
      (s) => s.state === 'summonRevealed'
    )
    // (the rotation's Accord hits: 5 s into the fight, then 15 s into its third)
    expect(before.map((s) => [s.start, s.end])).toEqual([
      [ups[0], 5],
      [ups[1], 55],
    ])
    for (const i of [0, 1]) {
      expect(before[i].res).toMatchObject({ pyro: 10, geo: 50, physical: 30 })
      expect(after[i].res).toMatchObject({ pyro: -40, geo: 0, physical: -20 })
      const left = (G.summonHp * hp) / 2 - dpsAt(t, G.summonRes) * 2
      expect(after[i].end - after[i].start).toBeCloseTo(
        left / dpsAt(t, G.revealedRes),
        6
      )
      expect(before[i].meterStart).toBe(100)
      expect(after[i].meterEnd).toBe(0)
      // (the boss's own HP does not move meanwhile)
      expect(after[i].hpEnd).toBeCloseTo(before[i].hpStart, 9)
      expect(f.timeline.events[i]).toMatchObject({ kind: 'summonDefeated' })
      expect(f.timeline.events[i].hp).toBeCloseTo(0.12, 9)
    }
    const summon = part(f, 'summon') as { hp: number }
    expect(summon).toMatchObject({
      count: 2,
      defeatedAt: after.map((s) => s.end),
    })
    expect(summon.hp).toBeCloseTo(0.24, 9)
    expect(f.notes).not.toContain('noAccord')
  })

  it('too little damage to defeat it in time: the team stays on the boss', () => {
    const f = fight(team(50000, { cycle: cycle({ accordHits: [5] }) }))
    expect(part(f, 'summon')).toMatchObject({ defeatedAt: [], hp: 0 })
    expect(f.timeline.meter).toBeUndefined()
    expect(f.timeline.segments.some((s) => s.state === 'enhanced')).toBe(true)
  })

  it('the boss nearly defeated as the second Geovishap comes: the team stays on it', () => {
    const accord = cycle({ accordHits: [5] })
    const at = (dps: number) => fight(team(dps, { cycle: accord }))
    // (the most damage that leaves it standing at `ups[1]`)
    let [low, high] = [100000, 1000000]
    for (let i = 0; i < 50; i++) {
      const mid = (low + high) / 2
      if (at(mid).seconds! > ups[1]) low = mid
      else high = mid
    }
    const f = at(low * (1 - 1e-5))
    expect(f.seconds).toBeGreaterThan(ups[1])
    expect(f.seconds).toBeLessThan(ups[1] + 2)
    expect(f.timeline.segments.at(-1)?.state).toBe('enhanced')
    const summon = part(f, 'summon') as { count: number; defeatedAt: number[] }
    expect(summon.count).toBe(2)
    expect(summon.defeatedAt).toHaveLength(1)
  })

  it('a Shower into a shield takes 4% (12%: Geo or Electro), then 6 s at −30% RES, twice in a fight', () => {
    const shields = (geo: boolean) =>
      cycle({
        shields: {
          any: [[0, 20]],
          geoElectro: geo ? [[0, 20]] : [],
        },
      })
    for (const [geo, share] of [
      [false, 0.04],
      [true, 0.12],
    ] as const) {
      const f = fight(team(100000, { cycle: shields(geo) }))
      const hits = f.timeline.events.filter((e) => e.kind === 'showerShield')
      expect(hits.map((e) => e.t)).toEqual(blasts)
      for (const hit of hits) expect(hit.hp).toBeCloseTo(share, 9)
      const weak = f.timeline.segments.filter((s) => s.state === 'weakened')
      expect(weak.map((s) => s.end - s.start)).toEqual([6, 6])
      expect(part(f, 'showers')).toMatchObject({
        count: 2,
        shielded: 2,
        geoElectro: geo ? 2 : 0,
      })
      expect(f.notes).not.toContain('noShield')
    }
  })

  it('reads the first rotation as played from the start, then the steady one', () => {
    const steady = cycle({ shields: { any: [[0, 20]], geoElectro: [] } })
    const t = team(100000, {
      cycle: steady,
      opening: { dps: { pyro: 80000 }, seconds: 40 },
      firstCycle: { empty: cycle({ seconds: 40 }), full: steady },
    })
    // (the first rotation has no shield: only the second Shower, in the steady one, meets it)
    expect(part(fight(t), 'showers')).toMatchObject({ shielded: 1 })
    expect(part(fight(t, { fullEnergy: true }), 'showers')).toMatchObject({
      shielded: 2,
    })
  })

  it('no written rotation: the members’ shields and Grand Accord, said to be assumed', () => {
    const f = fight(team(500000, { shielder: 'geoElectro', accord: true }))
    expect(part(f, 'summon')).toMatchObject({ count: 1 })
    expect(
      f.timeline.segments.find((s) => s.state === 'summonRevealed')?.start
    ).toBe(G.summonAt + G.accordAfter)
    expect(part(f, 'showers')).toMatchObject({ count: 1, geoElectro: 1 })
    expect(f.notes).toEqual(
      expect.arrayContaining(['accordAssumed', 'shieldAssumed'])
    )
    const none = fight(team(100000))
    expect(none.notes).toEqual(expect.arrayContaining(['noAccord', 'noShield']))
  })

  it('as set by hand: defeated or not, and the shield up for its Showers', () => {
    const t = team(50000, { cycle: cycle() })
    const yes = fight(t, { summonDefeated: true, blastShield: 'geoElectro' })
    expect(part(yes, 'summon')).toMatchObject({ defeatedAt: goneBy })
    expect((part(yes, 'summon') as { hp: number }).hp).toBeCloseTo(0.24, 9)
    expect(part(yes, 'showers')).toMatchObject({ geoElectro: 2 })
    expect(yes.notes).toContain('playSet')
    const strong = team(900000, {
      cycle: cycle({
        accordHits: [4],
        shields: { any: [[0, 20]], geoElectro: [[0, 20]] },
      }),
    })
    const no = fight(strong, { summonDefeated: false, blastShield: 'none' })
    expect(part(no, 'summon')).toMatchObject({ defeatedAt: [], hp: 0 })
    expect(part(no, 'showers')).toMatchObject({ shielded: 0 })
  })
})
