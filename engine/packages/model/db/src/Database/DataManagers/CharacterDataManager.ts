import type { TriggerString } from '@genshin-optimizer/common/database'
import { deepFreeze, objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactSlotKey,
  CharacterKey,
  LocationCharacterKey,
  TravelerKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allTravelerKeys,
  charKeyToLocCharKey,
  defaultCharacterAscension,
  defaultCharacterLevel,
  defaultTalentLevel,
} from '@genshin-optimizer/gi/consts'
import type { ICharacter, IGOOD } from '@genshin-optimizer/gi/good'
import { parseCharacter } from '@genshin-optimizer/gi/good'
import { coreStats } from '@genshin-optimizer/gi/stats'
import type { ArtCharDatabase } from '../ArtCharDatabase'

export interface ICachedCharacter extends ICharacter {
  equippedArtifacts: Record<ArtifactSlotKey, string>
  equippedWeapon: string
}

import { DataManager } from '../DataManager'
import type { IGO, ImportResult } from '../exim'
import { GOSource } from '../exim'

export class CharacterDataManager extends DataManager<
  CharacterKey,
  'characters',
  ICachedCharacter,
  ICharacter,
  ArtCharDatabase
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'characters')
    for (const key of this.database.storage.keys) {
      if (
        key.startsWith('char_') &&
        !this.set(key.split('char_')[1] as CharacterKey, {})
      )
        this.database.storage.remove(key)
    }
  }
  override validate(obj: unknown): ICharacter | undefined {
    return parseCharacter(obj)
  }
  override toCache(storageObj: ICharacter, id: CharacterKey): ICachedCharacter {
    const oldChar = this.get(id)
    if (oldChar) {
      return {
        equippedArtifacts: oldChar.equippedArtifacts,
        equippedWeapon: oldChar.equippedWeapon,
        ...storageObj,
      }
    }
    const locKey = charKeyToLocCharKey(id)
    const equippedArtifacts = objKeyMap(allArtifactSlotKeys, () => '')
    const artsData = this.database.arts?.data
    if (artsData) {
      let found = 0
      for (const artKey in artsData) {
        const a = artsData[artKey]
        if (a && a.location === locKey && !equippedArtifacts[a.slotKey]) {
          equippedArtifacts[a.slotKey] = a.id
          if (++found === 5) break
        }
      }
    }
    let equippedWeapon = ''
    const weaponsData = this.database.weapons?.data
    if (weaponsData) {
      for (const wKey in weaponsData) {
        const w = weaponsData[wKey]
        if (w && w.location === locKey) {
          equippedWeapon = w.id
          break
        }
      }
    }
    return {
      equippedArtifacts,
      equippedWeapon,
      ...storageObj,
    }
  }
  override deCache(char: ICachedCharacter): ICharacter {
    const { key, level, ascension, talent, constellation } = char
    const result: ICharacter = {
      key,
      level,
      ascension,
      talent,
      constellation,
    }
    return result
  }
  override toStorageKey(key: CharacterKey): string {
    return `char_${key}`
  }
  getTravelerCharacterKey(): CharacterKey {
    return (
      allTravelerKeys.find((k) => this.keys.includes(k)) ?? allTravelerKeys[0]
    )
  }
  LocationToCharacterKey(key: LocationCharacterKey): CharacterKey {
    return key === 'Traveler' ? this.getTravelerCharacterKey() : key
  }
  getWithInitWeapon(key: CharacterKey): ICachedCharacter {
    if (!this.keys.includes(key)) {
      this.set(key, initialCharacter(key))
      this.database.weapons.ensureEquipment(key)
    }
    return this.get(key) as ICachedCharacter
  }

  override remove(key: CharacterKey): ICachedCharacter | undefined {
    const char = this.get(key)
    if (!char) return undefined
    for (const artKey of Object.values(char.equippedArtifacts)) {
      const art = this.database.arts.get(artKey)
      // Only unequip from artifact from traveler if there are no more "Travelers" in the database
      if (
        art &&
        (art.location === key ||
          (art.location === 'Traveler' &&
            allTravelerKeys.includes(key as TravelerKey) &&
            !allTravelerKeys.find((t) => t !== key && this.keys.includes(t))))
      )
        this.database.arts.setCached(artKey, { ...art, location: '' })
    }
    const weapon = this.database.weapons.get(char.equippedWeapon)
    // Only unequip from weapon from traveler if there are no more "Travelers" in the database
    if (
      weapon &&
      (weapon.location === key ||
        (weapon.location === 'Traveler' &&
          allTravelerKeys.includes(key as TravelerKey) &&
          !allTravelerKeys.find((t) => t !== key && this.keys.includes(t))))
    )
      this.database.weapons.setCached(char.equippedWeapon, {
        ...weapon,
        location: '',
      })

    this.database.teamChars.entries.forEach(([teamCharId, teamChar]) => {
      if (teamChar.key !== key) return
      this.database.teamChars.remove(teamCharId)
    })

    return super.remove(key)
  }

  /** What a character wears is not saved with it: the items say who wears them */
  private setWorn(key: CharacterKey, char: ICachedCharacter) {
    this.hold(key, deepFreeze(char))
    this.trigger(key, 'update', char)
  }
  /**
   * **Caution**:
   * This does not update the `location` on artifact
   * This function should be use internally for database to maintain cache on ICachedCharacter.
   */
  setEquippedArtifact(
    key: LocationCharacterKey,
    slotKey: ArtifactSlotKey,
    artid: string
  ) {
    const setEq = (k: CharacterKey) => {
      const char = super.get(k)
      if (!char) return
      this.setWorn(k, {
        ...char,
        equippedArtifacts: { ...char.equippedArtifacts, [slotKey]: artid },
      })
    }
    if (key === 'Traveler') allTravelerKeys.forEach((k) => setEq(k))
    else setEq(key)
  }

  /**
   * **Caution**:
   * This does not update the `location` on weapon
   * This function should be use internally for database to maintain cache on ICachedCharacter.
   */
  setEquippedWeapon(
    key: LocationCharacterKey,
    equippedWeapon: ICachedCharacter['equippedWeapon']
  ) {
    const setEq = (k: CharacterKey) => {
      const char = super.get(k)
      if (!char) return
      this.setWorn(k, { ...char, equippedWeapon })
    }
    if (key === 'Traveler') allTravelerKeys.forEach((k) => setEq(k))
    else setEq(key)
  }

  hasDup(char: ICharacter, isGO: boolean) {
    const db = this.getStorage(char.key)
    if (!db) return false
    if (isGO) {
      return JSON.stringify(db) === JSON.stringify(char)
    } else {
      let { key, level, constellation, ascension, talent } = db
      const dbGOOD = { key, level, constellation, ascension, talent }
      ;({ key, level, constellation, ascension, talent } = char)
      const charGOOD = { key, level, constellation, ascension, talent }
      return JSON.stringify(dbGOOD) === JSON.stringify(charGOOD)
    }
  }
  triggerCharacter(key: LocationCharacterKey, reason: TriggerString) {
    if (key === 'Traveler')
      allTravelerKeys.forEach((ck) => this.trigger(ck, reason, this.get(ck)))
    else this.trigger(key, reason, this.get(key))
  }
  override importGOOD(good: IGOOD & IGO, result: ImportResult) {
    const plan = this.prepareImportGOOD(good, result)
    if (!plan) return
    for (let i = 0; i < plan.importCount; i++) plan.importAt(i)
    plan.finish()
  }
  override async importGOODAsync(
    good: IGOOD & IGO,
    result: ImportResult,
    onStep?: (done: number, total: number) => Promise<void> | void
  ) {
    const plan = this.prepareImportGOOD(good, result)
    if (!plan) return
    for (let i = 0; i < plan.importCount; i++) {
      plan.importAt(i)
      if (onStep) await onStep(i + 1, plan.importCount)
    }
    plan.finish()
  }
  private prepareImportGOOD(good: IGOOD & IGO, result: ImportResult) {
    result.characters.beforeMerge = this.values.length

    const source = good.source ?? 'Unknown'
    const characters = good[this.dataKey]
    if (!Array.isArray(characters) || !characters.length) {
      result.characters.notInImport = this.values.length
      result.characters.kept = [...this.values]
      return undefined
    }
    result.characters.import = characters.length
    const idsToRemove = new Set(this.keys)
    return {
      importCount: characters.length,
      importAt: (i: number) => {
        const c = characters[i]
        if (!c || typeof c !== 'object' || !c.key) {
          result.characters.invalid.push(c as ICharacter)
          return
        }
        idsToRemove.delete(c.key)
        if (
          this.hasDup({ ...initialCharacter(c.key), ...c }, source === GOSource)
        )
          result.characters.unchanged.push(c as ICharacter)
        else this.set(c.key, c)
      },
      finish: () => {
        // Somnia shouldn't be removed on import.
        idsToRemove.delete('Somnia')

        const idtoRemoveArr = Array.from(idsToRemove)
        if (result.keepCharNotInImport || result.ignoreDups) {
          result.characters.notInImport = idtoRemoveArr.length
          result.characters.kept = idtoRemoveArr.map((k) => this.get(k)!)
        } else idtoRemoveArr.forEach((k) => this.remove(k))
        result.characters.unchanged = []
      },
    }
  }
}

/**
 * Constellation of a character added by hand: 4★ characters are usually fully constellated
 * (they come from many wishes), 5★ ones are usually C0.
 */
export function defaultConstellation(key: CharacterKey) {
  return coreStats.char.data[charKeyToLocCharKey(key)]?.rarity === 4 ? 6 : 0
}

export function initialCharacter(key: CharacterKey): ICachedCharacter {
  return {
    key,
    level: defaultCharacterLevel,
    ascension: defaultCharacterAscension,
    equippedArtifacts: objKeyMap(allArtifactSlotKeys, () => ''),
    equippedWeapon: '',
    talent: {
      auto: defaultTalentLevel,
      skill: defaultTalentLevel,
      burst: defaultTalentLevel,
    },
    constellation: defaultConstellation(key),
  }
}
