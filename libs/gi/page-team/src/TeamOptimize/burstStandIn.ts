import type {
  BurstPlan,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  burstStandIns,
  mainMember,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstBoard } from './burstBoard'

/** What is played in a Burst's place has to gain this much, a share of the DPS */
const CLEARLY = 0.003

/**
 * What the main DPS best plays in its Burst's place in the rotations without it, where nothing is
 * written for it: the one of its own attack strings that gains the most with the builds plans are
 * played with, or nothing. The others only leave the field sooner.
 */
export async function bestStandIns(
  text: string,
  names: readonly RotationMember[],
  { rows, planOf }: BurstBoard,
  play: (
    plans: readonly BurstPlan[]
  ) => Promise<readonly (RotationScore | undefined)[]>
): Promise<Partial<Record<CharacterKey, string>>> {
  const main = mainMember(rotationWords(text, names))
  const row = rows.find((r) => r.member.characterKey === main)
  if (!main || !row || row.member.instead) return {}
  const options = burstStandIns(text, names, main).flatMap((instead) => {
    const plan = planOf({ [main]: { cadence: 2, instead } })
    return plan ? [{ instead, plan }] : []
  })
  const without = planOf({ [main]: { cadence: 2, instead: '' } })
  if (!options.length || !without) return {}
  const [none, ...scores] = await play([without, ...options.map((o) => o.plan)])
  if (!none) return {}
  let best = { instead: '', dps: none.dps * (1 + CLEARLY) }
  options.forEach(({ instead }, i) => {
    const dps = scores[i]?.dps ?? 0
    if (dps > best.dps) best = { instead, dps }
  })
  return { [main]: best.instead }
}
