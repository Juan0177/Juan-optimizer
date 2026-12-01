import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { CharInfo, Data } from '@genshin-optimizer/gi/wr'
import {
  common,
  dataObjForArtifact,
  dataObjForCharacterNew,
  dataObjForWeapon,
  mergeData,
} from '@genshin-optimizer/gi/wr'
import { reactionData } from './reaction'
import {
  allArtifactData,
  characterData,
  weaponData,
  weaponDisplayData,
} from './registry'
import { resonanceData } from './resonance'

const sheetDataCache = new WeakMap<Data, WeakMap<Data, Data>>()
function sheetDataOf(characterSheetData: Data, weaponSheetData: Data): Data {
  let byWeapon = sheetDataCache.get(characterSheetData)
  if (!byWeapon) {
    byWeapon = new WeakMap()
    sheetDataCache.set(characterSheetData, byWeapon)
  }
  let merged = byWeapon.get(weaponSheetData)
  if (!merged) {
    merged = mergeData([characterSheetData, weaponSheetData, allArtifactData])
    byWeapon.set(weaponSheetData, merged)
  }
  return merged
}

function customSheetData(
  charInfo: CharInfo,
  characterSheetData: Data,
  weaponSheetData: Data
): Data {
  const { display: _, ...weaponRest } = weaponSheetData
  const weaponType = getCharStat(charInfo.key).weaponType
  return mergeData([
    characterSheetData,
    mergeData([weaponRest, weaponDisplayData[weaponType]]),
    allArtifactData,
  ])
}

export function charData(
  gender: GenderKey,
  useCustom: boolean,
  mainStatAssumptionLevel: number,
  charInfo: CharInfo,
  weapon: ICachedWeapon,
  artifacts: ICachedArtifact[] | Data
): Data[] | undefined {
  const characterSheetData = characterData(charInfo.key, gender)
  const weaponSheetData = weaponData(weapon.key)
  if (!characterSheetData || !weaponSheetData) return undefined

  const sheetData = useCustom
    ? customSheetData(charInfo, characterSheetData, weaponSheetData)
    : sheetDataOf(characterSheetData, weaponSheetData)
  const artifactData = Array.isArray(artifacts)
    ? artifacts.map((a) => dataObjForArtifact(a, mainStatAssumptionLevel))
    : [artifacts]
  return [
    ...artifactData,
    dataObjForCharacterNew(charInfo, useCustom ? sheetData : undefined),
    dataObjForWeapon(weapon),
    sheetData,
    common,
    resonanceData,
    reactionData,
  ]
}
