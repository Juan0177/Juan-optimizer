import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** Where players know them by another name than the game's data */
const CALLED: Partial<Record<CharacterKey, string>> = { Anastasya: 'tsaritsa' }

/** A character's guide, from the site's root: one of the static pages (apps/frontend/seo) */
export function guidePath(key: CharacterKey) {
  const words = key
    .replace(/^Traveler(.+)/, '$1Traveler')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
  return `${CALLED[key] ?? words.toLowerCase()}/`
}
