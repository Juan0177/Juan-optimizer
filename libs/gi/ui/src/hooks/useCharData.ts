import { notEmpty, objMap } from '@genshin-optimizer/common/util'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import { defaultInitialWeapon } from '@genshin-optimizer/gi/db'
import {
  useCharacter,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import type { CharacterSheet, WeaponSheet } from '@genshin-optimizer/gi/sheets'
import {
  allArtifactData,
  displayDataMap,
  getCharSheet,
  getWeaponSheet,
  reactionData,
  resonanceData,
} from '@genshin-optimizer/gi/sheets'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data } from '@genshin-optimizer/gi/wr'
import {
  common,
  dataObjForArtifact,
  dataObjForCharacter,
  dataObjForWeapon,
  mergeData,
} from '@genshin-optimizer/gi/wr'
import { useMemo } from 'react'
import type { TeamData } from '../type/TeamData'

type TeamDataBundle = {
  teamData: Partial<Record<CharacterKey, Data[]>>
  teamBundle: Partial<Record<CharacterKey, CharBundle>>
}

/**
 * Get data for a single character. This does not take account of team/conditionals etc. This is only used for non-detailed UI view like character card.
 */
export function useCharData(
  characterKey: CharacterKey | '',
  mainStatAssumptionLevel = 0,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon
): TeamData | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const charDirty = useCharacter(characterKey as CharacterKey)
  const data = useMemo(
    () =>
      charDirty &&
      getTeamDataCalc(
        database,
        characterKey,
        mainStatAssumptionLevel,
        gender,
        overrideArt,
        overrideWeapon
      ),
    [
      charDirty,
      gender,
      characterKey,
      database,
      mainStatAssumptionLevel,
      overrideArt,
      overrideWeapon,
    ]
  )
  return data
}
/** Each character's data with its own gear, until the character or the Traveler's gender changes */
type CharCalcCache = Map<CharacterKey, { gender: GenderKey; data: TeamData }>
const caches = new WeakMap<ArtCharDatabase, CharCalcCache>()
function cacheOf(database: ArtCharDatabase) {
  const kept = caches.get(database)
  if (kept) return kept
  const cache: CharCalcCache = new Map()
  database.chars.followAny((key) => cache.delete(key))
  caches.set(database, cache)
  return cache
}

function getTeamDataCalc(
  database: ArtCharDatabase,
  characterKey: CharacterKey | '',
  mainStatAssumptionLevel = 0,
  gender: GenderKey,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon
): TeamData | undefined {
  if (!characterKey) return undefined

  const cache =
    mainStatAssumptionLevel || overrideArt || overrideWeapon
      ? undefined
      : cacheOf(database)
  const cached = cache?.get(characterKey)
  if (cached?.gender === gender) return cached.data
  const { teamData, teamBundle } =
    getTeamDataBundle(
      database,
      characterKey,
      mainStatAssumptionLevel,
      overrideArt,
      overrideWeapon
    ) ?? {}
  if (!teamData || !teamBundle) return undefined

  const calcData = uiDataForTeam(teamData, gender, characterKey)

  const data = objMap(calcData, (obj, ck) => {
    const { data: _, ...rest } = teamBundle[ck]!
    return { ...obj, ...rest }
  })
  cache?.set(characterKey, { gender, data })
  return data
}
/**
 * This is now used more for getting basic stat for a single char with some basic assumptions
 */
function getTeamDataBundle(
  database: ArtCharDatabase,
  characterKey: CharacterKey | '',
  mainStatAssumptionLevel = 0,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon
): TeamDataBundle | undefined {
  if (!characterKey) return undefined
  const character = database.chars.get(characterKey)
  if (!character) return undefined

  const char1DataBundle = getCharDataBundle(
    database.gender,
    true,
    mainStatAssumptionLevel,
    character,
    overrideWeapon
      ? overrideWeapon
      : (database.weapons.get(character.equippedWeapon) ??
          defaultInitialWeapon()),
    overrideArt ??
      (Object.values(character.equippedArtifacts)
        .map((a) => database.arts.get(a))
        .filter((a) => a) as ICachedArtifact[])
  )
  if (!char1DataBundle) return undefined
  const teamBundle = { [characterKey]: char1DataBundle }
  const teamData: Partial<Record<CharacterKey, Data[]>> = {
    [characterKey]: char1DataBundle.data,
  }

  return { teamData, teamBundle }
}
type CharBundle = {
  character: ICachedCharacter
  weapon: ICachedWeapon
  characterSheet: CharacterSheet
  weaponSheet: WeaponSheet
  data: Data[]
}

function getCharDataBundle(
  gender: GenderKey,
  useCustom = false,
  mainStatAssumptionLevel: number,
  character: ICachedCharacter,
  weapon: ICachedWeapon,
  artifacts: (ICachedArtifact | undefined)[] | Data
): CharBundle | undefined {
  const characterSheet = getCharSheet(character.key, gender)
  if (!characterSheet) return undefined
  const weaponSheet = getWeaponSheet(weapon.key)
  if (!weaponSheet) return undefined

  const weaponSheetsDataOfType =
    displayDataMap[getCharStat(character.key).weaponType]

  const weaponSheetsData = useCustom
    ? (() => {
        // display is included in WeaponSheet.getAllDataOfType
        const { display, ...restWeaponSheetData } = weaponSheet.data
        return mergeData([restWeaponSheetData, weaponSheetsDataOfType])
      })()
    : weaponSheet.data

  const sheetData = mergeData([
    characterSheet.data,
    weaponSheetsData,
    allArtifactData,
  ])
  const artifactData = Array.isArray(artifacts)
    ? artifacts
        .filter(notEmpty)
        .map((a) => dataObjForArtifact(a, mainStatAssumptionLevel))
    : [artifacts]
  const data = [
    ...artifactData,
    dataObjForCharacter(character),
    dataObjForWeapon(weapon),
    sheetData,
    common, // NEED TO PUT THIS AT THE END
    resonanceData,
    reactionData,
  ]
  return { character, weapon, characterSheet, weaponSheet, data }
}
