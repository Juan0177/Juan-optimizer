import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { damageParts } from '@genshin-optimizer/engine/optimizers/team'
import { seenHits } from '@genshin-optimizer/engine/sim'
import {
  allArtifactSetKeys,
  allWeaponKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffOwner,
} from '@genshin-optimizer/gi/db'

/** Rows of a member's rotation: an attack, or the parts of one split by on-field member and buffs */
export type AttackGroup = { key: string; indices: number[] }

export const attackGroupKey = (attack: TeamOptAttack) =>
  [
    attack.path.join('.'),
    attack.reaction ?? '',
    attack.infusionAura ?? '',
    attack.element ?? '',
    attack.hitMode,
  ].join('|')

/**
 * The attacks grouped by what they are (path, reaction, infusion, the element a rotation played
 * them with, hit mode), in first-seen order
 */
export function groupAttacks(attacks: readonly TeamOptAttack[]): AttackGroup[] {
  const groups = new Map<string, number[]>()
  attacks.forEach((attack, i) => {
    const key = attackGroupKey(attack)
    const indices = groups.get(key)
    if (indices) indices.push(i)
    else groups.set(key, [i])
  })
  return [...groups].map(([key, indices]) => ({ key, indices }))
}

/** What a shared reaction's damage counts as, for its tooltips */
export const SHARED_CREDIT =
  'A reaction that several members share (Lunar-Crystallize, Lunar-Charged, Stellar Swirl) counts for each of them by how much their stats add to it, whoever triggers it.'

/** Hits per rotation over the attacks */
export const totalHits = (attacks: readonly TeamOptAttack[]) =>
  attacks.reduce((sum, { hits }) => sum + hits, 0)

/** What a list shows of its attacks' hits: those one sees, and the share of them that may hit twice */
export interface ShownHits {
  hits: number
  twice: number
}

/** `isLunarDomain`: Columbina's Lunar Domain is on where an attack does not say */
export function shownHits(
  attacks: readonly TeamOptAttack[],
  isLunarDomain = false
): ShownHits {
  const hits = attacks.reduce(
    (sum, attack) => sum + seenHits(attack, isLunarDomain),
    0
  )
  return { hits, twice: hits ? totalHits(attacks) / hits - 1 : 0 }
}

/** A shared reaction that teammates trigger, and what a member's stats add to it */
export interface SharedFromOthers {
  key: string
  attacks: TeamOptAttack[]
  triggers: CharacterKey[]
  damage: number
}

export function sharedFromOthers(
  evaluation: TeamOptEvaluation | undefined,
  attacks: TeamOpt['attacks'] | undefined,
  characterKey: CharacterKey
): SharedFromOthers[] {
  if (!evaluation) return []
  const groups = new Map<string, SharedFromOthers>()
  for (const { trigger, attack: i, damage } of damageParts(
    evaluation,
    characterKey
  )) {
    const attack =
      trigger === characterKey ? undefined : attacks?.[trigger]?.[i]
    if (!attack) continue
    const key = attackGroupKey(attack)
    const group = groups.get(key)
    if (group) {
      group.attacks.push(attack)
      group.damage += damage
      if (!group.triggers.includes(trigger)) group.triggers.push(trigger)
    } else
      groups.set(key, { key, attacks: [attack], triggers: [trigger], damage })
  }
  return [...groups.values()]
}

/** The weapon and the set pieces each member's build holds */
export type MemberGear = Partial<
  Record<
    CharacterKey,
    { weapon?: string; sets?: Partial<Record<string, number>> }
  >
>

/** Whether the giver of a buff holds the weapon or set it comes from (other buffs: yes) */
export function holdsItem(
  gear: MemberGear,
  owner: TeamOptBuffOwner,
  item: string
) {
  const build = owner === 'team' ? undefined : gear[owner]
  if (!build) return true
  if ((allWeaponKeys as readonly string[]).includes(item))
    return build.weapon === item
  if ((allArtifactSetKeys as readonly string[]).includes(item))
    return (build.sets?.[item] ?? 0) >= 2
  return true
}
