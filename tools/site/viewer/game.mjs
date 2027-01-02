// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The game's names and pictures, and the site's releases, for the pages of the viewer
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { guidePath } from '../../../libs/gi/ui/src/components/character/guidePath.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const ART = join(ROOT, 'libs/gi/assets/src/gen')
const NAMES = join(ROOT, 'libs/gi/dm-localization/assets/locales/en')
const STATS = join(ROOT, 'engine/packages/data/stats/src/allStat_gen.json')
const CHANGELOG = join(ROOT, 'libs/gi/ui/src/changelog/changelog.json')

const FOLDERS = {
  character: ['chars', 'icon'],
  weapon: ['weapons', 'icon'],
  set: ['artifacts', 'flower'],
}
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** The picture of a character, weapon or artifact set; none: undefined */
export function artOf(kind, key) {
  if (!Object.hasOwn(FOLDERS, kind) || !/^\w+$/.test(key)) return undefined
  const [folder, name] = FOLDERS[kind]
  try {
    const index = readFileSync(join(ART, folder, key, 'index.ts'), 'utf8')
    const pictures = [...index.matchAll(/^import (\w+) from '.\/([\w.-]+)'/gm)]
    // (a set of circlets only has no flower)
    const [, , file] =
      pictures.find(([, its]) => its === name) ??
      (kind === 'set' ? pictures[0] : [])
    return file && readFileSync(join(ART, folder, key, file))
  } catch {
    return undefined
  }
}

let known
/**
 * Names, rarities and elements by key, whose guide is at which address, and every release with its
 * day, the newest first
 */
export function gameFacts() {
  if (known) return known
  const { char, weapon } = readJson(STATS)
  const named = (file) => readJson(join(NAMES, `${file}_gen.json`))
  const names = named('charNames')
  const weapons = named('weaponNames')
  const travelers = Object.keys(names)
    .map((key) => key.match(/^Traveler(\w{3,})F$/)?.[1])
    .filter(Boolean)
  const characters = Object.fromEntries([
    ...Object.entries(char.data).map(([key, { rarity, ele }]) => [
      key,
      { name: names[key] ?? key, rarity, element: ele },
    ]),
    ...travelers.map((element) => [
      `Traveler${element}`,
      {
        name: `Traveler (${element})`,
        ...{ rarity: 5, element: element.toLowerCase() },
      },
    ]),
  ])
  known = {
    characters,
    guides: Object.fromEntries(
      Object.keys(characters).map((key) => [guidePath(key).slice(0, -1), key])
    ),
    weapons: Object.fromEntries(
      Object.entries(weapons).map(([key, name]) => [
        key,
        { name, rarity: weapon.data[key]?.rarity ?? 1 },
      ])
    ),
    sets: named('artifactNames'),
    releases: readJson(CHANGELOG).map(({ version, date }) => [version, date]),
  }
  return known
}
