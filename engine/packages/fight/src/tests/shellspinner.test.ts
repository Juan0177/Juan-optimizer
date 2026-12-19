import { describe, expect, it } from 'vitest'
import { SHELLSPINNER, SHELLSPINNER_BOSS } from '../bosses/shellspinner'
import { dpsAt, FIGHT_LIMIT } from '../fightModel'
import type { FightTeam } from '../fightTypes'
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
const S = SHELLSPINNER
const boss = stygianBoss(SHELLSPINNER_BOSS)!
/** A Cryo team: `hits` of each kind per second, Radiance on the enemy throughout (or never) */
const team = (
  hits: FightTeam['hitRates'],
  radiance: boolean,
  dps = 200000
): FightTeam => ({
  dps: { cryo: dps },
  baseRes: all(0.1),
  effRes: all(0.1),
  hitRates: hits,
  cycle: {
    seconds: 10,
    radiance: radiance ? [[0, 10]] : [],
    nightsoul: [],
    cryoHits: [],
  },
})

describe('Chimeric Shellspinner: Immutable Chitin', () => {
  it('is season 5269014’s, can’t be frozen, with its live HP and its RES turtled up, enraged once and in its Enraged State', () => {
    expect(boss.seasons).toEqual([5269014])
    expect(boss.freezeImmune).toBe(true)
    expect(boss.hp).toEqual({ fearless: 12780284, dire: 37738913 })
    const res = Object.fromEntries(boss.phases.map((p) => [p.key, p.res]))
    expect(res['turtled']).toEqual(all(130))
    expect(res['enragedOnce']).toEqual(all(80))
    expect(res['enraged']).toEqual({ ...all(10), cryo: -30 })
    expect(boss.main).toBe('enraged')
  })

  it('fills its Rage from Cryo Stellar hits (10 each), spins, Radiance interrupts it for 5% of its HP, enraged for 30 s, then turtled up again', () => {
    // (3 Cryo Stellar hits a second: 30 Rage a second)
    const t = team({ cryoStellar: 3, cryo: 0, other: 0 }, true, 20000)
    const fight = stygianFight(boss, 'dire', t)
    const { segments, events } = fight.timeline
    const at = (state: string) => segments.find((s) => s.state === state)!
    expect(at('turtled').end).toBeCloseTo(80 / 30, 6)
    expect(at('enragedOnce').end).toBeCloseTo(320 / 30, 6)
    const interrupt = 320 / 30 + S.checkFrom * S.spin
    expect(at('spinning').end).toBeCloseTo(interrupt, 6)
    expect(events[0]).toMatchObject({ kind: 'backlash' })
    expect(events[0].t).toBeCloseTo(interrupt, 6)
    expect(events[0].hp).toBeCloseTo(0.05, 9)
    expect(at('enraged').start).toBeCloseTo(interrupt, 6)
    expect(at('enraged').end).toBeCloseTo(interrupt + 30, 6)
    // (turtled up again with no Rage: 80 more before its RES drops)
    const again = segments.filter((s) => s.state === 'turtled')[1]
    expect(again.start).toBeCloseTo(interrupt + 30, 6)
    expect(again.meterStart).toBe(0)
    // the Rage meter: 0 → 80 → 320, held while spinning, drained over the Enraged State
    expect([at('turtled').meterStart, at('turtled').meterEnd]).toEqual([0, 80])
    expect(at('enragedOnce').meterEnd).toBeCloseTo(320, 6)
    expect(at('spinning').meterStart).toBe(320)
    expect(at('enraged').meterEnd).toBeCloseTo(0, 6)
    expect(fight.timeline.meter).toEqual({ key: 'rage', max: 320 })
    // its Cryo DMG at −30% RES while enraged
    const enraged = boss.phases.find((p) => p.key === 'enraged')!.res
    expect(at('enraged').dps).toBeCloseTo(dpsAt(t, enraged), 6)
    // (every spin of the fight interrupted: Radiance is always on)
    const spins = fight.parts.find((p) => p.key === 'spins')
    expect(spins?.key === 'spins' && spins.count > 1).toBe(true)
    expect(spins).toMatchObject({
      interrupted: (spins as { count: number }).count,
    })
    expect(events.filter((e) => e.kind === 'backlash').length).toBe(
      (spins as { count: number }).count
    )
    expect(fight.modelled).toBe(true)
  })

  it('counts other Cryo hits 3 each and the rest 1; without Radiance it spins the whole 12 s and takes no backlash', () => {
    // (4 Cryo hits and 6 others a second: 18 Rage a second)
    const fight = stygianFight(
      boss,
      'dire',
      team({ cryoStellar: 0, cryo: 4, other: 6 }, false, 20000)
    )
    const { segments, events } = fight.timeline
    const spin = segments.find((s) => s.state === 'spinning')!
    expect(spin.start).toBeCloseTo(320 / 18, 6)
    expect(spin.end).toBeCloseTo(320 / 18 + S.spin, 6)
    expect(events.filter((e) => e.kind === 'backlash')).toEqual([])
    expect(fight.parts.find((p) => p.key === 'spins')).toMatchObject({
      interrupted: 0,
      rage: 18,
    })
  })

  it('stays turtled up at 130% with no hits to build its Rage', () => {
    const t = team({ cryoStellar: 0, cryo: 0, other: 0 }, false, 1e6)
    const fight = stygianFight(boss, 'fearless', t)
    expect(new Set(fight.timeline.segments.map((s) => s.state))).toEqual(
      new Set(['turtled'])
    )
    const turtled = boss.phases.find((p) => p.key === 'turtled')!.res
    const seconds = boss.hp.fearless / dpsAt(t, turtled)
    expect(fight.seconds).toBeCloseTo(seconds, 3)
    expect(seconds).toBeLessThan(FIGHT_LIMIT)
  })
})
