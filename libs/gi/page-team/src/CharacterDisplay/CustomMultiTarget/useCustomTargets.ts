import type {
  ArtCharDatabase,
  CustomMultiTarget,
} from '@genshin-optimizer/gi/db'
import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useContext } from 'react'

/** An optimization target, once the custom target at `removed` is gone: it is chosen by position */
export function targetWithout(
  target: string[] | undefined,
  removed: number
): string[] | undefined {
  if (target?.[0] !== 'custom') return target
  const at = Number(target[1])
  if (at === removed) return undefined
  return at > removed ? ['custom', `${at - 1}`] : target
}

/** `list` with `item` put in at `index` */
export const withAt = <T>(list: readonly T[], index: number, item: T): T[] => [
  ...list.slice(0, index),
  item,
  ...list.slice(index),
]

/** An optimization target, once there is a custom target at `added` */
export function targetWith(
  target: string[] | undefined,
  added: number
): string[] | undefined {
  if (target?.[0] !== 'custom' || Number(target[1]) < added) return target
  return ['custom', `${Number(target[1]) + 1}`]
}

/**
 * Removes a loadout's custom target; the ones after it move up a place, and the loadout's chosen
 * target with them. Returns what puts it back.
 */
export function removeCustomTarget(
  database: ArtCharDatabase,
  teamCharId: string,
  index: number
) {
  const { customMultiTargets, optConfigId } =
    database.teamChars.get(teamCharId)!
  const removed = customMultiTargets[index]
  const chosen = database.optConfigs.get(optConfigId)?.optimizationTarget
  const left = targetWithout(chosen, index)
  database.optConfigs.set(optConfigId, { optimizationTarget: left })
  database.teamChars.set(teamCharId, {
    customMultiTargets: customMultiTargets.filter((_, i) => i !== index),
  })
  return () => {
    database.teamChars.set(teamCharId, ({ customMultiTargets }) => ({
      customMultiTargets: withAt(customMultiTargets, index, removed),
    }))
    database.optConfigs.set(optConfigId, ({ optimizationTarget }) => ({
      optimizationTarget:
        // (it was the chosen one, and none has been chosen since)
        chosen && !left && !optimizationTarget
          ? chosen
          : targetWith(optimizationTarget, index),
    }))
  }
}

/**
 * The open member's custom targets. New ones go last: a chosen target is stored by its position.
 * A change is made to the list as it then is (an Undo can come after another change).
 */
export function useCustomTargets() {
  const database = useDatabase()
  const {
    teamCharId,
    teamChar: { customMultiTargets: targets },
  } = useContext(TeamCharacterContext)
  const setAll = (
    changed: (targets: readonly CustomMultiTarget[]) => CustomMultiTarget[]
  ) =>
    database.teamChars.set(teamCharId, ({ customMultiTargets }) => ({
      customMultiTargets: changed(customMultiTargets),
    }))
  return {
    targets,
    add: (target: CustomMultiTarget) => setAll((all) => [...all, target]),
    change: (
      index: number,
      changed: (target: CustomMultiTarget) => CustomMultiTarget
    ) => setAll((all) => all.map((t, i) => (i === index ? changed(t) : t))),
    remove: (index: number) => removeCustomTarget(database, teamCharId, index),
  }
}
