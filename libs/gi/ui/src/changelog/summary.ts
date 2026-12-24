import changelog from './changelog.json'
import { hasNotes, type NewestNotes, newestNotes, type Release } from './types'

// NOTE: the production build of apps/frontend replaces this module with the precomputed summary
// (plugin `go-changelog-summary` in apps/frontend/vite.config.mts), so the footer and home page
// never download the full ~125 kB changelog history until a user actually opens the dialog.
const releases: readonly Release[] = changelog

const { version, date } = releases[0]

/** The release this build is (the footer's version) */
export const currentRelease = { version, date }

/** "What's new" */
export const whatsNew: NewestNotes[] = newestNotes(releases)

/** Whether there are releases with notes before the newest one */
export const hasEarlierReleases = releases.filter(hasNotes).length > 1
