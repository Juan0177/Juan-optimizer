/**
 * The bonuses the Traveler's quests and statues give, as the sheets' switches (owner "Traveler"):
 * the simulator takes all of them as unlocked, as gcsim's `TravelerStoryBuffs` does
 */
export const TRAVELER_STORY: readonly string[] = [
  'bonusCanned',
  'bonusSkirk1',
  'bonusSkirk2',
  'bonusSkirk3',
  'lockedPassive',
  ...['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'].map(
    (element) => `traveler${element}`
  ),
]
