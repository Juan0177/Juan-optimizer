export const LOCALE_LOAD_PATH = './assets/locales/{{lng}}/{{ns}}.json'

/** The game's own text (names, talents, effects), which it does not have in every language */
export const ALL_GAME_TEXT = '*_gen'

/**
 * i18next-http-backend's `loadPath`, given the namespaces each language lacks: none for those
 * (nothing is requested, the namespace loads empty and its English shows), else the file's path.
 * `*_gen` stands for all of the game's text, but for what the language has: `!statKey_gen`.
 */
export function localeLoadPath(missing: Record<string, readonly string[]>) {
  const lacks = new Map(
    Object.entries(missing).map(([lng, namespaces]) => [
      lng,
      new Set(namespaces),
    ])
  )
  const isMissing = (lng: string, ns: string) => {
    const its = lacks.get(lng)
    return (
      !!its &&
      (its.has(ns) ||
        (ns.endsWith('_gen') && its.has(ALL_GAME_TEXT) && !its.has(`!${ns}`)))
    )
  }
  return (lngs: string[], namespaces: string[]) =>
    lngs.every((lng) => namespaces.every((ns) => isMissing(lng, ns)))
      ? ''
      : LOCALE_LOAD_PATH
}
