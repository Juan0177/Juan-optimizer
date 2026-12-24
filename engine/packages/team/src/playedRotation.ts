import { rotationAttacks } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { AssumedRotation } from './assumedRotation'
import { buffRefKey } from './members'
import { playedBuffs } from './rotationBuffs'
import type { WrittenRotation } from './writtenRotation'
import { perRotation } from './writtenRotation'

/**
 * A play of a team's rotation as Team optimize keeps it, per rotation: the attacks list the buffs
 * it times wherever they are on, whatever the members' switches for them say. Undefined for one
 * that did not play.
 */
export function playedRotation(
  result: WrittenRotation,
  members: readonly CharacterKey[]
): Required<AssumedRotation> | undefined {
  const { own } = result
  const sim = result.counted?.sim ?? result.sim
  if (!sim || !own) return undefined
  const rotationBuffs = playedBuffs(sim).filter(
    ({ owner }) => owner === 'team' || members.includes(owner)
  )
  const timed = new Set(rotationBuffs.map(buffRefKey))
  // (the play's own attacks leave out what a switch has on already)
  const attacks = rotationBuffs.some(({ owner, path }) => own(owner, path))
    ? perRotation(
        rotationAttacks(
          sim,
          (owner, path) =>
            timed.has(buffRefKey({ owner, path }))
              ? undefined
              : own(owner, path),
          [],
          undefined,
          result.explicitGear
        ),
        result.counted?.rotations ?? 1
      )
    : result.attacks
  return { attacks, rotationBuffs }
}
