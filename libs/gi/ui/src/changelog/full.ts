import changelog from './changelog.json'
import { hasNotes, type Release } from './types'

/** Every release, newest first (tools/site/release.mjs adds one at each deploy) */
export const releases: readonly Release[] = changelog

/** The releases the changelog shows: the ones with notes, newest first */
export const notedReleases: readonly Release[] = releases.filter(hasNotes)
