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
  BuildTc,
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
import type { AgentHost } from './context'
import type { AgentNames } from './names'
import type { AskedBuild, AskedMember } from './team'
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

/** Said where the player's data is asked for and there is none */
export const nothingLoaded = ({ howToLoad }: AgentHost) =>
  new AgentError(
    `Nothing of the player's is here yet. ${howToLoad ?? 'Call load_inventory with their UID or a GOOD file first (a UID only brings what is on their in-game showcase).'}`
  )

/** What the player has of a character, or why there is nothing */
export function wornOrError(
  host: AgentHost,
  key: CharacterKey,
  names: AgentNames
): Worn {
  const worn = wornBy(host.database, key)
  if (worn) return worn
  throw isEmptyInventory(host.database)
    ? nothingLoaded(host)
    : new AgentError(
        `${names.characterName(key)} is not among the player's characters here${host.howToLoad ? '' : ' (a UID only brings those on the in-game showcase)'}.`
      )
}

/** A theorycraft build as an agent gives one; `isWorn`: slots without a piece count nothing */
export function askedBuildOf(
  { weapon, artifact, directStats }: BuildTc,
  isWorn: (slot: ArtifactSlotKey) => boolean = () => true
): AskedBuild {
  const { sets, slots, substats } = artifact
  const { key, refinement, level, ascension } = weapon
  return {
    weapon: { key, refinement: refinement as RefinementKey, level, ascension },
    sets: sets as Partial<Record<ArtifactSetKey, number>>,
    mains: {
      sands: slots.sands.statKey,
      goblet: slots.goblet.statKey,
      circlet: slots.circlet.statKey,
    },
    substats: Object.fromEntries(
      Object.entries(substats.stats).flatMap(([stat, value]) =>
        value ? [[stat, twoDecimals(value)]] : []
      )
    ) as Partial<Record<SubstatKey, number>>,
    pieces: Object.fromEntries(
      allArtifactSlotKeys.map((slot) => {
        const { rarity, level } = slots[slot]
        return [
          slot,
          isWorn(slot) ? { rarity, level } : { rarity: 3, level: 0 },
        ]
      })
    ),
    ...(directStats && { stats: directStats.totals }),
  }
}

/** A member as the player has it: its levels, its weapon, its artifacts */
export function equippedMember(
  host: AgentHost,
  characterKey: CharacterKey,
  names: AgentNames
): AskedMember {
  const { character, weapon, artifacts } = wornOrError(
    host,
    characterKey,
    names
  )
  const { level, ascension, constellation, talent } = character
  const { weapon: _none, ...build } = askedBuildOf(
    toBuildTc(
      initCharTC(characterKey, weapon?.key ?? 'DullBlade'),
      weapon,
      Object.values(artifacts)
    ),
    (slot) => !!artifacts[slot]
  )
  return {
    characterKey,
    level,
    ascension,
    constellation,
    talent: { auto: talent.auto, skill: talent.skill, burst: talent.burst },
    build: {
      ...build,
      ...(weapon && {
        weapon: {
          key: weapon.key,
          refinement: weapon.refinement as RefinementKey,
          level: weapon.level,
          ascension: weapon.ascension,
        },
      }),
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
