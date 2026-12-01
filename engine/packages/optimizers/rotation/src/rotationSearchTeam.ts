import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
  SimGear,
} from '@genshin-optimizer/engine/sim'
import type {
  RunAttackState,
  TeamDataOverrides,
} from '@genshin-optimizer/engine/team'
import { simTeamOf, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { RotationSearchSetup } from './rotationSearchScore'

/**
 * A Team optimize rotation search's setup: the tab's own saved opener, timing and frame data, and
 * a team build (its artifacts and weapons as team data, `overrides`, and as the simulation sees
 * them, `gear`) counted as the tab counts the rotation: played with the members' own gear and
 * stats (as "Use this rotation" plays it), its damage with the build, the run's states on every
 * attack
 */
export function teamRotationSearchSetup(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  names: RotationMember[],
  teamOpt: TeamOpt,
  overrides: TeamDataOverrides,
  gear: Partial<Record<CharacterKey, SimGear>>,
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  },
  attackStates?: readonly RunAttackState[]
): RotationSearchSetup {
  const own = simTeamOf(teamOptMembers(database, teamId), database)
  return {
    play: 'team',
    teamId,
    gender,
    names,
    teamOpt,
    ...saved,
    constellations: own.constellations,
    gear,
    overrides,
    ...(attackStates?.length ? { attackStates: [...attackStates] } : {}),
    // (the build's sets and weapons as candidates: their effects timed as the run timed them)
    sim: {
      gear: Object.fromEntries(
        own.members.map((k) => [
          k,
          {
            ...own.gear[k],
            candidates: {
              sets: Object.keys(gear[k]?.sets ?? {}),
              weapons: gear[k]?.weapon ? [gear[k]!.weapon!] : [],
            },
          },
        ])
      ),
      overrides: {},
    },
  }
}
