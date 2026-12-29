import type { i18n as I18n } from 'i18next'

/** How long after a file that did not arrive it is asked for again: twice as long each time (ms) */
const FIRST_WAIT = 350
const LONGEST_WAIT = 10_000

type File = { language: string; namespace: string }

/**
 * Asks again for files of texts that did not arrive, until they do. i18next stops after 11 s, and in
 * Safari and Firefox at the first (it knows Chrome's message only): the page then showed the keys of
 * its texts until it was loaded again.
 */
export function askForLostTexts(i18n: I18n) {
  const lost = new Map<string, File>()
  let wait = FIRST_WAIT
  let isAsking = false

  /** `undefined`: it did not arrive. (Not through `reloadResources`: what shows them would suspend.) */
  const read = ({ language, namespace }: File) =>
    new Promise<object | undefined>((resolve) =>
      i18n.services.backendConnector.read(
        language,
        namespace,
        'read',
        Number.POSITIVE_INFINITY, // (its own tries: none)
        0,
        (error: unknown, texts?: object) => resolve(error ? undefined : texts)
      )
    )
  const ask = async () => {
    if (document.visibilityState !== 'hidden' && navigator.onLine) {
      const came = await Promise.all(
        [...lost].map(async ([key, file]) => {
          const texts = await read(file)
          if (!texts) return false
          i18n.addResourceBundle(file.language, file.namespace, texts)
          return lost.delete(key)
        })
      )
      // (what is on the page is drawn again)
      if (came.includes(true)) i18n.emit('languageChanged', i18n.language)
      wait = lost.size ? Math.min(wait * 2, LONGEST_WAIT) : FIRST_WAIT
    }
    isAsking = lost.size > 0
    if (isAsking) setTimeout(ask, wait)
  }
  i18n.on(
    'failedLoading',
    (language: string, namespace: string, error: unknown) => {
      // (there is no such file)
      if (/status code: 4/.test(String(error))) return
      lost.set(`${language}|${namespace}`, { language, namespace })
      if (!isAsking) setTimeout(ask, wait)
      isAsking = true
    }
  )
}
