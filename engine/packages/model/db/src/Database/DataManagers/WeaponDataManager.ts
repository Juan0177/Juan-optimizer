import type {
  CharacterKey,
  LocationCharacterKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  charKeyToLocCharKey,
  defaultWeaponAscension,
  defaultWeaponLevel,
} from '@genshin-optimizer/gi/consts'
import type { IGOOD, IWeapon } from '@genshin-optimizer/gi/good'
import { parseWeapon } from '@genshin-optimizer/gi/good'
import { coreStats } from '@genshin-optimizer/gi/stats'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import type { ICachedCharacter } from './CharacterDataManager'

export interface ICachedWeapon extends IWeapon {
  id: string
}

import { DataManager } from '../DataManager'
import type { IGO, ImportResult } from '../exim'
import { GOSource } from '../exim'
import { importWearers } from '../importWearer'
import { initialCharacter } from './CharacterDataManager'
import { isSavedWeapon } from './savedItems'

export class WeaponDataManager extends DataManager<
  string,
  'weapons',
  ICachedWeapon,
  IWeapon,
  ArtCharDatabase
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'weapons')
    for (const key of this.database.storage.keys)
      if (key.startsWith('weapon_') && !this.open(key))
        this.database.storage.remove(key)
  }
  private open(key: string): boolean {
    const saved = this.getStorage(key)
    if (!isSavedWeapon(saved)) return this.set(key, {})
    this.hold(key, Object.freeze(this.toCache(saved, key)!))
    return true
  }
  ensureEquipments() {
    const weaponIds = new Set(this.keys)
    const newWeapons: IWeapon[] = []

    for (const charKey of this.database.chars.keys) {
      const newWeapon = this.ensureEquipment(charKey, weaponIds)
      if (newWeapon) newWeapons.push(newWeapon)
    }
    return newWeapons
  }
  ensureEquipment(
    charKey: CharacterKey,
    weaponIds: Set<string> = new Set(this.keys)
  ) {
    const char = this.database.chars.get(charKey)
    if (char?.equippedWeapon) return undefined
    const locKey = charKeyToLocCharKey(charKey)
    const weapon = defaultInitialWeapon(coreStats.char.data[locKey].weaponType)
    const weaponId = this.generateKey(weaponIds)
    weaponIds.add(weaponId)
    this.set(weaponId, { ...weapon, location: locKey })
    return weapon
  }

  override validate(obj: unknown): IWeapon | undefined {
    return parseWeapon(obj)
  }
  override toCache(storageObj: IWeapon, id: string): ICachedWeapon | undefined {
    const newWeapon = { ...storageObj, id }
    const oldWeapon = super.get(id)
    // Disallow unequipping of weapons
    if (!newWeapon.location && oldWeapon?.location) return undefined

    // During initialization of the database, if you import weapons with location without a corresponding character, the char will be generated here.
    const getWithInit = (lk: LocationCharacterKey): ICachedCharacter => {
      const cKey = this.database.chars.LocationToCharacterKey(lk)
      if (!this.database.chars.keys.includes(cKey))
        this.database.chars.set(cKey, initialCharacter(cKey))
      return this.database.chars.get(cKey) as ICachedCharacter
    }
    if (newWeapon.location !== oldWeapon?.location) {
      const prevChar = oldWeapon?.location
        ? getWithInit(oldWeapon.location)
        : undefined
      const newChar = newWeapon.location
        ? getWithInit(newWeapon.location)
        : undefined

      // previously equipped art at new location
      let prevWeapon = super.get(newChar?.equippedWeapon)

      //current prevWeapon <-> newChar  && newWeapon <-> prevChar
      //swap to prevWeapon <-> prevChar && newWeapon <-> newChar(outside of this if)

      if (prevWeapon)
        super.setCached(prevWeapon.id, {
          ...prevWeapon,
          location: prevChar?.key ? charKeyToLocCharKey(prevChar.key) : '',
        })
      else if (prevChar?.key)
        prevWeapon = this.get(
          this.new(
            defaultInitialWeapon(
              coreStats.char.data[charKeyToLocCharKey(prevChar.key)].weaponType
            )
          )
        )

      if (newChar)
        this.database.chars.setEquippedWeapon(
          charKeyToLocCharKey(newChar.key),
          newWeapon.id
        )
      if (prevChar && prevWeapon)
        this.database.chars.setEquippedWeapon(
          charKeyToLocCharKey(prevChar.key),
          prevWeapon.id
        )
    } else
      newWeapon.location &&
        this.database.chars.triggerCharacter(newWeapon.location, 'update')
    return newWeapon
  }
  override deCache(weapon: ICachedWeapon): IWeapon {
    const { key, level, ascension, refinement, location, lock } = weapon
    return { key, level, ascension, refinement, location, lock }
  }

  new(value: IWeapon): string {
    const id = this.generateKey()
    this.set(id, value)
    return id
  }
  override remove(id: string, notify?: boolean): ICachedWeapon | undefined {
    const weapon = this.get(id)
    if (!weapon || weapon.location) return undefined // Can't delete equipped weapon here
    const deletedWeapon = super.remove(id, notify)
    this.database.builds.entries.forEach(([buildId, { weaponId }]) => {
      weaponId === id && this.database.builds.set(buildId, {}) // use validator function to update
    })
    return deletedWeapon
  }
  override importGOOD(good: IGOOD & IGO, result: ImportResult) {
    const plan = this.prepareImportGOOD(good, result)
    if (!plan) return
    for (let i = 0; i < plan.importCount; i++) plan.importAt(i)
    const remCount = plan.prepareRemove()
    for (let i = 0; i < remCount; i++) plan.removeAt(i)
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
    const remCount = plan.prepareRemove()
    for (let i = 0; i < remCount; i++) {
      plan.removeAt(i)
      if (onStep && (i & 63) === 63)
        await onStep(plan.importCount, plan.importCount)
    }
    plan.finish()
  }
  private prepareImportGOOD(good: IGOOD & IGO, result: ImportResult) {
    result.weapons.beforeMerge = this.values.length

    // Match weapons for counter, metadata, and locations.
    const weapons = good.weapons

    if (!Array.isArray(weapons) || !weapons.length) {
      result.weapons.notInImport = this.values.length
      result.weapons.kept = [...this.values]
      return undefined
    }

    const keepIds = result.source === GOSource
    const takenIds = new Set(this.keys)
    if (keepIds) {
      weapons.forEach((a) => {
        const id = (a as Partial<ICachedWeapon> | null | undefined)?.id
        if (typeof id !== 'string' || !id) return
        takenIds.add(id)
      })
    }

    result.weapons.import = weapons.length
    const idsToRemove = new Set<string>()
    const bucketsByKey = new Map<WeaponKey, Set<string>>()
    for (const w of this.values) {
      idsToRemove.add(w.id)
      if (!result.ignoreDups) {
        let bucket = bucketsByKey.get(w.key)
        if (!bucket) bucketsByKey.set(w.key, (bucket = new Set()))
        bucket.add(w.id)
      }
    }
    const {
      byFile,
      wearer,
      match: matchOf,
    } = importWearers(weapons, result.charsBefore)
    let idtoRemoveArr: string[] = []

    return {
      importCount: weapons.length,
      importAt: (i: number) => {
        const w = weapons[i]
        const weapon = this.validate(w)
        if (!weapon) {
          result.weapons.invalid.push(w)
          return
        }

        let importWeapon = { ...weapon, location: wearer(weapon.location) }
        const rawId = (w as Partial<ICachedWeapon>).id
        let importId: string | undefined =
          keepIds && typeof rawId === 'string' && rawId ? rawId : undefined
        let foundDupOrUpgrade = false
        if (!result.ignoreDups) {
          const bucket = bucketsByKey.get(weapon.key)
          const { duplicated, upgraded } = bucket?.size
            ? this.findDups(weapon, Array.from(bucket))
            : { duplicated: [], upgraded: [] }
          if (duplicated[0] || upgraded[0]) {
            foundDupOrUpgrade = true
            // Favor upgrades with the same location, else use 1st dupe
            let [match, isUpgrade] =
              byFile &&
              weapon.location &&
              upgraded[0]?.location === weapon.location
                ? [upgraded[0], true]
                : duplicated[0]
                  ? [matchOf(duplicated), false]
                  : [matchOf(upgraded), true]
            if (importId) {
              // favor exact id matches
              const up = upgraded.find((item) => item.id === importId)
              if (up) [match, isUpgrade] = [up, true]
              const dup = duplicated.find((item) => item.id === importId)
              if (dup) [match, isUpgrade] = [dup, false]
            }
            idsToRemove.delete(match.id)
            bucketsByKey.get(match.key)?.delete(match.id)

            //Imported weapon will be set to `importId` later, so remove the dup/upgrade now to avoid a duplicate
            super.remove(match.id, false) // Do not notify, since this is a "replacement". Also use super to bypass the equipment check
            if (!importId) importId = match.id // always resolve some id
            importWeapon = {
              ...weapon,
              location: wearer(weapon.location, match.location),
            }
            isUpgrade
              ? result.weapons.upgraded.push(importWeapon)
              : result.weapons.unchanged.push(importWeapon)
          }
        }
        if (importId) {
          const existing = this.get(importId)
          if (existing) {
            // `importid` already in use, get a new id
            const newId = this.generateKey(takenIds)
            takenIds.add(newId)
            if (this.changeId(importId, newId)) {
              // Sync the id in `idsToRemove` due to the `changeId`
              if (idsToRemove.has(importId)) {
                idsToRemove.delete(importId)
                idsToRemove.add(newId)
                const b = bucketsByKey.get(existing.key)
                if (b) {
                  b.delete(importId)
                  b.add(newId)
                }
              }
            }
          }
        } else {
          importId = this.generateKey(takenIds)
          takenIds.add(importId)
        }
        this.setValidated(importId, importWeapon, !foundDupOrUpgrade)
      },
      prepareRemove: () => {
        // Shouldn't remove Somnia's signature
        idtoRemoveArr = Array.from(idsToRemove).filter(
          (id) => this.get(id)?.key !== 'QuantumCatalyst'
        )
        if (result.keepWepArtiNotInImport || result.ignoreDups) {
          result.weapons.notInImport = idtoRemoveArr.length
          result.weapons.kept = idtoRemoveArr.map((id) => this.get(id)!)
          return 0
        }
        return idtoRemoveArr.length
      },
      removeAt: (i: number) => {
        this.remove(idtoRemoveArr[i])
      },
      finish: () => {
        this.database.weapons.ensureEquipments()
      },
    }
  }

  findDups(
    weapon: IWeapon,
    idList = this.keys
  ): { duplicated: ICachedWeapon[]; upgraded: ICachedWeapon[] } {
    const { key, level, ascension, refinement } = weapon

    const weapons = idList
      .map((id) => this.get(id))
      .filter((a) => a) as ICachedWeapon[]
    const candidates = weapons.filter(
      (candidate) =>
        key === candidate.key &&
        level >= candidate.level &&
        ascension >= candidate.ascension &&
        refinement >= candidate.refinement
    )

    // Strictly upgraded weapons
    const upgraded = candidates
      .filter(
        (candidate) =>
          level > candidate.level ||
          ascension > candidate.ascension ||
          refinement > candidate.refinement
      )
      .sort((candidates) => (candidates.location === weapon.location ? -1 : 1))
    // Strictly duplicated weapons
    const duplicated = candidates
      .filter(
        (candidate) =>
          level === candidate.level &&
          ascension === candidate.ascension &&
          refinement === candidate.refinement
      )
      .sort((candidates) => (candidates.location === weapon.location ? -1 : 1))
    return { duplicated, upgraded }
  }
}

export function defaultInitialWeaponKey(type: WeaponTypeKey): WeaponKey {
  switch (type) {
    case 'sword':
      return 'DullBlade'
    case 'bow':
      return 'HuntersBow'
    case 'claymore':
      return 'WasterGreatsword'
    case 'polearm':
      return 'BeginnersProtector'
    case 'catalyst':
      return 'ApprenticesNotes'
    default:
      return 'DullBlade'
  }
}
export const defaultInitialWeapon = (
  type: WeaponTypeKey = 'sword'
): ICachedWeapon => initialWeapon(defaultInitialWeaponKey(type))

export const initialWeapon = (key: WeaponKey): ICachedWeapon => ({
  id: '',
  key,
  level: defaultWeaponLevel,
  ascension: defaultWeaponAscension,
  refinement: 1,
  location: '',
  lock: false,
})
