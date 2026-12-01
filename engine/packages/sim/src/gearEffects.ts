import {
  allArtifactSetKeys,
  allWeaponKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { actionEffects, beforeActionEffects } from './gear/actionEffects'
import { endEffects } from './gear/endEffects'
import { gearState } from './gear/gearState'
import {
  anyHitEffects,
  damageEffects,
  healEffects,
  markerEffects,
  reactionDamageEffects,
  reactionEffects,
} from './gear/hitEffects'
import { shieldedAt, swapEffects, takeShards } from './gear/swapEffects'
import type { RotationAction } from './parse'
import { isSacrificialWeapon } from './sacrificial'
import type { NormalStateStart, SimContext, SimGear, SimHit } from './types'
import { WEAPON_MODULES } from './weapons'

export const GEAR_KEYS = new Set<string>([
  ...allWeaponKeys,
  ...allArtifactSetKeys,
])

// Timed-only effects run for every candidate. Custom effects can inspect what is worn,
// and damage procs only run for the equipped weapon.
const equippedWeaponEffects = new Set(
  WEAPON_MODULES.filter((module) => module.custom || module.procs?.length).map(
    (module) => module.weapon
  )
)

/** The equipped identity that can change a rotation with a fixed list of candidates. */
export function rotationWeaponKey(gear?: SimGear) {
  const weapon = gear?.weapon
  const equippedMatters =
    weapon &&
    (!gear?.candidates?.weapons?.includes(weapon) ||
      equippedWeaponEffects.has(weapon) ||
      weapon === 'PrototypeAmber' ||
      isSacrificialWeapon(weapon))
  // Candidate passives may read the equipped refinement even when they only create buff windows.
  return [equippedMatters ? weapon : undefined, gear?.refinement ?? 1] as const
}

export interface GearEffects {
  /** Every hit and reaction marker that lands, in time order */
  onHit(ctx: SimContext, hit: SimHit): void
  /**
   * A member is about to act, before its action's hits are queued: the weapon modules' action
   * triggers (kqmsim emits OnSkill/OnBurst before the ability), so hits that take their stats at
   * the cast count them
   */
  beforeAction(
    ctx: SimContext,
    actor: CharacterKey,
    action: RotationAction
  ): void
  /** A member acts */
  onAction(
    ctx: SimContext,
    actor: CharacterKey,
    action: RotationAction,
    /** A Normal Attack string's individual Normals (their offsets from the action's start) */
    normalStarts?: readonly NormalStateStart[]
  ): void
  /** The member on the field changes */
  onSwap(
    t: number,
    from: CharacterKey,
    to: CharacterKey,
    ctx?: SimContext
  ): void
  /** The run ends at `t` (open windows close) */
  end(t: number): void
  /** Whether `k` is protected by a shield at `t` (a party shield while on the field, or its own) */
  shieldedAt(k: CharacterKey, t: number): boolean
  /**
   * The Crystallize shards there now that can be picked up when they arrive `arrive` frames from
   * now (Navia's Skill pulls them): picked up then, with their shield; how many
   */
  takeShards(ctx: SimContext, who: CharacterKey, arrive: number): number
}

export function gearEffects(
  params: Parameters<typeof gearState>[0]
): GearEffects {
  const g = gearState(params)
  return {
    onHit(ctx, hit) {
      g.weapons.onHit(ctx, hit)
      if (hit.path[0] === '_marker' && hit.path[1] === 'shield') {
        g.shieldCreated(ctx, hit)
        return
      }
      anyHitEffects(g, ctx, hit)
      if (hit.path[0] === '_heal') {
        healEffects(g, ctx, hit)
        return
      }
      if (hit.path[0] === '_reaction') {
        reactionEffects(g, ctx, hit)
        return
      }
      if (hit.path[0] === 'reaction') {
        reactionDamageEffects(g, ctx, hit)
        return
      }
      markerEffects(g, ctx, hit)
      if (hit.path[0].startsWith('_')) return
      damageEffects(g, ctx, hit)
    },
    beforeAction: (ctx, actor, action) =>
      beforeActionEffects(g, ctx, actor, action),
    onAction: (ctx, actor, action, normalStarts) =>
      actionEffects(g, ctx, actor, action, normalStarts),
    onSwap: (t, from, to, ctx) => swapEffects(g, t, from, to, ctx),
    end: (t) => endEffects(g, t),
    shieldedAt: (k, t) => shieldedAt(g, k, t),
    takeShards: (ctx, who, arrive) => takeShards(g, ctx, who, arrive),
  }
}
