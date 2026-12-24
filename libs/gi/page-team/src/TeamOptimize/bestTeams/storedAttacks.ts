// juanlab: find the best teams, the attacks Team optimize keeps of a played team
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { TEAM_OPT_MAX_ATTACKS } from '@genshin-optimizer/gi/db'

const gearKeys: ReadonlySet<string> = new Set([
  ...allArtifactSetKeys,
  ...allWeaponKeys,
])

/**
 * About how many attacks a member has once its team is saved. A run's are apart by the effects of
 * every weapon and set it tried on the TC members; the team, on the gear chosen, has as one those
 * that differ only by the others. An estimate: the team is played again to be saved (44 counted here
 * for a member that then had 48)
 */
export function storedAttacks(
  { played, builds }: Pick<KqmResult, 'played' | 'builds'>,
  member: CharacterKey
): number {
  const attacks = played?.attacks[member] ?? []
  const tried = (ref: unknown) => {
    const { owner, path } = (ref ?? {}) as {
      owner?: CharacterKey
      path?: string[]
    }
    const build = owner && builds[owner]
    const item = path?.[0]
    return (
      !!build &&
      !!item &&
      gearKeys.has(item) &&
      item !== build.weapon.key &&
      !(item in build.sets)
    )
  }
  return new Set(
    attacks.map(({ hits: _, ...attack }) =>
      JSON.stringify(attack, (_key, value) =>
        Array.isArray(value) ? value.filter((ref) => !tried(ref)) : value
      )
    )
  ).size
}

/** How far under the count the estimate may be */
const ESTIMATE_MARGIN = 0.1

/** Whether Team optimize is expected to drop some of a member's attacks (`TEAM_OPT_MAX_ATTACKS`) */
export function mayLoseAttacks(
  result: Parameters<typeof storedAttacks>[0],
  member: CharacterKey
): boolean {
  const most = TEAM_OPT_MAX_ATTACKS * (1 - ESTIMATE_MARGIN)
  // (counted only past it: the estimate is never more than the run's own)
  return (
    (result.played?.attacks[member]?.length ?? 0) > most &&
    storedAttacks(result, member) > most
  )
}
