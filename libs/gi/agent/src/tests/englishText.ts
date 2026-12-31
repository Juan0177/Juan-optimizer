import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const folder = (namespace: string) =>
  resolve(
    __dirname,
    `../../../${namespace.endsWith('_gen') ? 'dm-localization' : 'localization'}/assets/locales/en`
  )

/** The game's English texts, as a host serves them */
export const englishText = async (namespace: string) =>
  JSON.parse(
    await readFile(resolve(folder(namespace), `${namespace}.json`), 'utf8')
  )
