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
import type { IGO, ImportResult } from '../exim'
import type { ICachedCharacter } from './CharacterDataManager'
import { initialCharacter } from './CharacterDataManager'
import { GearDataManager } from './GearDataManager'
import { isSavedWeapon } from './savedItems'

export interface ICachedWeapon extends IWeapon {
  id: string
}

export class WeaponDataManager extends GearDataManager<
  'weapons',
  ICachedWeapon,
  IWeapon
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
  /** Gives each character that has no weapon a plain one */
  ensureEquipments() {
    for (const charKey of this.database.chars.keys)
      this.ensureEquipment(charKey)
  }
  ensureEquipment(charKey: CharacterKey) {
    if (this.database.chars.get(charKey)?.equippedWeapon) return
    const location = charKeyToLocCharKey(charKey)
    const { weaponType } = coreStats.char.data[location]
    this.new({ ...defaultInitialWeapon(weaponType), location })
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

  override remove(id: string, notify?: boolean): ICachedWeapon | undefined {
    const weapon = this.get(id)
    if (!weapon || weapon.location) return undefined // Can't delete equipped weapon here
    const deletedWeapon = super.remove(id, notify)
    this.database.builds.entries.forEach(([buildId, { weaponId }]) => {
      weaponId === id && this.database.builds.set(buildId, {}) // use validator function to update
    })
    return deletedWeapon
  }
  protected override takeOff({ location }: IWeapon) {
    if (location) this.database.chars.setEquippedWeapon(location, '')
  }
  protected override *importSteps(
    good: IGOOD & IGO,
    result: ImportResult
  ): Generator<void> {
    const before = this.values
    yield* this.importGear(good.weapons, result.weapons, result)
    // Nobody is without a weapon: who has none in the file keeps their own
    const { chars } = this.database
    for (const { id, location } of before) {
      if (!location || this.get(id)?.location !== '') continue
      const wearer = chars.get(chars.LocationToCharacterKey(location))
      if (wearer && !wearer.equippedWeapon) this.set(id, { location })
    }
    this.ensureEquipments()
  }
  protected override kindOf({ key }: IWeapon) {
    return key
  }
  protected override compare(
    { level, ascension, refinement }: IWeapon,
    here: IWeapon
  ) {
    if (
      level < here.level ||
      ascension < here.ascension ||
      refinement < here.refinement
    )
      return undefined
    return level === here.level &&
      ascension === here.ascension &&
      refinement === here.refinement
      ? 'unchanged'
      : 'upgraded'
  }
  /** (Somnia's is not in the game: only our own files have it) */
  protected override isRemovable({ key }: IWeapon) {
    return key !== 'QuantumCatalyst'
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
