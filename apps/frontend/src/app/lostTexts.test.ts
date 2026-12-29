import { askForLostTexts } from '@genshin-optimizer/gi/i18n'
import { createInstance } from 'i18next'

/** An i18next whose files come as `answer` says, as the site has it */
async function setup(answer: (language: string, namespace: string) => unknown) {
  const read = vi.fn(
    (
      language: string,
      namespace: string,
      callback: (error: unknown, texts?: unknown) => void
    ) => {
      const texts = answer(language, namespace)
      if (texts instanceof Error || typeof texts === 'string')
        callback(texts, false)
      else callback(null, texts)
    }
  )
  const i18n = createInstance()
  askForLostTexts(i18n)
  void i18n
    .use({ type: 'backend', init: () => {}, read } as never)
    .init({ lng: 'de', fallbackLng: 'en', ns: ['page'], defaultNS: 'page' })
  await vi.advanceTimersByTimeAsync(0)
  const drawn = vi.fn()
  i18n.on('languageChanged', drawn)
  return { i18n, read, drawn }
}
// (as Safari says it)
const cut = new TypeError('Load failed')

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('asks again for texts that did not arrive, and has them drawn', async () => {
  let isBack = false
  const { i18n, read, drawn } = await setup((language) =>
    isBack ? { title: `${language} title` } : cut
  )
  expect(i18n.t('title')).toBe('title')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(i18n.t('title')).toBe('title')
  expect(drawn).not.toHaveBeenCalled()
  // (after 0.35 s, 0.7 s … then every 10 s, for both languages)
  const tries = read.mock.calls.length
  expect(tries).toBeGreaterThan(10)
  expect(tries).toBeLessThan(30)

  isBack = true
  await vi.advanceTimersByTimeAsync(10_000)
  expect(i18n.t('title')).toBe('de title')
  expect(drawn).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(read).toHaveBeenCalledTimes(tries + 2)
})

it('keeps what is on the page while it asks', async () => {
  const { i18n } = await setup(() => cut)
  for (let i = 0; i < 20; i++) {
    await vi.advanceTimersByTimeAsync(170)
    expect(i18n.hasLoadedNamespace('page')).toBe(true)
  }
})

it('waits while the page is out of sight or offline', async () => {
  const { read } = await setup(() => cut)
  const sight = vi.spyOn(document, 'visibilityState', 'get')
  const line = vi.spyOn(navigator, 'onLine', 'get')
  const tries = read.mock.calls.length
  sight.mockReturnValue('hidden')
  await vi.advanceTimersByTimeAsync(60_000)
  sight.mockReturnValue('visible')
  line.mockReturnValue(false)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(read).toHaveBeenCalledTimes(tries)
  line.mockReturnValue(true)
  await vi.advanceTimersByTimeAsync(350)
  expect(read).toHaveBeenCalledTimes(tries + 2)
})

it('does not ask for a file there is none of', async () => {
  const { read } = await setup(() => 'failed loading /x.json; status code: 404')
  const tries = read.mock.calls.length
  await vi.advanceTimersByTimeAsync(60_000)
  expect(read).toHaveBeenCalledTimes(tries)
})
