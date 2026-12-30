import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  RefinementKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initCharTC,
  toBuildTc,
} from '@genshin-optimizer/gi/db'
import { AgentError } from './catalog/types'
import type { AgentNames } from './names'
import type { AskedMember } from './team'
import { twoDecimals } from './team'

/** What a character of the player's has on */
export interface Worn {
  character: ICachedCharacter
  weapon?: ICachedWeapon
  artifacts: Partial<Record<ArtifactSlotKey, ICachedArtifact>>
}

export function wornBy(
  database: ArtCharDatabase,
  key: CharacterKey
): Worn | undefined {
  const character = database.chars.get(key)
  if (!character) return undefined
  const weapon = database.weapons.get(character.equippedWeapon)
  return {
    character,
    ...(weapon && { weapon }),
    artifacts: Object.fromEntries(
      allArtifactSlotKeys.flatMap((slot) => {
        const artifact = database.arts.get(character.equippedArtifacts[slot])
        return artifact ? [[slot, artifact]] : []
      })
    ),
  }
}

export const isEmptyInventory = (database: ArtCharDatabase) =>
  !database.chars.keys.length && !database.arts.keys.length

/** What the player has of a character, or why there is nothing */
export function wornOrError(
  database: ArtCharDatabase,
  key: CharacterKey,
  names: AgentNames
): Worn {
  const worn = wornBy(database, key)
  if (worn) return worn
  throw new AgentError(
    isEmptyInventory(database)
      ? 'No characters are loaded yet. Call load_inventory with the player’s UID or GOOD file first.'
      : `${names.characterName(key)} is not among the loaded characters (a UID only brings those on the in-game showcase).`
  )
}

/** A member as the player has it: its levels, its weapon, its artifacts */
export function equippedMember(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  names: AgentNames
): AskedMember {
  const { character, weapon, artifacts } = wornOrError(
    database,
    characterKey,
    names
  )
  const { level, ascension, constellation, talent } = character
  const { artifact } = toBuildTc(
    initCharTC(characterKey, weapon?.key ?? 'DullBlade'),
    weapon,
    Object.values(artifacts)
  )
  const { sets, slots, substats } = artifact
  return {
    characterKey,
    level,
    ascension,
    constellation,
    talent: { auto: talent.auto, skill: talent.skill, burst: talent.burst },
    build: {
      ...(weapon && {
        weapon: {
          key: weapon.key,
          refinement: weapon.refinement as RefinementKey,
          level: weapon.level,
          ascension: weapon.ascension,
        },
      }),
      sets: sets as Partial<Record<ArtifactSetKey, number>>,
      mains: {
        sands: slots.sands.statKey,
        goblet: slots.goblet.statKey,
        circlet: slots.circlet.statKey,
      },
      substats: Object.fromEntries(
        Object.entries(substats.stats).flatMap(([key, value]) =>
          value ? [[key, twoDecimals(value)]] : []
        )
      ) as Partial<Record<SubstatKey, number>>,
      pieces: Object.fromEntries(
        allArtifactSlotKeys.map((slot) => {
          const worn = artifacts[slot]
          return [
            slot,
            worn
              ? { rarity: worn.rarity, level: worn.level }
              : { rarity: 3, level: 0 },
          ]
        })
      ),
    },
  }
}

/** The slots a character of the player's wears nothing in */
export const emptySlots = (database: ArtCharDatabase, key: CharacterKey) =>
  allArtifactSlotKeys.filter((slot) => !wornBy(database, key)?.artifacts[slot])

/** The player's characters and gear in a database of their own: a run there changes nothing here */
export function inventoryCopy(database: ArtCharDatabase) {
  const entries = Object.fromEntries(
    database.storage.entries.filter(
      ([key]) => !key.startsWith('team') && !key.startsWith('teamchar_')
    )
  )
  return new ArtCharDatabase(database.dbIndex, new SandboxStorage(entries))
}

/** Whoever wears a piece or weapon, by the loaded characters' names */
export const wearerName = (location: string, names: AgentNames) => {
  if (!location) return undefined
  const wearer = names.characters.find(
    ({ characterKey }) => charKeyToLocCharKey(characterKey) === location
  )
  return wearer?.name.replace(/ \(.*/, '') ?? location
}
