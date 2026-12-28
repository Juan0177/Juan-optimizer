/**
 * One release: what it brought users, in plain language (the GitHub release notes say the same).
 * A release with no notes changed nothing users notice (a maintenance deploy): it has a version
 * and a GitHub release, but the app's changelog leaves it out.
 */
export type Release = {
  version: string
  /** YYYY-MM-DD */
  date: string
  /** What a big release is about, in a sentence: only a big one has it (`newestNotes`) */
  title?: string
  /** (a note can start with its subject in bold: `**Team optimize.** Finds better teams.`) */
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

/** A big release is among the newest notes for this long, with this many of its own */
const BIG = { days: 30, notes: 6 }
const daysAfter = (a: Release, b: Release) =>
  (Date.parse(a.date) - Date.parse(b.date)) / 86_400_000

/**
 * The newest `count` notes, by release: a small release is followed by the one before it, and the
 * last big one (with a title) comes after them
 */
export function newestNotes(
  releases: readonly Release[],
  count = 3
): NewestNotes[] {
  const noted = releases.filter(hasNotes)
  const titled = noted.findIndex((release) => release.title)
  const big =
    titled >= 0 && daysAfter(noted[0], noted[titled]) <= BIG.days ? titled : -1
  const newest: NewestNotes[] = []
  let left = count
  for (const [i, release] of noted.entries()) {
    if (i !== big && left <= 0) {
      if (i > big) break
      continue
    }
    const { version, date, title, improved = [], fixed = [] } = release
    const all = [...(release.new ?? []), ...improved, ...fixed]
    const notes = all.slice(0, i === big ? BIG.notes : left)
    left -= notes.length
    newest.push({
      version,
      date,
      title: i === big ? title : undefined,
      notes,
      more: all.length - notes.length,
    })
    if (i === big) break
  }
  return newest
}

/** A note's subject, when it starts with one in bold, and the rest of it */
export function noteParts(note: string): { subject?: string; text: string } {
  const [, subject, text] = note.match(/^\*\*(.+?)\*\*\s*(.*)$/) ?? []
  return subject ? { subject, text } : { text: note }
}

export const RELEASES_URL =
  'https://github.com/s-naveen/stellar-optimizer/releases'
export const releaseUrl = (version: string) => `${RELEASES_URL}/tag/v${version}`
