import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import Backend from 'i18next-http-backend'
import { initReactI18next } from 'react-i18next'
import { bootEnLocales } from './bootLocales'
import { addEnglishFallback } from './englishFallback'
import { LOCALE_LOAD_PATH, localeLoadPath } from './localeLoadPath'
import { rightToLeftText } from './rightToLeftText'
import {
  directionOf,
  htmlLang,
  languageTag,
  siteLanguage,
} from './siteLanguage'

// Probably a way to auto-populate this.
export const languageCodeList = [
  'ar',
  'chs',
  'cht',
  'de',
  'en',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'pl',
  'pt',
  'ru',
  'th',
  'tr',
  'uk',
  'vi',
]

/** Content hash of the locale files, set by the frontend build (apps/frontend/vite.config.mts). */
declare const __GO_LOCALES_VERSION__: string | undefined

// juanlab: italiano come lingua predefinita, se l'utente non ne ha ancora scelta una
try {
  if (!localStorage.getItem('i18nextLng'))
    localStorage.setItem('i18nextLng', 'it')
} catch {
  // senza localStorage resta il rilevamento automatico
}
// `typeof` keeps this safe where no build defines it (tests, other apps)
const localesVersion =
  typeof __GO_LOCALES_VERSION__ === 'string' ? __GO_LOCALES_VERSION__ : ''
/** The namespaces each language has no file for, set by the frontend build: never requested */
declare const __GO_LOCALES_MISSING__: Record<string, string[]> | undefined
const localesMissing =
  typeof __GO_LOCALES_MISSING__ === 'object' ? __GO_LOCALES_MISSING__ : {}

/** Where a namespace's English texts are, for a worker: it has no i18next */
export const englishTextUrl = (ns: string) =>
  `${LOCALE_LOAD_PATH.replace('{{lng}}', 'en').replace('{{ns}}', ns)}${localesVersion && `?v=${localesVersion}`}`

const isHomeRoute =
  typeof location === 'undefined' ||
  !location.hash ||
  location.hash === '#' ||
  location.hash === '#/' ||
  location.hash.startsWith('#/?')

addEnglishFallback(i18n)

const languageDetector = new LanguageDetector()
const detect = languageDetector.detect.bind(languageDetector)
languageDetector.detect = (order) =>
  [detect(order) ?? []].flat().map((tag) => siteLanguage(languageTag(tag)))

i18n.on('languageChanged', (language) => {
  if (typeof document === 'undefined') return
  document.documentElement.lang = htmlLang(language)
  document.documentElement.dir = directionOf(language)
})

/**
 * @see: https://www.i18next.com/translation-function/essentials
 * @see: https://react.i18next.com/latest/using-with-hooks
 */
i18n
  // load translation using http ->
  // see /public/locales (i.e. https://github.com/i18next/react-i18next/tree/master/example/react/public/locales)
  // learn more: https://github.com/i18next/i18next-http-backend
  .use(Backend)
  // pass the i18n instance to react-i18next.
  .use(initReactI18next)
  // detect user language
  // learn more: https://github.com/i18next/i18next-browser-languageDetector
  .use(languageDetector)
  .use(rightToLeftText)
  // Configure localization.
  .init({
    // debug: process.env.NODE_ENV === "development",
    // Use English strings by default, if the current language does not include
    // the specified string.
    fallbackLng: 'en',
    supportedLngs: languageCodeList,
    // fallbackLng: 'dev', // Switch to this to force the fallback value on missing strings.
    ...(bootEnLocales
      ? {
          resources: { en: bootEnLocales },
          partialBundledLanguages: true,
        }
      : {}),

    // Namespaces needed for the first paint (loaded in parallel when not already bundled).
    // Other namespaces (charNames_gen, keymap, languages, page_error, ...) load on demand or
    // during idle prefetch so they never block startup.
    ns: isHomeRoute ? ['ui', 'page_home'] : ['ui'],
    // Specify the default namespace.
    defaultNS: 'ui',

    // Only use the language code, skipping the region code.
    // For example, en-US becomes simply en.
    load: 'languageOnly',

    returnNull: false,

    postProcess: rightToLeftText.name,

    // (by default it reads 10 at a time: a team's page needs some 30 small files)
    maxParallelReads: 100,

    backend: {
      // Path to load localization data from (none for a namespace the language has no file for:
      // its English shows, without a request that fails)
      loadPath: localeLoadPath(localesMissing),
      // The locale files have no hash in their names and the service worker serves them
      // stale-while-revalidate: a new version in the URL makes the first visit after a deploy that
      // changed any text fetch it fresh.
      queryStringParams: localesVersion ? { v: localesVersion } : {},
    },
    interpolation: {
      escapeValue: false, //react does interlopation already
      skipOnVariables: false, // Enables passing nested interpolation
    },
  })
// Browsers know no `chs` and `cht`: they would count in their own language, with forms Chinese lacks
const plurals = i18n.services.pluralResolver
const pluralRule = plurals.getRule.bind(plurals)
plurals.getRule = (code: string, options?: object) =>
  pluralRule(htmlLang(code), options)

i18n.services.formatter?.add('percent', (value, _lng, options) => {
  return (value * 100).toFixed(options.fixed)
})
i18n.services.formatter?.add('fixed', (value, _lng, options) => {
  return value.toFixed(options.fixed)
})
console.log('i18n initialized')

/**
 * Start loading translation namespaces in parallel, without suspending.
 *
 * Components suspend on their namespace one at a time (a list of artifact cards fetches one
 * artifact set's namespace per round trip), so calling this with everything a page will need,
 * before it renders, saves several network round trips. Safe to call during render: already
 * loaded or in-flight namespaces are not requested again.
 */
export function preloadNamespaces(namespaces: Iterable<string>) {
  const load = () => {
    const missing = [...new Set(namespaces)].filter(
      (ns) => !i18n.hasLoadedNamespace(ns)
    )
    if (missing.length) i18n.loadNamespaces(missing)
  }
  // Before init finishes, extra namespaces would delay initialization (and the first render).
  if (i18n.isInitialized) return load()
  const onInit = () => {
    i18n.off('initialized', onInit)
    load()
  }
  i18n.on('initialized', onInit)
}

export { i18n }
