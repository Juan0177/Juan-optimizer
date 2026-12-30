// The characters' names in every language, for a rotation read on a page in another one:
// engine/packages/sim/src/charNames.json. Run it when the game's texts change.
//   node tools/scripts/char-names.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(import.meta.url), '../../..')
const LOCALES = join(ROOT, 'libs/gi/dm-localization/assets/locales')
const FILE = join(ROOT, 'engine/packages/sim/src/charNames.json')

/** {Jean: ['Jean', '琴', …], …, Traveler: ['Aether', 'Lumine', …]} */
export function charNames() {
  const names = {}
  for (const language of readdirSync(LOCALES).sort()) {
    const file = join(LOCALES, language, 'charNames_gen.json')
    for (const [key, name] of Object.entries(
      JSON.parse(readFileSync(file, 'utf8'))
    )) {
      // (its elements' names add only the element, in parentheses)
      if (/^Traveler.+[MF]$/.test(key)) continue
      const character = key.replace(/^Traveler[MF]$/, 'Traveler')
      names[character] ??= []
      if (name !== character && !names[character].includes(name))
        names[character].push(name)
    }
  }
  return Object.fromEntries(
    Object.entries(names)
      .filter(([, all]) => all.length)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, all]) => [key, all.sort()])
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(FILE, `${JSON.stringify(charNames(), null, 2)}\n`)
