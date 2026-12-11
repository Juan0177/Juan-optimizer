import changelog from './changelog.json'
import { hasNotes, type Release } from './types'

// NOTE: the production build of apps/frontend replaces this module with the precomputed summary
// (plugin `go-changelog-summary` in apps/frontend/vite.config.mts), so the footer and home page
// never download the full ~125 kB changelog history until a user actually opens the dialog.
const releases: readonly Release[] = changelog
const noted = releases.filter(hasNotes)

/** The release this build is (the footer's version) */
export const currentRelease: Release = releases[0]

/** The newest release with notes ("What's new") */
export const latestNotedRelease: Release = noted[0] ?? currentRelease

/** Whether there are older noted releases beyond `latestNotedRelease` */
export const hasEarlierReleases = noted.length > 1
