/** Machines that load pages: nobody's visit (every browser says it is a Mozilla) */
const MACHINE =
  /bot\b|crawl|spider|slurp|headless|lighthouse|prerender|facebookexternalhit|google-inspectiontool|googleother|bingpreview|gtmetrix|ptst\/|pingdom/i

/** (those built on another one first: they name it too) */
const BROWSERS: [name: string, form: RegExp][] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /\b(?:OPR|OPT|OPX)\/(\d+)/],
  ['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
  ['Yandex', /\bYaBrowser\/(\d+)/],
  ['UC Browser', /\bUCBrowser\/(\d+)/],
  ['QQ Browser', /\bM?QQBrowser\/(\d+)/],
  ['Mi Browser', /\bMiuiBrowser\/(\d+)/],
  ['Huawei Browser', /\bHuaweiBrowser\/(\d+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['In an app', /; wv\).*\bChrome\/(\d+)/],
  ['Chrome', /\b(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /\bVersion\/(\d+)[\d.]*.*\bSafari\//],
  ['In an app', /\((?:iPhone|iPad).*\bOS (\d+)_.*AppleWebKit/],
]

const SYSTEMS: [name: string, form: RegExp][] = [
  ['Windows', /Windows NT/],
  ['ChromeOS', /\bCrOS\b/],
  ['Android', /\bAndroid\b/],
  ['iOS', /\biP(?:hone|od)\b/],
  ['iPadOS', /\biPad\b/],
  ['macOS', /\bMac OS X\b/],
  ['Linux', /\bLinux\b/],
]

export const isMachine = (agent: string) =>
  !agent.startsWith('Mozilla/') || MACHINE.test(agent)

/** The browser with its main version, the system, and the device where the page did not tell */
export function readAgent(agent: string, told = '') {
  const [browser, form] = BROWSERS.find(([, f]) => f.test(agent)) ?? []
  const system = SYSTEMS.find(([, f]) => f.test(agent))?.[0] ?? 'Other'
  return {
    browser: browser ? `${browser} ${form!.exec(agent)![1]}` : 'Other',
    // (an iPad says it is a Mac)
    os: system === 'macOS' && told === 'tablet' ? 'iPadOS' : system,
    device:
      told ||
      (/\biPad\b|\bTablet\b|\bAndroid\b(?!.*\bMobile\b)/.test(agent)
        ? 'tablet'
        : /\bMobi|\biPhone\b|\bAndroid\b/.test(agent)
          ? 'phone'
          : 'desktop'),
  }
}
