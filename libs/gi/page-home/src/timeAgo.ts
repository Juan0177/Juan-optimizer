const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]
/** The app's names for the languages a browser knows by others */
const LOCALES: Record<string, string> = { chs: 'zh-Hans', cht: 'zh-Hant' }

/** "2 hours ago", "yesterday", "now", in the reader's language */
export function timeAgo(at: number, language = 'en', now = Date.now()) {
  const format = new Intl.RelativeTimeFormat(LOCALES[language] ?? language, {
    numeric: 'auto',
  })
  const seconds = Math.max(0, (now - at) / 1000)
  const [unit, size] = UNITS.find(([, size]) => seconds >= size) ?? [
    'second' as const,
    Number.POSITIVE_INFINITY,
  ]
  return format.format(-Math.floor(seconds / size), unit)
}
