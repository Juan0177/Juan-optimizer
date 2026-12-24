// juanlab: find the best teams, the attacks Team optimize keeps of a played team
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'

const gearKeys: ReadonlySet<string> = new Set([
  ...allArtifactSetKeys,
  ...allWeaponKeys,
])

/**
 * How many attacks a member has once its team is saved. A run's are apart by the effects of every
 * weapon and set it tried on the TC members; the team, on the gear chosen, has as one those that
 * differ only by the others (1,070 of a Chasca team's are 165)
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
  const kept = new Set<string>()
  let same = 0
  for (const { hits: _, ...attack } of attacks) {
    let without = false
    const key = JSON.stringify(attack, (_key, value) => {
      if (!Array.isArray(value)) return value
      const left = value.filter((ref) => !tried(ref))
      if (left.length !== value.length) without = true
      return left
    })
    if (!without) continue
    if (kept.has(key)) same++
    kept.add(key)
  }
  return attacks.length - same
}
