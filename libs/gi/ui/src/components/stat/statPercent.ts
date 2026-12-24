import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { statName } from '../../util/statName'

const showPercentKeys = ['hp_', 'def_', 'atk_'] as const
// Special consideration for artifact stats, only display percentage for hp_, atk_ and def_ to distinguish between flat stats.
export function statPercent(statkey: MainStatKey | SubstatKey) {
  return showPercentKeys.includes(statkey as (typeof showPercentKeys)[number])
    ? '%'
    : ''
}

/** A piece's stat by name, HP%, ATK% and DEF% told from the flat ones */
export const statLabel = (key: MainStatKey | SubstatKey) =>
  `${statName(key)}${statPercent(key)}`
