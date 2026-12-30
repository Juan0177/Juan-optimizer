import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const LOCALE = resolve(__dirname, '../../../dm-localization/assets/locales/en')

/** The game's English texts, as a host serves them */
export const englishText = async (namespace: string) =>
  JSON.parse(await readFile(resolve(LOCALE, `${namespace}.json`), 'utf8'))
