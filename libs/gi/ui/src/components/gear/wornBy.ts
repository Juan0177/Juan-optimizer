import type { LocationCharacterKey } from '@genshin-optimizer/gi/consts'

/** Whose gear a list shows, as its filters are saved: `locations` count without `showEquipped` */
export interface WornBy {
  showEquipped: boolean
  showInventory: boolean
  locations: LocationCharacterKey[]
}
/** What a player chose of it; nothing: everything is shown */
export interface WornByChoice {
  equipped: boolean
  unequipped: boolean
  characters: LocationCharacterKey[]
}

export function wornByChoice(saved: WornBy): WornByChoice {
  const { showEquipped, showInventory, locations } = saved
  const all = showEquipped && showInventory
  return {
    equipped: showEquipped && !all,
    unequipped: showInventory && !all,
    characters: showEquipped ? [] : locations,
  }
}

export function savedWornBy(choice: WornByChoice): WornBy {
  const { equipped, unequipped, characters } = choice
  return equipped === unequipped && (equipped || !characters.length)
    ? { showEquipped: true, showInventory: true, locations: [] }
    : {
        showEquipped: equipped,
        showInventory: unequipped,
        locations: characters,
      }
}

/** How many of its filters are on */
export function wornByCount(saved: WornBy) {
  const { showEquipped, showInventory } = saved
  if (showEquipped && showInventory) return 0
  const { characters } = wornByChoice(saved)
  // (nothing let through at all, as filters saved earlier can: one is on)
  const some = showEquipped || showInventory || !characters.length
  return Number(some) + Number(!!characters.length)
}
