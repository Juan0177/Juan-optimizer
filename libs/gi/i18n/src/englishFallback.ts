import type { i18n as I18n } from 'i18next'

interface PluralDefaults {
  count?: unknown
  defaultValue_one?: string
  defaultValue_other?: string
}

/** The options of a text, its default in the form English has for the count */
function withEnglishPlural<T>(options: T): T {
  const defaults = options as PluralDefaults | null | undefined
  const other = defaults?.defaultValue_other
  if (other === undefined) return options
  return {
    ...options,
    defaultValue_one: undefined,
    defaultValue_other: undefined,
    defaultValue:
      defaults?.count === 1 ? (defaults.defaultValue_one ?? other) : other,
  }
}

/**
 * Has a text the shown language lacks show in English, in two cases where i18next shows its key:
 * - its default has English's two forms, and the language has others for the count (Russian's few)
 * - the language's own file is in, the English one is not yet (the key then stayed)
 */
export function addEnglishFallback(i18n: I18n) {
  const translate: (...args: never[]) => unknown = i18n.t
  const hasLoaded = i18n.hasLoadedNamespace
  const hasEnglish = (ns: string) => {
    const { backend, state } = i18n.services.backendConnector
    // (2: loaded, -1: it failed)
    return (
      !backend ||
      i18n.hasResourceBundle('en', ns) ||
      [2, -1].includes(state[`en|${ns}`])
    )
  }
  Object.assign(i18n, {
    t: (...args: never[]) => translate(...args.map(withEnglishPlural)),
    hasLoadedNamespace: (...args: Parameters<typeof hasLoaded>) =>
      hasLoaded(...args) && hasEnglish(args[0]),
  })
}
