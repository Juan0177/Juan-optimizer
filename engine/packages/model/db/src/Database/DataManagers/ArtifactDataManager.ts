import { clamp, deepFreeze } from '@genshin-optimizer/common/util'
import type {
  ArtifactRarity,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  artMaxLevel,
  artSlotMainKeys,
  artSubstatRollData,
  charKeyToLocCharKey,
  officialSetKeyOf,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact, IGOOD, ISubstat } from '@genshin-optimizer/gi/good'
import { parseArtifact } from '@genshin-optimizer/gi/good'
import { coreStats } from '@genshin-optimizer/gi/stats'
import {
  getMainStatDisplayValue,
  getSubstatRange,
  getSubstatValue,
  substatRolls,
} from '@genshin-optimizer/gi/util'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO, ImportResult } from '../exim'
import { GearDataManager } from './GearDataManager'
import type { GeneratedBuild } from './GeneratedBuildListDataManager'
import { isSavedArtifact } from './savedItems'

export interface ICachedArtifact extends IArtifact {
  id: string
  mainStatVal: number
  substats: ICachedSubstat[]
  unactivatedSubstats: ICachedSubstat[] | undefined
}

export interface ICachedSubstat extends ISubstat {
  rolls: number[]
  efficiency: number
  accurateValue: number
}

const statMap = {
  hp: 'HP',
  hp_: 'HP',
  atk: 'ATK',
  atk_: 'ATK',
  def: 'DEF',
  def_: 'DEF',
  eleMas: 'Elemental Mastery',
  enerRech_: 'Energy Recharge',
  critRate_: 'Crit Rate',
  critDMG_: 'Crit DMG',
  heal_: 'Healing Bonus',
} as const

export class ArtifactDataManager extends GearDataManager<
  'artifacts',
  ICachedArtifact,
  IArtifact
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'artifacts')
    for (const key of this.database.storage.keys)
      if (key.startsWith('artifact_') && !this.open(key))
        this.database.storage.remove(key)
  }
  private open(key: string): boolean {
    const saved = this.getStorage(key)
    if (!isSavedArtifact(saved)) return this.set(key, {})
    const artifact = this.toCache(saved, key)!
    for (const line of artifact.substats) Object.freeze(line)
    Object.freeze(artifact.substats)
    deepFreeze(artifact.unactivatedSubstats, 3)
    this.hold(key, Object.freeze(artifact))
    return true
  }
  override validate(obj: unknown): IArtifact | undefined {
    return validateArtifact(obj)
  }
  override toCache(
    storageObj: IArtifact,
    id: string
  ): ICachedArtifact | undefined {
    // Generate cache fields
    const newArt = cachedArtifact(storageObj, id).artifact

    // Check relations and update equipment
    const oldArt = super.get(id)
    let oldLocation = oldArt?.location
    if (oldArt && oldArt.slotKey !== newArt.slotKey) {
      // (in another slot now: what is worn there can't take its place)
      this.takeOff(oldArt)
      oldLocation = ''
    }
    if (newArt.location !== oldLocation) {
      const slotKey = newArt.slotKey
      const prevChar = oldLocation
        ? this.database.chars.getWithInitWeapon(
            this.database.chars.LocationToCharacterKey(oldLocation)
          )
        : undefined
      const newChar = newArt.location
        ? this.database.chars.getWithInitWeapon(
            this.database.chars.LocationToCharacterKey(newArt.location)
          )
        : undefined

      // previously equipped art at new location
      const prevArt = super.get(newChar?.equippedArtifacts[slotKey])

      //current prevArt <-> newChar  && newArt <-> prevChar
      //swap to prevArt <-> prevChar && newArt <-> newChar(outside of this if)

      if (prevArt)
        super.setCached(prevArt.id, {
          ...prevArt,
          location: prevChar?.key ? charKeyToLocCharKey(prevChar.key) : '',
        })
      if (newChar)
        this.database.chars.setEquippedArtifact(
          charKeyToLocCharKey(newChar.key),
          slotKey,
          newArt.id
        )
      if (prevChar)
        this.database.chars.setEquippedArtifact(
          charKeyToLocCharKey(prevChar.key),
          slotKey,
          prevArt?.id ?? ''
        )
    } else
      newArt.location &&
        this.database.chars.triggerCharacter(newArt.location, 'update')
    return newArt
  }
  override setCached(id: string, artifact: ICachedArtifact) {
    const before = this.get(id)
    super.setCached(id, artifact)
    if (before && before.slotKey !== artifact.slotKey) this.leaveBuilds(id)
  }
  /** Out of the builds that have it in the slot it had: they keep only what is for a slot */
  private leaveBuilds(id: string) {
    const { builds, generatedBuildList } = this.database
    const hasIt = ({ artifactIds }: GeneratedBuild) =>
      Object.values(artifactIds).includes(id)
    for (const [key, build] of builds.entries)
      if (hasIt(build)) builds.set(key, {})
    for (const [key, list] of generatedBuildList.entries)
      if (list.builds.some(hasIt)) generatedBuildList.set(key, {})
  }
  override deCache(artifact: ICachedArtifact): IArtifact {
    const {
      setKey,
      rarity,
      level,
      slotKey,
      mainStatKey,
      substats,
      totalRolls,
      astralMark,
      elixirCrafted,
      location,
      lock,
      unactivatedSubstats,
    } = artifact
    return {
      setKey,
      rarity,
      level,
      slotKey,
      mainStatKey,
      substats: substats.map((substat) => ({
        key: substat.key,
        value: substat.value,
        initialValue: substat.initialValue,
      })),
      totalRolls,
      astralMark,
      elixirCrafted,
      location,
      lock,
      unactivatedSubstats: unactivatedSubstats?.map((substat) => ({
        key: substat.key,
        value: substat.value,
        initialValue: substat.initialValue,
      })),
    }
  }

  override remove(key: string, notify?: boolean): ICachedArtifact | undefined {
    const art = super.remove(key, notify)
    if (art) this.takeOff(art)
    return art
  }
  protected override takeOff({ location, slotKey }: IArtifact) {
    if (location) this.database.chars.setEquippedArtifact(location, slotKey, '')
  }
  override exportGOOD(go: Partial<IGOOD & IGO>) {
    super.exportGOOD(go)
    go.artifacts = go.artifacts?.map((artifact) => ({
      ...artifact,
      setKey: officialSetKeyOf(artifact.setKey) as IArtifact['setKey'],
    }))
  }
  protected override *importSteps(
    good: IGOOD & IGO,
    result: ImportResult
  ): Generator<void> {
    yield* this.importGear(good.artifacts, result.artifacts, result)
  }
  protected override kindOf({
    setKey,
    rarity,
    slotKey,
    mainStatKey,
  }: IArtifact) {
    return `${setKey}|${rarity}|${slotKey}|${mainStatKey}`
  }
  protected override compare(
    { level, substats }: IArtifact,
    { level: levelHere, substats: here }: IArtifact
  ) {
    const isPossible = substats.every(
      ({ key, value }, i) =>
        !here[i].key || (key === here[i].key && value >= here[i].value)
    )
    if (level < levelHere || !isPossible) return undefined
    const hasRolled = substats.some(
      ({ key, value }, i) =>
        key !== here[i].key || (key && value > here[i].value)
    )
    if (level === levelHere) return hasRolled ? undefined : 'unchanged'
    const isRollDue = Math.floor(level / 4) > Math.floor(levelHere / 4)
    return hasRolled === isRollDue ? 'upgraded' : undefined
  }
}

