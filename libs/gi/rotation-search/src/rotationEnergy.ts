import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import type {
  BurstEvery,
  SimTeam,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { KQM_REPEATS } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'

/** The Burst cadences set by hand in a calculator (its Burst chips'), none: undefined */
export function handSetCadences(
  calculator: TeamOptEnergyCalculator | undefined
): BurstEvery | undefined {
  const set = Object.entries(calculator?.members ?? {}).flatMap(([k, m]) =>
    m?.edited?.includes('burstEvery') ? [[k, m.burstEvery] as const] : []
  )
  return set.length ? (Object.fromEntries(set) as BurstEvery) : undefined
}

/** A rotation to work out Automatic ER from, and who plays it with what */
export interface EnergyPlay {
  database: ArtCharDatabase
  teamId: string
  gender: GenderKey
  members: TeamOptMember[]
  names: RotationMember[]
  team: SimTeam
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

/** How Automatic ER plays it: a few times round, the last two counted, with what is left to chance sampled */
export const energyPlay = (
  play: EnergyPlay,
  burstEvery?: Partial<Record<CharacterKey, number>>
) => ({
  ...play,
  openerWarning: (warning: string) => warning,
  repeats: KQM_REPEATS,
  keep: 'last2' as const,
  samples: 32,
  burstEvery,
  sacrificial: false,
})
