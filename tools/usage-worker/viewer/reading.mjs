/** How old what was read may be, unless a newer one is asked for */
const REFRESH_MS = 15 * 60_000

/** What is read again once it is old, and only when somebody asks for it */
export function reading(read) {
  let readAt = 0
  let error
  let loading
  const start = () => {
    loading ??= read()
      .then(() => {
        readAt = Date.now()
        error = undefined
      })
      .catch((e) => {
        error = String(e?.message ?? e).split('\n')[0]
      })
      .finally(() => {
        loading = undefined
      })
  }
  return {
    /**
     * What is known already (`isKnown`) is shown at once, an old one read again meanwhile. `wants`:
     * `refresh` a new one now, `settled` the one being read. `maxAge`: from when on it is old, in ms.
     */
    async ask(wants, isKnown, maxAge = REFRESH_MS) {
      if (wants === 'refresh' || Date.now() - readAt >= maxAge) start()
      if (wants || !isKnown) await loading
    },
    state: () => ({ error, readAt, isReading: !!loading }),
  }
}