export function cachedArtifact(
  flex: IArtifact,
  id: string
): { artifact: ICachedArtifact; errors: string[] } {
  const {
    location,
    lock,
    setKey,
    slotKey,
    rarity,
    mainStatKey,
    totalRolls,
    astralMark,
    elixirCrafted,
  } = flex
  const level = Math.round(
    Math.min(Math.max(0, flex.level), rarity >= 3 ? rarity * 4 : 4)
  )
  const mainStatVal = getMainStatDisplayValue(mainStatKey, rarity, level)
  let unactivatedSubstats: ICachedSubstat[] | undefined =
    flex.unactivatedSubstats?.map((substat) => ({
      ...substat,
      rolls: [],
      efficiency: 0,
      accurateValue: substat.value,
    }))

  const errors: string[] = []
  const substats: ICachedSubstat[] = flex.substats.map((substat) => ({
    ...substat,
    rolls: [],
    efficiency: 0,
    accurateValue: substat.value,
  }))
  const validated: ICachedArtifact = {
    id,
    setKey,
    location,
    slotKey,
    lock,
    mainStatKey,
    rarity,
    level,
    substats,
    totalRolls,
    astralMark,
    elixirCrafted,
    mainStatVal,
    unactivatedSubstats,
  }

  const allPossibleRolls: { index: number; substatRolls: number[][] }[] = []
  let totalUnambiguousRolls = 0

  function efficiency(value: number, key: SubstatKey): number {
    return value / getSubstatValue(key)
  }

  const getSubstatEffRoll = (
    substats: ICachedSubstat[] | undefined,
    countRolls: boolean
  ) => {
    substats?.forEach((substat, index): void => {
      const { key, value } = substat
      if (!key) {
        substat.value = 0
        return
      }
      const { possible, isAmbiguous, fewest } = substatRolls(
        key,
        value,
        rarity,
        substat.initialValue
      )
      if (fewest) {
        // (an unactivated line has not taken any of the artifact's rolls)
        if (countRolls) {
          if (isAmbiguous)
            allPossibleRolls.push({ index, substatRolls: possible })
          else totalUnambiguousRolls += fewest.length
        }
        substat.rolls = fewest
        substat.accurateValue = fewest.reduce((a, b) => a + b, 0)
        substat.efficiency = efficiency(substat.accurateValue, key)
      } else {
        substat.efficiency = efficiency(value, key)
        // Invalid Substat
        substat.rolls = []
        errors.push(
          `Invalid substat ${
            statMap[substat.key as keyof typeof statMap] ?? substat.key
          }`
        )
      }
    })
  }

  getSubstatEffRoll(substats, true)
  getSubstatEffRoll(unactivatedSubstats, false)

  if (errors.length) return { artifact: validated, errors }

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
          const key = substats[index].key as SubstatKey
          const accurateValue = roll.reduce((a, b) => a + b, 0)
          substats[index].rolls = roll
          substats[index].accurateValue = accurateValue
          substats[index].efficiency = efficiency(accurateValue, key)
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

  if (substats[3]?.rolls.length && unactivatedSubstats?.length) {
    validated.unactivatedSubstats = []
    unactivatedSubstats = []
  }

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

  if (substats.some((substat) => !substat.key)) {
    const substat = substats.find((substat) => (substat.rolls?.length ?? 0) > 1)
    if (substat)
      errors.push(
        `Substat ${
          statMap[substat.key as keyof typeof statMap] ?? substat.key
        } has > 1 roll, but not all substats are unlocked.`
      )
  }

  return { artifact: validated, errors }
}

