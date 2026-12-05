import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { lastRotation } from '@genshin-optimizer/engine/sim'
import type { FightApplications } from '@genshin-optimizer/engine/team'
import { applicationsOf } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  ElementWithPhyKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'

/** How a played rotation spends its time and damage, member by member: what a search reads to choose its moves */
export interface RotationProfile {
  /** Seconds each member is on the field a rotation */
  field: Partial<Record<CharacterKey, number>>
  /** Each member's share of the team's damage (0–1) */
  damage: Partial<Record<CharacterKey, number>>
  /** Each member's Bursts: the seconds they take a rotation and their share of the team's damage */
  bursts: Partial<Record<CharacterKey, { seconds: number; damage: number }>>
  /** The longest buff or state each member's actions give, seconds (shorter than a rotation) */
  buffs: Partial<Record<CharacterKey, number>>
  /** Who catches each member's Skill particles: each catcher's share (%) */
  catches: Partial<Record<CharacterKey, Partial<Record<CharacterKey, number>>>>
  /** Played for a fight: the share of the team's damage each element deals (0–1) */
  elements?: Partial<Record<ElementWithPhyKey, number>>
  /** Played for a fight: what its last rotation does to the enemy (`applicationsOf`) */
  applications?: FightApplications
}

/**
 * The share of the team's damage each element deals: each attack's damage (`byAttack`, in the
 * order of `attacks`) by the element of its hits in the play
 */
function elementShares(
  sim: SimulationResult,
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  byAttack: Partial<Record<CharacterKey, number[]>>,
  total: number
) {
  const elementOf = new Map<string, ElementWithPhyKey>()
  for (const hit of sim.hits) {
    const key = `${hit.characterKey}|${hit.path.join('.')}`
    if (!elementOf.has(key)) elementOf.set(key, hit.element)
  }
  const out: Partial<Record<ElementWithPhyKey, number>> = {}
  if (!(total > 0)) return out
  for (const [key, list] of Object.entries(attacks) as [
    CharacterKey,
    TeamOptAttack[],
  ][])
    list.forEach((attack, i) => {
      const element = elementOf.get(`${key}|${attack.path.join('.')}`)
      const damage = byAttack[key]?.[i] ?? 0
      if (element && damage > 0)
        out[element] = (out[element] ?? 0) + damage / total
    })
  return out
}

/**
 * A played rotation's profile: from its counted play (`rotations` of them), its field time, its
 * damage by member, talent and attack (`rotationDamage`'s, of `attacks`) and its Energy as the
 * calculator reads it; for a fight (`fight`), its damage by element and what it does to the enemy
 */
export function rotationProfile(
  sim: SimulationResult,
  rotations: number,
  field: Partial<Record<CharacterKey, number>>,
  damage: {
    total: number
    members: Partial<Record<CharacterKey, number>>
    talents: Partial<Record<CharacterKey, Record<string, number>>>
    attacks: Partial<Record<CharacterKey, number[]>>
  },
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  energy: RotationEnergy | undefined,
  fight = false
): RotationProfile {
  const per = Math.max(1, rotations)
  const share = (n: number | undefined) =>
    damage.total > 0 ? (n ?? 0) / damage.total : 0
  const bursts: RotationProfile['bursts'] = {}
  for (const action of sim.actions) {
    if (!action.frameKey?.startsWith('burst')) continue
    const own = (bursts[action.characterKey] ??= {
      seconds: 0,
      damage: share(damage.talents[action.characterKey]?.['burst']),
    })
    own.seconds += action.frames / 60 / per
  }
  const rotationFrames = sim.frames / per
  const buffs: RotationProfile['buffs'] = {}
  for (const window of sim.buffWindows) {
    const length = window.end - window.start
    if (window.owner === 'team' || window.offOnly || length >= rotationFrames)
      continue
    buffs[window.owner] = Math.max(buffs[window.owner] ?? 0, length / 60)
  }
  const catches: RotationProfile['catches'] = {}
  for (const [key, member] of Object.entries(energy?.members ?? {}) as [
    CharacterKey,
    NonNullable<RotationEnergy['members'][CharacterKey]>,
  ][]) {
    const shares =
      member.catchShares ??
      (member.catchBy ? { [member.catchBy]: 100 } : undefined)
    if (shares) catches[key] = shares
  }
  const last = fight ? lastRotation(sim) : undefined
  return {
    field,
    damage: Object.fromEntries(
      Object.entries(damage.members).map(([k, n]) => [k, share(n)])
    ),
    bursts,
    buffs,
    catches,
    ...(last && {
      elements: elementShares(sim, attacks, damage.attacks, damage.total),
      applications: applicationsOf(last.hits, last.frames, last.start, last),
    }),
  }
}
