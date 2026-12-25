import type {
  LocationCharacterKey,
  LocationKey,
} from '@genshin-optimizer/gi/consts'

/**
 * Who wears the gear of an imported file: whoever the file says, or whoever does here where the
 * file names nobody at all. With `charsBefore` (the import keeps what is equipped here) always
 * whoever does here; the file tells it only of characters it adds, who have nothing here to lose.
 */
export function importWearers(
  pieces: readonly ({ location?: LocationKey } | null | undefined)[],
  charsBefore: ReadonlySet<LocationCharacterKey> | undefined
) {
  const byFile = !charsBefore && pieces.some((piece) => piece?.location)
  return {
    byFile,
    /** A piece's wearer, by the file's and that of the one it matches here (none: a new piece) */
    wearer: (inFile: LocationKey, here?: LocationKey): LocationKey => {
      if (!charsBefore) return byFile || here === undefined ? inFile : here
      if (here || !inFile) return here ?? ''
      return charsBefore.has(inFile) ? '' : inFile
    },
    /**
     * Which of the pieces here that match one of the file is that one: the file's wearer's (sorted
     * first), else the one that is worn, as the others may be deleted
     */
    match: <T extends { location: LocationKey }>(alike: readonly T[]): T =>
      (!byFile && alike.find(({ location }) => location)) || alike[0],
  }
}