function defSub(): ISubstat {
  return { key: '', value: 0 }
}

function parseSubstats(
  items: ISubstat[] | undefined,
  rarity: ArtifactRarity,
  allowZeroSub = false
): ISubstat[] {
  if (!items || !Array.isArray(items)) {
    return Array.from({ length: 4 }, () => defSub())
  }

  const substats = items.slice(0, 4).map((item): ISubstat => {
    const { key, value: rawValue, initialValue } = item
    if (!key) return { key: '', value: 0 }

    let value = key.endsWith('_')
      ? Math.round(rawValue * 10) / 10
      : Math.round(rawValue)

    const { low, high } = getSubstatRange(rarity, key as SubstatKey)
    value = clamp(value, allowZeroSub ? 0 : low, high)

    return initialValue !== undefined
      ? { key, value, initialValue }
      : { key, value }
  })

  while (substats.length < 4) substats.push(defSub())

  return substats
}

export function validateArtifact(
  obj: unknown,
  allowZeroSub = false
): IArtifact | undefined {
  const parsed = parseArtifact(obj)
  if (!parsed) return undefined

  const {
    setKey,
    rarity,
    slotKey,
    substats,
    unactivatedSubstats,
    totalRolls,
    astralMark,
    elixirCrafted,
    location,
    lock,
  } = parsed
  let { mainStatKey } = parsed

  // set/slot/rarity compatibility (needs coreStats)
  const setData = coreStats.art.data[setKey]
  if (!setData) return undefined
  if (!setData.slots.includes(slotKey)) return undefined
  if (!setData.rarities.includes(rarity)) return undefined

  // level capped by rarity (check raw input)
  const rawLevel = (obj as { level?: unknown }).level
  if (typeof rawLevel !== 'number' || rawLevel < 0) return undefined
  const level = Math.round(rawLevel)
  if (level > artMaxLevel[rarity]) return undefined

  // substat can't match mainstat
  const parsedSubstats = parseSubstats(substats, rarity, allowZeroSub)
  const parsedUnactivated = unactivatedSubstats?.length
    ? parseSubstats(unactivatedSubstats, rarity, allowZeroSub)
    : []
  if (
    parsedSubstats.find((sub) => sub.key === mainStatKey) ||
    parsedUnactivated.find((sub) => sub.key === mainStatKey)
  )
    return undefined

  // mainstat must be valid for slot
  const plausibleMainStats = artSlotMainKeys[slotKey]
  if (!(plausibleMainStats as unknown as MainStatKey[]).includes(mainStatKey))
    if (plausibleMainStats.length === 1) mainStatKey = plausibleMainStats[0]
    else return undefined

  // move unactivated to slot 4 if level >= 4
  let finalUnactivated: ISubstat[] | undefined = parsedUnactivated.length
    ? parsedUnactivated
    : undefined
  if (level >= 4 && !parsedSubstats[3].key && parsedUnactivated[0]) {
    parsedSubstats[3] = parsedUnactivated[0]
    finalUnactivated = []
  }

  return {
    setKey,
    rarity,
    level,
    slotKey,
    mainStatKey,
    substats: parsedSubstats,
    totalRolls,
    astralMark,
    elixirCrafted,
    location,
    lock,
    unactivatedSubstats: finalUnactivated,
  }
}
