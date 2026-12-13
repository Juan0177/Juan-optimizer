import changelog from './changelog.json'
import { hasNotes, type Release } from './types'

// NOTE: the production build of apps/frontend replaces this module (plugin `go-changelog-summary`
// in apps/frontend/vite.config.mts): the first page is inlined and every later page is its own
// chunk, so the dialog downloads older releases only as the reader scrolls to them.
const noted = (changelog as readonly Release[]).filter(hasNotes)

/** Releases with notes per page of the Changelog dialog */
export const PAGE_SIZE = 10

/** The newest releases with notes, shown as the dialog opens */
export const firstPage: readonly Release[] = noted.slice(0, PAGE_SIZE)

/** How many pages of releases with notes there are */
export const pageCount = Math.ceil(noted.length / PAGE_SIZE)

/** Page `page` (0 is `firstPage`) of releases with notes, newest first */
export const loadPage = async (page: number): Promise<readonly Release[]> =>
  noted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
