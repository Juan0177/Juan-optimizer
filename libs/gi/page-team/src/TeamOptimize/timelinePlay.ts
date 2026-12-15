import type {
  TeamDataOverrides,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'

/**
 * A tab's written rotation as its timeline plays it, the enemy's auras recorded (an attack's window
 * says which were on when it hit). KQM's with the shown result's builds (`overrides`), as its run
 * plays them: their stats and talents, and the CRIT its Favonius holders trigger on in the Energy
 * replay, never the members' own. Team optimize's with the members' own.
 */
export function timelinePlay({
  overrides,
  ...options
}: Omit<
  WrittenOptions,
  'auraTimeline' | 'openerWarning' | 'calculation' | 'current' | 'calculate'
> & {
  overrides?: TeamDataOverrides
}) {
  return {
    ...options,
    auraTimeline: true,
    openerWarning: (warning: string) => warning,
    ...(options.kqm &&
      overrides && { calculation: overrides, buildConditionals: overrides }),
  }
}
