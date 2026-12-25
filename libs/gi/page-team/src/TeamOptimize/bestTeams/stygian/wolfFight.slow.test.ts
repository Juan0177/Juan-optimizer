// juanlab: three teams for Stygian Onslaught, the Glacial Wolf's fight from real rotations
import { enemyFight } from '@genshin-optimizer/engine/fight'
import { afterAll, expect, it } from 'vitest'
import { neutralEnemy } from './season'
import { rowFightTeam } from './teamFight'
import {
  against,
  boss,
  HU_TAO_TEAM,
  releaseRuns,
  teamCase,
  times,
} from './testFights'

const WOLF = boss(1009061)

afterAll(releaseRuns)

it('Raiden National with Kazuha: its Pyro Swirls break every ward', async () => {
  const { estimate } = teamCase(
    ['RaidenShogun', 'KaedeharaKazuha', 'Bennett', 'Xiangling'],
    'RaidenShogun E -> Bennett E Q -> KaedeharaKazuha E Q -> Xiangling Q E -> Bennett E -> RaidenShogun Q N3 CA N3 CA -> Bennett E -> Xiangling N1',
    {}
  )
  const ran = await estimate(against(WOLF))
  const fight = (await rowFightTeam(ran))!
  expect(fight.cycle!.swirls!.some(([, e]) => e === 'pyro')).toBe(true)
  const shown = enemyFight(against(WOLF), fight)!
  const wards = shown.parts.find((p) => p.key === 'spiritWards')
  if (process.env['SHOW_RUNS'])
    console.log(
      JSON.stringify({
        seconds: shown.seconds,
        parts: shown.parts,
        dps: fight.dps,
        cycle: fight.cycle!.seconds,
        swirls: fight.cycle!.swirls,
        segments: shown.timeline.segments.map((s) => [s.state, s.start, s.end]),
      })
    )
  if (wards?.key !== 'spiritWards') throw new Error('no wards')
  expect(wards.broken).toBeGreaterThan(0)
  expect(wards.seconds).toBeLessThan(40)
  const [own] = await times(ran, [WOLF])
  expect(own).toBeCloseTo(shown.seconds!, 6)
  const neutral = await estimate(neutralEnemy('fearless', false))
  const [seconds] = await times(neutral, [WOLF])
  expect(Math.abs(seconds! / own! - 1)).toBeLessThan(0.02)
})

it('a team with no Swirl never beats it', async () => {
  const ran = await HU_TAO_TEAM.estimate(against(WOLF))
  expect(await times(ran, [WOLF])).toEqual([undefined])
})
