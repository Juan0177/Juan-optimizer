import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { everyNthBursts } from './everyNth'
import { cloudSkips } from './gcsimClouds'
import { shardWaits } from './gcsimShards'
import type { ParsedRotation, RotationAction, RotationStep } from './parse'
import { simulateRotation } from './simulate'

/** Who gcsim has another name or setting for an action of, by the form they are in as it is played */
const FORMS = new Set<CharacterKey>(['Fischl', 'Mavuika', 'Tartaglia'])
/** Fischl's Skill that recalls Oz: gcsim's `recast=1`, which summons him where he is not out */
const RECALL = 'recast'

const flat = (steps: readonly RotationStep[] = []) =>
  steps.flatMap((s) => s.actions)

/** The rotation where the Bursts used when ready come every other time, if it has any */
const sparing = (rotation: ParsedRotation) =>
  everyNthBursts(
    rotation,
    Object.fromEntries(
      rotation.steps.flatMap((s) =>
        s.actions.some((a) => a.kind === 'burst' && a.optional)
          ? [[s.characterKey, 2]]
          : []
      )
    )
  )

/**
 * What a gcsim script needs to know of how a rotation plays: the written actions after which an
 * Archaic Petra wearer (`petra`) waits for a shard, and the version of its kit each one plays (a
 * stance's) if it is the same in every rotation, and how often Mizuki's next cloud is tried again
 * while she is out of range (`skips`). Nothing is played when no member asks for any.
 */
export function playedForGcsim(
  rotation: ParsedRotation,
  members: readonly CharacterKey[],
  petra: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
) {
  const shardAfter = new Set<RotationAction>()
  const forms = new Map<RotationAction, string>()
  const skips = new Map<RotationAction, number>()
  const loop = flat(rotation.steps)
  const opener = flat(rotation.opener)
  if (
    !petra.length &&
    !members.some((k) => FORMS.has(k)) &&
    ![...loop, ...opener].some((a) => a.outOfRange)
  )
    return { shardAfter, forms, skips }
  const play = (rotation: ParsedRotation) =>
    simulateRotation({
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
  const sim = play(rotation)
  const { actions } = sim
  /** The written action a played one is */
  const written = ({
    index,
    openerIndex,
  }: {
    index?: number
    openerIndex?: number
  }) =>
    openerIndex !== undefined
      ? opener[openerIndex]
      : index !== undefined
        ? loop[index]
        : undefined
  for (const wait of sim.waits ?? []) {
    const a = wait.outOfRange && written(wait)
    if (a && !skips.has(a)) skips.set(a, cloudSkips(sim, wait))
  }
  const waits = shardWaits(actions)
  for (const i of waits.loop) shardAfter.add(loop[i])
  for (const i of waits.opener) shardAfter.add(opener[i])
  const varies = new Set<RotationAction>()
  const recalled = new Set<RotationAction>()
  for (const action of actions) {
    if (!FORMS.has(action.characterKey)) continue
    const a = written(action)
    if (!a) continue
    const form = action.variant?.key ?? ''
    if ((forms.get(a) ?? form) !== form) varies.add(a)
    if (form === RECALL) recalled.add(a)
    forms.set(a, form)
  }
  // (whether Oz is still out as she comes back depends on who had the Energy to Burst)
  const spared = members.includes('Fischl') && sparing(rotation)
  if (spared)
    for (const { index, variant } of play(spared.rotation).actions)
      if (index !== undefined && variant?.key === RECALL) {
        varies.add(loop[spared.index[index]])
        recalled.add(loop[spared.index[index]])
      }
  for (const a of varies)
    if (recalled.has(a)) forms.set(a, RECALL)
    else forms.delete(a)
  return { shardAfter, forms, skips }
}
