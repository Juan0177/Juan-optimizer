import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { shardWaits } from './gcsimShards'
import type { ParsedRotation, RotationAction, RotationStep } from './parse'
import { simulateRotation } from './simulate'

/** Who gcsim has another name or setting for an action of, by the form they are in as it is played */
const FORMS = new Set<CharacterKey>(['Mavuika', 'Tartaglia'])

const flat = (steps: readonly RotationStep[] = []) =>
  steps.flatMap((s) => s.actions)

/**
 * What a gcsim script needs to know of how a rotation plays: the written actions after which an
 * Archaic Petra wearer (`petra`) waits for a shard, and the version of its kit each one plays (a
 * stance's) if it is the same in every rotation. Nothing is played when no member asks for either.
 */
export function playedForGcsim(
  rotation: ParsedRotation,
  members: readonly CharacterKey[],
  petra: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
) {
  const shardAfter = new Set<RotationAction>()
  const forms = new Map<RotationAction, string>()
  if (!petra.length && !members.some((k) => FORMS.has(k)))
    return { shardAfter, forms }
  const { actions } = simulateRotation({
    rotation,
    members: [...members],
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations,
    gear: Object.fromEntries(
      petra.map((k) => [k, { sets: { ArchaicPetra: 4 } }])
    ),
    repeats: 4,
    keep: 'all',
  })
  const loop = flat(rotation.steps)
  const opener = flat(rotation.opener)
  const waits = shardWaits(actions)
  for (const i of waits.loop) shardAfter.add(loop[i])
  for (const i of waits.opener) shardAfter.add(opener[i])
  const varies = new Set<RotationAction>()
  for (const { characterKey, index, openerIndex, variant } of actions) {
    if (!FORMS.has(characterKey)) continue
    const a =
      openerIndex !== undefined
        ? opener[openerIndex]
        : index !== undefined
          ? loop[index]
          : undefined
    if (!a) continue
    const form = variant?.key ?? ''
    if ((forms.get(a) ?? form) !== form) varies.add(a)
    forms.set(a, form)
  }
  for (const a of varies) forms.delete(a)
  return { shardAfter, forms }
}
