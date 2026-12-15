export const LOCALE_LOAD_PATH = './assets/locales/{{lng}}/{{ns}}.json'

/**
 * i18next-http-backend's `loadPath`, given the namespaces each language lacks: none for those
 * (nothing is requested, the namespace loads empty and its English shows), else the file's path
 */
export function localeLoadPath(missing: Record<string, readonly string[]>) {
  const lacks = new Map(
    Object.entries(missing).map(([lng, namespaces]) => [
      lng,
      new Set(namespaces),
    ])
  )
  return (lngs: string[], namespaces: string[]) =>
    lngs.every((lng) => namespaces.every((ns) => lacks.get(lng)?.has(ns)))
      ? ''
      : LOCALE_LOAD_PATH
}
