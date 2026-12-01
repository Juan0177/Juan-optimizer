import { objKeyMap } from '@genshin-optimizer/common/util'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactRarityKeys,
  allSubstatKeys,
  artSubstatRollData,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact, ISubstat } from '@genshin-optimizer/gi/schema'
import {
  getMainStatDisplayValue,
  getRollsRemaining,
  getSubstatRolls,
  getSubstatValue,
} from './artifact'

const maxSubstatRollEfficiency = objKeyMap(allArtifactRarityKeys, (rarity) =>
  Math.max(
    ...allSubstatKeys.map(
      (substat) => getSubstatValue(substat, rarity) / getSubstatValue(substat)
    )
  )
)

export interface ArtifactMeta {
  mainStatVal: number
  substats: SubstatMeta[]
  unactivatedSubstats: SubstatMeta[]
}

export interface SubstatMeta {
  rolls: number[]
  efficiency: number
  accurateValue: number
}

const defSubMeta = () => ({
  rolls: [],
  efficiency: 0,
  accurateValue: 0,
})
/**
 * Generate meta data for artifacts, and also output some errors during meta generation
 * @param flex
 * @param id
 * @returns
 */
export function getArtifactMeta(flex: IArtifact): {
  artifactMeta: ArtifactMeta
  errors: string[]
} {
  const { rarity, mainStatKey, level, totalRolls } = flex
  const mainStatVal = getMainStatDisplayValue(mainStatKey, rarity, level)

  const errors: string[] = []

  const allPossibleRolls: { index: number; substatRolls: number[][] }[] = []
  let totalUnambiguousRolls = 0

  const getSubstatEffRoll = (substats: ISubstat[] | undefined) => {
    return substats?.map((substat, index): SubstatMeta => {
      const { key, value } = substat
      if (!key || !value) return defSubMeta()
      const max5Value = getSubstatValue(key)
      let efficiency = value / max5Value

      const possibleRolls = getSubstatRolls(key, value, rarity)

      if (possibleRolls.length) {
        // Valid Substat
        const possibleLengths = new Set(
          possibleRolls.map((roll) => roll.length)
        )

        if (possibleLengths.size !== 1) {
          // Ambiguous Rolls
          allPossibleRolls.push({ index, substatRolls: possibleRolls })
        } else {
          // Unambiguous Rolls
          totalUnambiguousRolls += possibleRolls[0].length
        }

        const rolls = possibleRolls.reduce((best, current) =>
          best.length < current.length ? best : current
        )
        const accurateValue = rolls.reduce((a, b) => a + b, 0)
        efficiency = accurateValue / max5Value
        return {
          rolls,
          efficiency,
          accurateValue,
        }
      } else {
        // Invalid Substat
        errors.push(`Invalid substat ${substat.key}`)
        return defSubMeta()
      }
    })
  }

  const substats = getSubstatEffRoll(flex.substats) ?? []
  const unactivatedSubstats = getSubstatEffRoll(flex.unactivatedSubstats) ?? []

  const validated = {
    mainStatVal,
    substats,
    unactivatedSubstats,
  }

  if (errors.length) return { artifactMeta: validated, errors }

  const { low, high } = artSubstatRollData[rarity],
    lowerBound = low + Math.floor(level / 4),
    upperBound = high + Math.floor(level / 4)

  let highestScore = Number.NEGATIVE_INFINITY // -Max(substats.rolls[i].length) over ambiguous rolls
  const tryAllSubstats = (
    rolls: { index: number; roll: number[] }[],
    currentScore: number,
    total: number
  ) => {
    if (rolls.length === allPossibleRolls.length) {
      const [searchLower, searchUpper] =
        totalRolls !== undefined
          ? [totalRolls, totalRolls]
          : [lowerBound, upperBound]

      if (
        total <= searchUpper &&
        total >= searchLower &&
        highestScore < currentScore
      ) {
        highestScore = currentScore
        for (const { index, roll } of rolls) {
          const key = flex.substats[index].key as SubstatKey
          const accurateValue = roll.reduce((a, b) => a + b, 0)
          substats[index].rolls = roll
          substats[index].accurateValue = accurateValue
          substats[index].efficiency = accurateValue / getSubstatValue(key)
        }
      }

      return
    }

    const { index, substatRolls } = allPossibleRolls[rolls.length]
    for (const roll of substatRolls) {
      rolls.push({ index, roll })
      const newScore = Math.min(currentScore, -roll.length)
      if (newScore >= highestScore)
        // Scores won't get better, so we can skip.
        tryAllSubstats(rolls, newScore, total + roll.length)
      rolls.pop()
    }
  }

  tryAllSubstats([], Number.POSITIVE_INFINITY, totalUnambiguousRolls)

  const artifactRolls = substats.reduce(
    (accu, { rolls }) => accu + rolls.length,
    0
  )

  if (artifactRolls > upperBound)
    errors.push(
      `${rarity}-star artifact (level ${level}) should have no more than ${upperBound} rolls. It currently has ${artifactRolls} rolls.`
    )
  else if (artifactRolls < lowerBound)
    errors.push(
      `${rarity}-star artifact (level ${level}) should have at least ${lowerBound} rolls. It currently has ${artifactRolls} rolls.`
    )

  if (substats.length < 4 || flex.substats.some(({ key }) => !key)) {
    const index = substats.findIndex(
      (substat) => (substat.rolls?.length ?? 0) > 1
    )
    if (index !== -1)
      errors.push(
        `Substat ${flex.substats[index].key} has > 1 roll, but not all substats are unlocked.`
      )
  }

  return { artifactMeta: validated, errors }
}

