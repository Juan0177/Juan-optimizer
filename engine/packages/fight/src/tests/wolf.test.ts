import { describe, expect, it } from 'vitest'
import { WOLF, WOLF_BOSS } from '../bosses/wolf'
import type { FightTeam } from '../fightTypes'
import { stygianBoss } from '../stygianBosses'
import { stygianFight, stygianFightModelled } from '../stygianFights'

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
const boss = stygianBoss(WOLF_BOSS)!
type Swirls = NonNullable<NonNullable<FightTeam['cycle']>['swirls']>
const team = (
  dps: FightTeam['dps'],
  swirls: Swirls,
  seconds = 20
): FightTeam => ({
  dps,
  baseRes: all(0.1),
  effRes: all(0.1),
  cycle: { seconds, radiance: [], nightsoul: [], cryoHits: [], swirls },
})
/** `n` Swirls of a 1U Anemo hit (55 durability each), one a second from `from` */
const swirls = (n: number, element: 'pyro' | 'electro', from = 0): Swirls =>
  Array.from({ length: n }, (_, i) => [from + i, element, 55])
const fightOf = (t: FightTeam) => stygianFight(boss, 'dire', t)
const wardsOf = (t: FightTeam) =>
  fightOf(t).parts.find((p) => p.key === 'spiritWards') as {
    count: number
    broken: number
    seconds: number
  }

describe('Battle-Hardened Glacial Wolf: Glacial Soul (the game files’ Fearless/Dire values)', () => {
  it('its alert, its spirit 5 s in, paralyzed for 12 s once the ward is broken, the next spirit 40 s later', () => {
    expect(stygianFightModelled(WOLF_BOSS)).toBe(true)
    const fight = fightOf(team({ cryo: 100000 }, swirls(20, 'pyro')))
    expect(
      fight.timeline.segments.slice(0, 6).map((s) => [s.state, s.start, s.end])
    ).toEqual([
      ['opening', 0, 2.5],
      ['regular', 2.5, 5],
      // (6 Pyro Swirls of 110 off its 600: those at 5–10 s)
      ['warded', 5, 10],
      ['weakened', 10, 22],
      ['regular', 22, 62],
      ['warded', 62, 67],
    ])
    expect(fight.modelled).toBe(true)
    expect(fight.timeline.meter).toEqual({ key: 'wardGauge', max: 600 })
    // (its HP untouched while the spirit is there)
    const ward = fight.timeline.segments[2]
    expect(ward.hpEnd).toBe(ward.hpStart)
  })

  it('takes 6 Pyro or 11 Electro Swirls: Electro wears the ward down half as fast', () => {
    expect(
      fightOf(team({ cryo: 1e5 }, swirls(20, 'electro'))).timeline.segments[2]
        .end
    ).toBe(15)
  })

  it('never takes damage again without Pyro or Electro Swirls', () => {
    const t = team({ pyro: 300000 }, [])
    expect(fightOf(t).seconds).toBeUndefined()
    expect(wardsOf(t)).toMatchObject({ count: 1, broken: 0 })
  })

  it('goes on wearing the ward in the next rotation', () => {
    // (4 Swirls a rotation of 20 s, 0–3 s in: the first ones before the spirit is there)
    const fight = fightOf(team({ cryo: 1e5 }, swirls(4, 'pyro')))
    expect(fight.timeline.segments[2]).toMatchObject({ start: 5, end: 41 })
  })

  it('counts the first rotation from no Energy with its own Swirls, the loop from its end', () => {
    const looped = team({ cryo: 1e5 }, swirls(20, 'pyro'))
    const from = (first: Swirls) =>
      fightOf({
        ...looped,
        opening: { dps: { cryo: 5e4 }, seconds: 8 },
        cycle: { ...looped.cycle!, opening: { seconds: 8, swirls: first } },
      }).timeline.segments.find((s) => s.state === 'weakened')?.start
    // (none before 8 s; 2 at 6 and 7 s)
    expect(from([])).toBe(13)
    expect(from(swirls(2, 'pyro', 6))).toBe(11)
  })

  it('its backlash: 60% of the Pyro and Anemo DMG, 10% of the rest, at most 40% of its HP', () => {
    const backlash = (dps: FightTeam['dps']) =>
      fightOf(team(dps, swirls(20, 'pyro'))).timeline.events[0].hp *
      boss.hp.dire
    expect(backlash({ cryo: 1e5 })).toBeCloseTo(0.1 * 5e5, 3)
    expect(backlash({ pyro: 1e5 })).toBeCloseTo(0.6 * 5e5, 3)
    expect(backlash({ cryo: 1e5, pyro: 1e5 })).toBeCloseTo(0.7 * 5e5, 3)
    // (Anemo at 50% RES, against 10% as set)
    expect(backlash({ anemo: 1e5 })).toBeCloseTo((0.6 * 5e5 * 0.5) / 0.9, 3)
    const capped = fightOf(team({ pyro: 1.3e6 }, swirls(1, 'pyro', 1)))
    expect(capped.timeline.events.every((e) => e.hp <= WOLF.cap + 1e-9)).toBe(
      true
    )
    expect(capped.timeline.events[0].hp).toBeCloseTo(WOLF.cap, 9)
  })

  it('with no written rotation, estimates the Swirls from the applications', () => {
    const { cycle: _, ...plain } = team({ pyro: 1e5 }, [])
    const notes = (t: FightTeam) => fightOf(t).notes
    // (0.4 Swirls a second, 110 each)
    const t = { ...plain, estimatedGauge: { anemo: 0.4, pyro: 1 } }
    expect(wardsOf(t).seconds).toBeCloseTo(600 / 44, 1)
    expect(notes(t)).toContain('gaugeEstimated')
    // (Anemo on little Pyro: as many as it leaves)
    expect(
      fightOf({ ...plain, estimatedGauge: { anemo: 5, pyro: 0.2 } }).timeline
        .segments[2].end
    ).toBeCloseTo(5 + 600 / 44, 6)
    expect(
      fightOf({ ...plain, estimatedGauge: { anemo: 1, hydro: 1 } }).seconds
    ).toBeUndefined()
    expect(notes(plain)).toContain('noRotation')
  })
})
