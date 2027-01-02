/**
 * A browser's language tag up to what no tag may have: some give the system's own locale
 * (`en-US@posix`, `en_US.UTF-8`), and everything that writes dates or lists throws on it
 */
export const languageTag = (locale: string) =>
  locale.replace(/_/g, '-').match(/^[a-z\d]+(-[a-z\d]+)*/i)?.[0] ?? ''

/** The site's code for a browser's language tag: its Chinese files are `chs` and `cht`, not `zh` */
export function siteLanguage(tag: string) {
  if (!/^zh\b/i.test(tag)) return tag
  if (/hans/i.test(tag)) return 'chs'
  return /hant|\b(tw|hk|mo)\b/i.test(tag) ? 'cht' : 'chs'
}

/** The page's `lang` for a site language: picks the right Chinese and Japanese glyphs */
export function htmlLang(language: string) {
  return { chs: 'zh-Hans', cht: 'zh-Hant' }[language] ?? language
}

/** Is the language written from right to left? */
export const isRightToLeft = (language: string) => /^ar\b/.test(language)
/** The page's `dir` for it */
export const directionOf = (language: string) =>
  isRightToLeft(language) ? 'rtl' : 'ltr'

/**
 * The locale to write dates in: the language's own, in the browser's variant of it if it has one
 * (`pt-PT`, `zh-TW`). In English, the browser's settings.
 */
export function dateLocale(language: string) {
  if (language === 'en') return undefined
  const own = typeof navigator === 'undefined' ? [] : navigator.languages
  return (
    own
      ?.map(languageTag)
      .find((tag) => siteLanguage(tag).split('-')[0] === language) ??
    htmlLang(language)
  )
}
