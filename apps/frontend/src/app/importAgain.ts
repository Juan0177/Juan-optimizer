/**
 * Runs `load`, an `import()`, and asks again for a file that did not arrive: a phone cuts what is
 * loading when the browser goes out of sight, and a page that misses a script is loaded anew. It is
 * put as text into Vite's import helper (apps/frontend/vite.config.mts), so it uses nothing from
 * outside itself.
 */
export async function importAgain<T>(load: () => Promise<T>): Promise<T> {
  const waits = [300, 2000]
  while (true) {
    try {
      return await load()
    } catch (error) {
      const failed = error as Error
      if (!/imported module|module script failed/i.test(failed?.message))
        throw error
      const wait = waits.shift()
      if (!wait) {
        // (Safari doesn't say which file)
        const [, file] = /import\(\s*["'`]([^"'`]+)/.exec(String(load)) ?? []
        if (file && !/\.js/.test(failed.message)) failed.message += ` ${file}`
        throw failed
      }
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}
