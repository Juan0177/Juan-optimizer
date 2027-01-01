/**
 * A rotation written as two of its laps ("Q?" in both) uses the Bursts its Energy is counted for:
 * as the same lap written once does, whose "Q?" comes every 2nd time
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { burstEveryMeasured, measuredEnergy } from '../../measuredCadence'
import { simulateWritten } from '../../writtenRotation'
import { playArgs, playedOnce } from './writtenPlayCompare'

const team: CharacterKey[] = ['Bennett', 'Xiangling', 'Xingqiu']
const lap = (burst: string) =>
  `Xingqiu E Q -> Bennett E ${burst} -> Xiangling Q E N3 W200`

/** Bennett's Bursts in each written rotation: those the ER calculator counts and those played */
function bursts(...laps: string[]) {
  const args = playArgs(team, laps.map(lap).join(' -> '), 'team')
  const energy = measuredEnergy(team, (burstEvery) =>
    playedOnce({ ...args, burstEvery })
  )?.energy
  const burstEvery = burstEveryMeasured(team, energy)
  const { counted, sim: whole } = simulateWritten({ ...args, burstEvery })!
  const sim = counted?.sim ?? whole!
  const played = sim.actions.filter(
    (a) =>
      a.characterKey === 'Bennett' &&
      a.start >= sim.start &&
      a.start < sim.start + sim.frames &&
      a.frameKey?.startsWith('burst')
  ).length
  return {
    counted: +(1 / energy!.members.Bennett!.burstEvery!).toFixed(3),
    played: played / (counted?.rotations ?? 2),
    // (a Burst still to be decided keeps the calculator from following the rotation's own timing)
    pending: energy?.timeline?.rotation?.pendingOptional,
  }
}

describe('a rotation written as several laps', () => {
  it.each([
    [['Q?'], 0.5],
    [['Q?', 'Q?'], 1],
    [['Q?', 'Q?', 'Q?'], 1.5],
    [['Q', 'Q?'], 1.5],
    [['Q', 'Q'], 2],
    [['Q', ''], 1],
  ])('%j: as many Bursts played as counted', (laps, each) => {
    expect(bursts(...laps)).toEqual({
      counted: each,
      played: each,
      pending: undefined,
    })
  })
})
