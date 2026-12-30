const BROWSERS: [name: string, form: RegExp][] = [
  ['Edge', /Edg(e|A|iOS)?\//],
  ['Opera', /OPR\/|OPiOS\//],
  ['Samsung Internet', /SamsungBrowser\//],
  ['Firefox', /Firefox\/|FxiOS\//],
  ['Chrome', /Chrome\/|CriOS\//],
  ['Safari', /Safari\//],
]
const SYSTEMS: [name: string, form: RegExp][] = [
  ['iPhone', /iPhone|iPod/],
  ['iPad', /iPad/],
  ['Android', /Android/],
  ['Windows', /Windows/],
  ['ChromeOS', /CrOS/],
  ['Mac', /Mac OS X|Macintosh/],
  ['Linux', /Linux/],
]

/** What this device is called on the other ones: "Chrome, Windows" */
export function deviceName({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): string {
  const nameIn = (list: [string, RegExp][]) =>
    list.find(([, form]) => form.test(userAgent))?.[0]
  const system = nameIn(SYSTEMS)
  // (an iPad says it is a Mac)
  const isTablet = system === 'Mac' && maxTouchPoints > 1
  return [nameIn(BROWSERS), isTablet ? 'iPad' : system]
    .filter(Boolean)
    .join(', ')
}
