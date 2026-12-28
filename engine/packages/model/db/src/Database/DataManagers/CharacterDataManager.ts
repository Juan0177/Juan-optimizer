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
import { DataManager } from '../DataManager'
import type { IGO, ImportResult } from '../exim'

export interface ICachedCharacter extends ICharacter {
  equippedArtifacts: Record<ArtifactSlotKey, string>
  equippedWeapon: string
}

/** A character as it is saved: without what the other managers say of it (its gear) */
const savedCharacter = ({
  key,
  level,
  ascension,
  talent,
  constellation,
}: ICharacter): ICharacter => ({ key, level, ascension, talent, constellation })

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
    return savedCharacter(char)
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

  triggerCharacter(key: LocationCharacterKey, reason: TriggerString) {
    if (key === 'Traveler')
      allTravelerKeys.forEach((ck) => this.trigger(ck, reason, this.get(ck)))
    else this.trigger(key, reason, this.get(key))
  }
  protected override *importSteps(
    good: IGOOD & IGO,
    { characters: counter, ignoreDups, keepCharNotInImport }: ImportResult
  ): Generator<void> {
    const before = this.keys
    counter.beforeMerge = before.length
    const entries = good.characters
    if (!Array.isArray(entries) || !entries.length)
      return yield* this.missingSteps(before, true, counter)
    counter.import = entries.length

    const saved = (char: ICharacter) => JSON.stringify(savedCharacter(char))
    const inFile = new Set<CharacterKey>()
    for (const entry of entries) {
      const here = this.get(entry?.key)
      const char = this.validate({ ...here, ...entry })
      if (char) {
        inFile.add(char.key)
        if (here && saved(here) === saved(char)) counter.unchanged.push(char)
        else {
          this.set(char.key, char)
          if (here) counter.changed.push(char)
        }
      } else counter.invalid.push(entry)
      yield
    }
    // (Somnia is not in the game: only our own files have it)
    yield* this.missingSteps(
      before.filter((key) => key !== 'Somnia' && !inFile.has(key)),
      keepCharNotInImport || ignoreDups,
      counter
    )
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
