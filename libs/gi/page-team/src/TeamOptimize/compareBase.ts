import type {
  KqmBuild,
  KqmOption,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmDefaultExcludedWeapons,
  kqmRefinement,
  kqmSetsId,
} from '@genshin-optimizer/engine/optimizers/kqm'

export type ComparedKind = 'weapons' | 'sets'

/** What tells a comparison's options apart: the weapon at its refinement, or the sets */
export const optionId = (
  kind: ComparedKind,
  { weapon, sets }: Pick<KqmBuild, 'weapon' | 'sets'>
) =>
  kind === 'weapons' ? `${weapon.key} R${weapon.refinement}` : kqmSetsId(sets)

/**
 * The option the others are measured against (the 100%) until another is picked. Of the weapons:
 * the best of KQM's default list (forged, event, Battle Pass, fishing, quest and standard-wish 4★
 * weapons) at its default refinement (Battle Pass R1, never an R5 ticked too), one meeting the
 * Energy Recharge target if any does. Of the sets, or with none of those weapons ranked: the run's
 * pick; the best one when that is not ranked either.
 */
export function usualBase(
  kind: ComparedKind,
  options: readonly KqmOption[],
  own: Pick<KqmBuild, 'weapon' | 'sets'>
): string | undefined {
  const best = (pool: readonly KqmOption[]) =>
    pool.reduce<KqmOption | undefined>(
      (a, o) => (!a || o.total > a.total ? o : a),
      undefined
    )
  const off = new Set<string>(kqmDefaultExcludedWeapons())
  const listed =
    kind === 'weapons'
      ? options.filter(
          ({ weapon: { key, refinement } }) =>
            !off.has(key) && refinement === kqmRefinement(key)
        )
      : []
  const ownId = optionId(kind, own)
  const base =
    best(listed.filter((o) => !o.unmet)) ??
    best(listed) ??
    options.find((o) => optionId(kind, o) === ownId) ??
    best(options)
  return base && optionId(kind, base)
}
