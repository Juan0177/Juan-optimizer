/**
 * One release: what it brought users, in plain language (the GitHub release notes say the same).
 * A release with no notes changed nothing users notice (a maintenance deploy): it has a version
 * and a GitHub release, but the app's changelog leaves it out.
 */
export type Release = {
  version: string
  /** YYYY-MM-DD */
  date: string
  title?: string
  new?: string[]
  improved?: string[]
  fixed?: string[]
}

/** Whether `release` brought anything users notice */
export const hasNotes = (release: Release) =>
  !!(release.new?.length || release.improved?.length || release.fixed?.length)

/** A release's part of the newest notes; `more` is how many of its notes are left out */
export type NewestNotes = Pick<Release, 'version' | 'date' | 'title'> & {
  notes: string[]
  more: number
}

/** The newest `count` notes, by release: a small release is followed by the one before it */
export function newestNotes(
  releases: readonly Release[],
  count = 3
): NewestNotes[] {
  const newest: NewestNotes[] = []
  let left = count
  for (const release of releases.filter(hasNotes)) {
    if (left <= 0) break
    const { version, date, title, improved = [], fixed = [] } = release
    const all = [...(release.new ?? []), ...improved, ...fixed]
    const notes = all.slice(0, left)
    left -= notes.length
    newest.push({
      version,
      date,
      title,
      notes,
      more: all.length - notes.length,
    })
  }
  return newest
}

export const RELEASES_URL =
  'https://github.com/s-naveen/stellar-optimizer/releases'
export const releaseUrl = (version: string) => `${RELEASES_URL}/tag/v${version}`
