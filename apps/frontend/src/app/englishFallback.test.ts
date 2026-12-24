import { addEnglishFallback } from '@genshin-optimizer/gi/i18n'
import type { ReadCallback } from 'i18next'
import { createInstance } from 'i18next'
import { describe, expect, it } from 'vitest'

/** Shown in `lng`, the way the site is set up: each file arrives when `arrive` is called for it */
async function site(lng: string) {
  const waiting = new Map<string, ReadCallback>()
  const i18n = createInstance()
  addEnglishFallback(i18n)
  await i18n
    .use({
      type: 'backend',
      init: () => {},
      read: (language: string, ns: string, callback: ReadCallback) => {
        if (ns === 'ui') callback(null, {})
        else waiting.set(`${language}/${ns}`, callback)
      },
    })
    .init({ lng, fallbackLng: 'en', ns: 'ui', defaultNS: 'ui' })
  const arrive = async (file: string, texts: object | null) => {
    waiting.get(file)!(texts ? null : new Error('not found'), texts ?? false)
    await Promise.resolve()
  }
  return { i18n, arrive }
}

describe('a text the shown language does not have', () => {
  it.each([
    'en',
    'ru',
    'fr',
    'ja',
  ])('has its English forms for a count in %s', async (lng) => {
    const { i18n } = await site(lng)
    const t = i18n.getFixedT(null, 'ui')
    const hits = (count: number) =>
      t('hits', {
        defaultValue_one: '{{count}} hit',
        defaultValue_other: '{{count}} hits',
        count,
      })
    expect([0, 1, 3, 12, 21].map(hits)).toEqual([
      '0 hits',
      '1 hit',
      '3 hits',
      '12 hits',
      '21 hits',
    ])
  })

  it("waits for the English file when the language's own comes first", async () => {
    const { i18n, arrive } = await site('de')
    let loaded = false
    void i18n.loadNamespaces('talents').then(() => {
      loaded = true
    })
    await arrive('de/talents', { burst: 'Explosion' })
    expect(i18n.hasLoadedNamespace('talents')).toBe(false)
    expect(loaded).toBe(false)

    await arrive('en/talents', { burst: 'Burst', seal: 'Sealed' })
    expect(i18n.hasLoadedNamespace('talents')).toBe(true)
    expect(loaded).toBe(true)
    const t = i18n.getFixedT(null, 'talents')
    expect([t('burst'), t('seal')]).toEqual(['Explosion', 'Sealed'])
  })

  it('does not wait for an English file that fails', async () => {
    const { i18n, arrive } = await site('de')
    void i18n.loadNamespaces('talents')
    await arrive('de/talents', { burst: 'Explosion' })
    await arrive('en/talents', null)
    expect(i18n.hasLoadedNamespace('talents')).toBe(true)
  })
})
