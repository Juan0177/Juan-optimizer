// @vitest-environment node
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
// biome-ignore lint/style/noRestrictedImports: as in shell.mts
import { isApp } from '../../../libs/gi/usage/src/browser'
import { characterPath, loadCharacters } from './characters.mts'
import { ENGLISH, LANGUAGES } from './language.mts'
import { folderOf, KEEP_SOURCE, LEAVE_WWW, page } from './shell.mts'

/** Opens an address as a browser does: the two scripts in a page's head, and where they lead */
function open(
  address: string,
  referrer = '',
  saved: Record<string, string> = {}
) {
  const kept: Record<string, string> = {}
  const show = (url: string, from: string): string => {
    const at = new URL(url)
    let next: string | undefined
    let shown = url
    const isWww = at.hostname.startsWith('www.')
    const stored = isWww ? {} : saved
    const page = {
      URL,
      document: { referrer: from },
      stop: vi.fn(),
      history: {
        state: null,
        replaceState: (_: unknown, __: string, to: string) => {
          shown = new URL(to, url).href
        },
      },
      location: {
        ...{ href: at.href, host: at.host, hostname: at.hostname },
        ...{ pathname: at.pathname, search: at.search, hash: at.hash },
        replace: (to: URL) => {
          next = String(to)
        },
      },
      localStorage: {
        length: Object.keys(stored).length,
        getItem: (key: string) => stored[key] ?? null,
      },
      sessionStorage: {
        setItem: (key: string, value: string) => {
          kept[key] = value
        },
      },
    }
    for (const script of [LEAVE_WWW, KEEP_SOURCE]) {
      runInNewContext(script.replace(/<\/?script>/g, ''), page)
      if (next) return show(next, `${at.origin}/`)
    }
    return shown
  }
  return { shown: show(address, referrer), kept: kept['stellar-from'] }
}
const SITE = 'https://site.test'

describe('the site whose link was followed', () => {
  it('is kept for the app', () => {
    expect(open(`${SITE}/teams/`, 'https://www.google.com/')).toEqual({
      ...{ shown: `${SITE}/teams/`, kept: '"google.com"' },
    })
  })

  it('goes along to the address without www, and out of it again', () => {
    for (const at of ['/', '/?a=b%20c', '/teams/?a=1#x', '/#/teams/t1'])
      expect(open(`https://www.site.test${at}`, 'https://t.co/abc')).toEqual({
        ...{ shown: `${SITE}${at}`, kept: '"t.co"' },
      })
  })

  it('is not this site, with www or without', () => {
    for (const from of ['', `${SITE}/mcp/`, 'https://www.site.test/'])
      for (const at of [`${SITE}/teams/`, 'https://www.site.test/teams/'])
        expect(open(at, from)).toEqual({
          ...{ shown: `${SITE}/teams/`, kept: undefined },
        })
  })

  it('is not kept in a browser that is not counted', () => {
    const from = 'https://t.co/abc'
    expect(open(`${SITE}/?notrack`, from).kept).toBeUndefined()
    expect(open('https://www.site.test/?notrack', from)).toEqual({
      ...{ shown: `${SITE}/?notrack`, kept: undefined },
    })
    expect(
      open(`${SITE}/`, from, { 'stellar-notrack': '1' }).kept
    ).toBeUndefined()
  })
})

describe('the counter of the pages', () => {
  const opts = { siteUrl: `${SITE}/`, siteName: 'Stellar Optimizer' }

  it('knows the app’s pages from all others', () => {
    for (const { lang } of LANGUAGES)
      expect(isApp(`/${folderOf(lang)}`), lang).toBe(true)
    for (const character of loadCharacters(opts))
      expect(isApp(`/${characterPath(character)}`), character.name).toBe(false)
    for (const path of ['/mcp/', '/faq/', '/teams/', '/fr/teams/'])
      expect(isApp(path), path).toBe(false)
  })

  it('has the page’s address in English, and comes after what switches it off', () => {
    const html = page({
      opts: { ...opts, bodyEndHtml: '<script>off()</script>' },
      language: { ...ENGLISH, lang: 'fr', folder: 'fr/' },
      ...{ path: 'guides/', title: '', description: '', body: '' },
      breadcrumb: [{ name: '', path: '' }],
    })
    expect(html).toMatch(
      /<script>off\(\)<\/script><script data-page="guides\/">.+<\/script>\n<\/body>/
    )
  })
})

it('has the script that knows the chosen fight before a page’s own, which asks for it', () => {
  const own = '<script type="module" src="calculator.js"></script>'
  const pageOf = (drawn?: string) =>
    page({
      opts: { siteUrl: `${SITE}/`, siteName: 'Stellar Optimizer' },
      language: ENGLISH,
      ...{ path: 'genshin-dps-calculator/', title: '', description: '' },
      ...{ body: '72,018', drawn, head: own },
      breadcrumb: [{ name: '', path: '' }],
    })
  const html = pageOf('72,018 48,059')
  const [before = '', after] = html.split(own)
  expect(before).toContain('numbers.bin')
  expect(after).not.toContain('numbers.bin')
  expect(pageOf()).not.toContain('numbers.bin')
})
