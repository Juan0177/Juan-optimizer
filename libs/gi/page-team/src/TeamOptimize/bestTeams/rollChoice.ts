/** juanlab: the roll selector's choice, as the KQM standard every TC build of a search is made with */
import type { KqmStandardKey } from '@genshin-optimizer/gi/consts'
import { kqmCustomRollRange } from '@genshin-optimizer/gi/consts'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  KQM_FIXED_ROLLS,
  KQM_ROLLS,
  kqmStandardId,
  kqmStandardOf,
  kqmTier,
} from '@genshin-optimizer/gi/solver'
import type { MainRolls } from './usefulRolls'

export type RollChoice =
  | { kind: 'main' }
  | { kind: 'standard'; key: KqmStandardKey }
  | { kind: 'custom'; rolls: number }

/** "Come il main" when the main is built; else the team's KQM standard (its named key, or Custom's number) */
export function defaultRollChoice(
  main: MainRolls | undefined,
  teamStandard: KqmStandard
): RollChoice {
  if (main) return { kind: 'main' }
  return typeof teamStandard === 'string'
    ? { kind: 'standard', key: teamStandard }
    : {
        kind: 'custom',
        // (Custom's own rolls may sum outside the range)
        rolls: Math.min(
          kqmCustomRollRange.max,
          Math.max(kqmCustomRollRange.min, standardRolls(teamStandard, 0))
        ),
      }
}

/** The standard every TC build of a search is made with: an input of the search */
export function rollChoiceStandard(
  choice: RollChoice,
  main: MainRolls | undefined
): KqmStandard {
  if (choice.kind === 'standard') return kqmStandardOf(choice.key)
  if (choice.kind === 'custom') return kqmStandardOf({ rolls: choice.rolls })
  if (!main) throw new Error('The main has no build of its own.')
  return kqmStandardOf({ rolls: main.rolls })
}

/** A standard's useful rolls: its tier's pieces summed; KQMS: 20 + 2 per useful substat of the main */
export function standardRolls(
  standard: KqmStandard,
  usefulStats: number
): number {
  const tier = kqmTier(standard)
  if (!tier) return KQM_ROLLS + KQM_FIXED_ROLLS * usefulStats
  // (Custom's own rolls: each substat's as set, on Top's pieces)
  if (tier.own)
    return Object.values(tier.own).reduce((sum, rolls) => sum + rolls, 0)
  const pieces = tier.pieces ?? Array.from({ length: 5 }, () => tier)
  return pieces.reduce((sum, { lines, ups }) => sum + lines + ups, 0)
}

export function exceedsMain(
  choice: RollChoice,
  main: MainRolls | undefined
): boolean {
  if (!main) return false
  const standard = rollChoiceStandard(choice, main)
  // (highest-value rolls, as Perfect's, are more than any count of the main's average ones)
  if (kqmTier(standard)?.highest) return true
  return standardRolls(standard, main.useful.length) > main.rolls
}

/** What stored results were made with: the choice and the standard it gave */
export const rollChoiceKey = (
  choice: RollChoice,
  main: MainRolls | undefined
): string => `${choice.kind}:${kqmStandardId(rollChoiceStandard(choice, main))}`
