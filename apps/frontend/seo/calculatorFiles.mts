/** What the calculator's script (src/calculator) finds in its page, and where the site has its files */
import type { Rolldown } from 'vite'
import type { CalculatorFiles } from './calculator.mts'
import {
  type Character,
  characterPath,
  plainName,
  weaponName,
} from './characters.mts'
import type { PageData } from './pageData'
import { type Site, setRarity } from './parts.mts'
import { readJson, readLoc } from './shell.mts'
import { NICKNAMES, shortName } from './teams.mts'

/** The 5★ to 3★ weapons of each type */
function weaponsByType({ opts, art }: Site) {
  const data: Record<string, { weaponType: string; rarity: number }> = readJson(
    'engine/packages/data/stats/src/allStat_gen.json'
  ).weapon.data
  const byType: PageData['weapons'] = {}
  for (const [key, { weaponType, rarity }] of Object.entries(data)) {
    if (rarity < 3 || opts.exclude?.has(key)) continue
    const name = weaponName(key)
    if (name === key && /[a-z][A-Z]/.test(key)) continue
    ;(byType[weaponType] ??= []).push({ name, rarity, icon: art.weapon(name) })
  }
  for (const weapons of Object.values(byType))
    weapons.sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
  return byType
}

const artifactSets = ({ opts, art }: Site): PageData['sets'] =>
  Object.fromEntries(
    Object.entries<string>(readLoc('artifactNames_gen.json')).flatMap(
      ([key, name]) =>
        opts.exclude?.has(key)
          ? []
          : [[name, { icon: art.set(name), rarity: setRarity(name) }]]
    )
  )

/** The worker's script that calculates, for a card in a chat, which has no page of ours around it */
export function engineIn(bundle: Rolldown.OutputBundle) {
  const file = Object.keys(bundle).find((name) =>
    /\/agent\.worker-[^/]+\.js$/.test(name)
  )
  if (!file) throw new Error("[seo-pages] the engine's worker is not built")
  return file
}

/** What the calculator's script needs of the game, and where its files are */
function calculatorData(site: Site, chars: readonly Character[]): PageData {
  const { opts, data, art } = site
  const usual = new Map(
    data.teams.flatMap(({ members }) =>
      members.map((m) => [m.character, m.constellation])
    )
  )
  return {
    texts: opts.englishTexts,
    characters: chars.map((c) => {
      const name = plainName(c)
      const isFull = c.rarity === 4 || c.key.startsWith('Traveler')
      return {
        key: c.key,
        name,
        ...(shortName(name) !== name && { short: shortName(name) }),
        ...(NICKNAMES[name] && { also: NICKNAMES[name] }),
        element: c.element,
        rarity: c.rarity,
        weapon: c.weapon,
        constellation: usual.get(name) ?? (isFull ? 6 : 0),
        page: characterPath(c),
        icon: art.face(c.key),
        art: art.upright(c.key),
      }
    }),
    weapons: weaponsByType(site),
    sets: artifactSets(site),
  }
}

export function calculatorFiles(
  site: Site,
  chars: readonly Character[],
  bundle: Rolldown.OutputBundle
): CalculatorFiles {
  const script = Object.values(bundle).find(
    (file) => file.type === 'chunk' && file.name === 'calculator'
  )
  if (script?.type !== 'chunk')
    throw new Error('[seo-pages] the calculator has no script')
  // (its pages have no import map, by which the site's scripts find each other)
  const others = [...script.imports, ...script.dynamicImports]
  if (others.length)
    throw new Error(`[seo-pages] the calculator's script imports ${others}`)
  return { data: calculatorData(site, chars), script: script.fileName }
}
