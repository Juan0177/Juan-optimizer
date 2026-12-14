import type { CritContextReader } from '@genshin-optimizer/engine/energy'
import { GEAR_KEYS } from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from './data'

export function buildConditionals(
  overrides: TeamDataOverrides,
  own: CritContextReader['current']
): CritContextReader['current'] {
  return (owner, path) => {
    const [item, key] = path
    if (owner === 'team') {
      const switches = overrides.teamConditional as
        | Record<string, Record<string, string>>
        | undefined
      return switches ? switches[item]?.[key] || undefined : own(owner, path)
    }
    const value = overrides.conditionalOverrides?.[owner]?.[item]?.[key]
    if (value !== undefined) return value || undefined
    if (
      overrides.ownKit !== false &&
      !(overrides.ownBuild === false && GEAR_KEYS.has(item))
    ) {
      const setting = own(owner, path)
      if (setting !== undefined) return setting
    }
    const rules = overrides.extraConditionals?.[owner] as
      | Record<string, Record<string, string>>
      | undefined
    return rules?.[item]?.[key]
  }
}