/**
 * Computes the current and maximum possible substat efficiency ("Roll Value")
 * of an artifact, relative to the given `filter` of useful substat keys.
 *
 * `currentEfficiency` sums the efficiency of the substats that already match
 * the filter. `maxEfficiency` additionally counts the remaining upgrades as
 * if they all roll into matched (or unlockable, filter-matched) slots. An
 * unactivated substat is only counted when its key is selected by the filter.
 */
export function getArtifactEfficiency(
  artifact: IArtifact,
  filter: Set<SubstatKey> = new Set(allSubstatKeys)
): { currentEfficiency: number; maxEfficiency: number } {
  const { substats, rarity, level, unactivatedSubstats } = artifact
  const { artifactMeta } = getArtifactMeta(artifact)
  // Relative to max star, so comparison between different * makes sense.
  const currentEfficiency = artifact.substats.reduce(
    (sum, { key }, i) =>
      key && filter.has(key)
        ? sum + (artifactMeta.substats[i]?.efficiency ?? 0)
        : sum,
    0
  )

  const rollsRemaining = getRollsRemaining(level, rarity)
  // An unactivated substat (the dimmed 4th line of an artifact below +4) is
  // stored outside of `substats`, but it still occupies the fourth substat
  // slot: the slot is not empty, since the line already has a known key and
  // can never be unlocked into a different stat.
  const hasUnactivatedSubstat = !!unactivatedSubstats?.some(({ key }) => key)
  const emptySlotCount = Math.max(
    0,
    substats.filter((s) => !s.key).length - (hasUnactivatedSubstat ? 1 : 0)
  )

  const matchedUnactivatedSubstat =
    hasUnactivatedSubstat &&
    unactivatedSubstats!.some(({ key }) => key && filter.has(key))
      ? 1
      : 0
  const matchedSlotCount =
    substats.filter((s) => s.key && filter.has(s.key)).length +
    matchedUnactivatedSubstat
  const unusedFilterCount =
    filter.size -
    matchedSlotCount -
    ((filter as Set<string>).has(artifact.mainStatKey) ? 1 : 0)
  const unactivatedSubstatRoll =
    unactivatedSubstats?.filter((s) => s.key).length ?? 0

  let maxEfficiency = currentEfficiency
  // The value of the unactivated substat only counts towards max efficiency
  // when its stat is selected by the filter.
  const unactivatedSubstatKey = unactivatedSubstats?.find(({ key }) => key)?.key
  if (unactivatedSubstatKey && filter.has(unactivatedSubstatKey))
    maxEfficiency += artifactMeta.unactivatedSubstats[0]?.efficiency ?? 0
  const maxRollEff = maxSubstatRollEfficiency[rarity]
  // Rolls into good empty slots, assuming max-level artifacts have no empty slots
  maxEfficiency += maxRollEff * Math.min(emptySlotCount, unusedFilterCount)
  // Rolls into an existing good slot
  if (matchedSlotCount || (emptySlotCount && unusedFilterCount))
    maxEfficiency +=
      maxRollEff * (rollsRemaining - emptySlotCount - unactivatedSubstatRoll)

  return { currentEfficiency, maxEfficiency }
}
