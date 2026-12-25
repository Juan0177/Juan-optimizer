// juanlab: the three teams of Stygian Onslaught, a team's time from one run against a neutral enemy
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { teamDps } from '@genshin-optimizer/engine/fight'
import type { TeamEnemy } from '@genshin-optimizer/gi/db'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { neutralEnemy } from './season'
import { bossSeconds, rowFightTeam } from './teamFight'
import type { Ran } from './testFights'
import {
  AYAKA,
  AYAKA_MEMBERS,
  AYAKA_TEXT,
  against,
  gap,
  HU_TAO_TEAM,
  IKTOMISAURUS,
  IMMUNE,
  PLAIN,
  releaseRuns,
  teamCase,
  times,
} from './testFights'

afterAll(releaseRuns)

describe('a team’s time', () => {
  it('a run against the neutral enemy times a boss as a run against that boss does', async () => {
    const bosses = [...IMMUNE, PLAIN, IKTOMISAURUS]
    const { estimate } = HU_TAO_TEAM
    const neutral = await estimate(neutralEnemy('fearless', true))
    for (const list of Object.values(neutral.row.result.played!.attacks))
      for (const attack of list!)
        expect(attack.element, attack.path.join('.')).toBeTruthy()
    const seconds = await times(neutral, bosses)
    for (const [i, b] of bosses.entries()) {
      const [own] = await times(await estimate(against(b)), [b])
      expect.soft(gap(seconds[i], own), `${b.id}`).toBeLessThan(0.01)
    }
    expect(await times(neutral, bosses, { isCancelled: () => true })).toEqual(
      bosses.map(() => undefined)
    )
  })

  it('a team that freezes is timed in its own play class', async () => {
    const { estimate } = teamCase(AYAKA_MEMBERS, AYAKA_TEXT, {
      KamisatoAyaka: AYAKA,
    })
    const onPlain = async (enemy: TeamEnemy) =>
      (await times(await estimate(enemy), [PLAIN]))[0]
    const plain = await onPlain(against(PLAIN))
    const frozen = await onPlain(neutralEnemy('fearless', false))
    const immune = await onPlain(neutralEnemy('fearless', true))
    expect(gap(frozen, plain)).toBeLessThan(0.01)
    expect(gap(immune, plain)).toBeGreaterThan(0.1)
  })
})

it('a run from full Energy: no time against a boss, said once', async () => {
  const { team, ...ran } = await HU_TAO_TEAM.estimate(against(PLAIN))
  const { teamOpt } = team
  const enemy = {
    ...teamOpt.kqm!.enemy!,
    fightSettings: { fullEnergy: true },
  }
  const full = {
    ...ran,
    team: { ...team, teamOpt: { ...teamOpt, kqm: { ...teamOpt.kqm!, enemy } } },
  }
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(await times(full, [PLAIN, PLAIN])).toEqual([undefined, undefined])
    expect(error).toHaveBeenCalledTimes(1)
    const fight = await rowFightTeam(full)
    expect(teamDps(fight!)).toBeGreaterThan(0)
    expect(bossSeconds(fight!, PLAIN, 'fearless')).toBeUndefined()
    expect(error).toHaveBeenCalledTimes(2)
  } finally {
    error.mockRestore()
  }
})

describe('a boss of another RES than the run’s enemy', () => {
  it('evaluated again only where the RES of what the team deals differs', async () => {
    const neutral = await HU_TAO_TEAM.estimate(neutralEnemy('fearless', true))
    /** The team's evaluations, by the times it asks whether to stop */
    const asked = async (ran: Ran, bosses: readonly StygianBoss[]) => {
      const isCancelled = vi.fn(() => false)
      await times(ran, bosses, { isCancelled })
      return isCancelled.mock.calls.length
    }
    const one = await asked(neutral, [PLAIN])
    // (Cryo -30%, or none: a team of Hydro and Pyro)
    expect(await asked(neutral, [PLAIN, ...IMMUNE])).toBe(one)
    expect(await asked(neutral, [PLAIN, IKTOMISAURUS])).toBeGreaterThan(one)
    // (already on its boss)
    const own = await HU_TAO_TEAM.estimate(against(IKTOMISAURUS))
    expect(await asked(own, [IKTOMISAURUS])).toBe(one)
  })
})
