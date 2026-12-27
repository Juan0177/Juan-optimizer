import { syncEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { BurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import {
  setBurstCadences,
  withScenarioBurstEvery,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { kqmBurstEvery, teamBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'

type Tab = 'kqm' | 'team'

const calculatorOf = (tab: Tab, teamOpt: TeamOpt) =>
  tab === 'kqm' ? teamOpt.kqm?.energyCalculator : teamOpt.energyCalculator

/** A tab's settings on Automatic ER, with this calculator */
function withCalculator(
  tab: Tab,
  teamOpt: TeamOpt,
  energyCalculator: TeamOptEnergyCalculator | undefined
): TeamOpt {
  const own = { energySource: 'calculator' as const, energyCalculator }
  return tab === 'kqm'
    ? { ...teamOpt, kqm: { ...(teamOpt.kqm ?? defaultTeamOptKqm), ...own } }
    : { ...teamOpt, ...own }
}

/** Whether a tab's Energy Recharge requirements are typed in, not worked out from its rotation */
export const isManualEr = (tab: Tab, teamOpt: TeamOpt) =>
  (tab === 'kqm' ? teamOpt.kqm?.energySource : teamOpt.energySource) ===
  'manual'

/**
 * A tab's settings on Automatic ER with Bursts used as often as this (`BurstPlan.burstEvery`; the
 * others as they are set): what a Burst plan's builds are found with
 */
export function withBurstEvery(
  tab: Tab,
  teamOpt: TeamOpt,
  members: readonly CharacterKey[],
  burstEvery: BurstEvery = {}
): TeamOpt {
  const calculator = calculatorOf(tab, teamOpt)
  return withCalculator(
    tab,
    teamOpt,
    Object.keys(burstEvery).length
      ? withScenarioBurstEvery(
          syncEnergyCalculator(
            members,
            calculator,
            teamOpt.rotationTime,
            teamOpt.onField
          ),
          burstEvery,
          false
        )
      : calculator
  )
}

/** The Burst cadences set by hand in a tab's settings */
export const setBurstsOf = (tab: Tab, teamOpt: TeamOpt): BurstEvery =>
  setBurstCadences(calculatorOf(tab, teamOpt))

/** How often each member's Burst is played with the settings of a run on Automatic ER */
export const playedBurstsOf = (tab: Tab, teamOpt: TeamOpt): BurstEvery =>
  (tab === 'kqm' ? kqmBurstEvery(teamOpt.kqm) : teamBurstEvery(teamOpt)) ?? {}

/** A tab's settings as every Burst plan has them: on Automatic ER, no Burst set by hand */
export function withoutBursts(tab: Tab, teamOpt: TeamOpt): TeamOpt {
  const calculator = calculatorOf(tab, teamOpt)
  const members =
    calculator &&
    Object.fromEntries(
      Object.entries(calculator.members).map(([k, member]) => {
        const edited = member.edited?.filter((field) => field !== 'burstEvery')
        return [k, { ...member, edited: edited?.length ? edited : undefined }]
      })
    )
  const own = withCalculator(
    tab,
    teamOpt,
    calculator && { ...calculator, members: members ?? {} }
  )
  return tab === 'team' ? { ...own, energyRotation: undefined } : own
}
