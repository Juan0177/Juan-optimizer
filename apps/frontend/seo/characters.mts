/** The site's characters and the computed teams they are in, from the game's data and ours */
import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the same character list the app uses
import * as charConsts from '../../../engine/packages/data/consts/src/character'
// biome-ignore lint/style/noRestrictedImports: the app's links to these pages
import { guidePath } from '../../../libs/gi/ui/src/components/character/guidePath'
import { keepLive } from '../vite-plugin-released.mts'
import { withBeta } from './betaTeams.mts'
import { numbersFile, teamId, unpackNumbers } from './numbersFile.mts'
import { SETTINGS, type Setting, USUAL } from './settings'
import {
  ELEMENT_LABEL,
  ELEMENTS,
  type Element,
  LOC,
  type Options,
  publicUrl,
  ROOT,
  readJson,
  readLoc,
} from './shell.mts'
import type { Kit, KitLevels } from './talents.mts'
import { names, type Team, type Teams, withPlayersNames } from './teams.mts'

/** Names the community searches with, e.g. "childe build" */
export const ALIASES: Record<string, { name: string; short: string }> = {
  Anastasya: { name: 'Tsaritsa (Anastasya)', short: 'the Tsaritsa' },
  Tartaglia: { name: 'Tartaglia (Childe)', short: 'Tartaglia' },
  Wanderer: { name: 'Wanderer (Scaramouche)', short: 'Wanderer' },
}
/** Not a playable character */
const EXCLUDED = new Set(['Somnia'])
/** Placeholder talent names in unreleased data ("C1", "Danica Normal Attack", …) */
const PLACEHOLDER =
  /^(C[1-6]|Ascension Talent \d|Stellar Talent|Life Talent|.*\b(Normal Attack|Elemental Skill|Elemental Burst))$/

export type Character = {
  key: string
  name: string
  /** used inside sentences ("the Tsaritsa"); usually the name */
  short: string
  element: Element
  weapon: string
  rarity: number
  upcoming: boolean
  /** the beta whose changes of their talents the page has, e.g. "7.4 beta 3" */
  changedIn?: string
  kit: Kit
  levels: KitLevels
}
/** "Tsaritsa" for "Tsaritsa (Anastasya)" */
export const plainName = (c: Character) => c.name.replace(/ \(.*\)$/, '')
/** Their page */
export const characterPath = ({ key }: Pick<Character, 'key'>) =>
  guidePath(key as charConsts.CharacterKey)
export const siteCharacter = (c: Character) => ({
  key: c.key,
  name: plainName(c),
  path: characterPath(c),
  rarity: c.rarity,
  element: c.element,
  weaponType: c.weapon,
  isUpcoming: c.upcoming,
})

export const setName = (k: string): string =>
  readLoc(`artifact_${k}_gen.json`).setName ?? k
export const weaponName = (k: string): string =>
  readLoc(`weapon_${k}_gen.json`).name ?? k
export function loadCharacters(opts: Options): Character[] {
  const { beta } = opts
  const allStats = readJson('engine/packages/data/stats/src/allStat_gen.json')
  const stats = allStats.char.data
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  const genFiles = new Set(readdirSync(resolve(ROOT, LOC)))
  const kitOf = (key: string) => {
    const file = `char_${key}_gen.json`
    if (!genFiles.has(file)) return { kit: {}, levels: {} }
    const texts: Kit = readJson(LOC + file)
    if (opts.exclude && beta) keepLive(key, texts, beta)
    const kit = Object.fromEntries(
      Object.entries(texts).filter(
        ([, talent]) => talent?.name && !PLACEHOLDER.test(talent.name.trim())
      )
    )
    return { kit, levels: allStats.char.skillParam[key] as KitLevels }
  }

  const travelers = new Set<string>(charConsts.allTravelerKeys)
  const chars: Character[] = []
  for (const key of charConsts.allCharacterKeys) {
    if (EXCLUDED.has(key) || opts.exclude?.has(key)) continue
    if (travelers.has(key)) {
      const element = key.slice('Traveler'.length).toLowerCase() as Element
      if (!ELEMENTS.includes(element)) continue
      const data = stats.Traveler
      const name = `${ELEMENT_LABEL[element]} Traveler`
      chars.push({
        key,
        name,
        short: name,
        element,
        weapon: data.weaponType,
        rarity: data.rarity,
        upcoming: false,
        ...kitOf(`${key}F`),
      })
      continue
    }
    const data = stats[key]
    if (!data || !names[key]) continue
    const alias = ALIASES[key]
    chars.push({
      key,
      name: alias?.name ?? names[key],
      short: alias?.short ?? names[key],
      element: data.ele,
      weapon: data.weaponType,
      rarity: data.rarity,
      upcoming: !!beta?.characters.includes(key),
      ...(!opts.exclude &&
        beta?.kitUpdates?.includes(key) && { changedIn: beta.label }),
      ...kitOf(key),
    })
  }
  return chars.sort((a, b) => a.name.localeCompare(b.name))
}

const readNumbers = (file: string) => unpackNumbers(readJson(file))

/** The computed teams of the characters on this site, with what a beta changes on the beta site */
function loadTeams(chars: Character[], opts: Options, setting: Setting): Teams {
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  // (the Traveler's as libs/gi/agent says them)
  const byGameName = new Map(
    chars.map((c) => [
      names[c.key] ?? `Traveler (${ELEMENT_LABEL[c.element]})`,
      siteCharacter(c),
    ])
  )
  const leftOut = new Set([...(opts.exclude ?? [])].map((key) => names[key]))
  const released = readNumbers(numbersFile(setting))
  const betaFile = numbersFile(setting, true)
  const data =
    !opts.exclude && existsSync(resolve(ROOT, betaFile))
      ? withBeta(released, readNumbers(betaFile))
      : released
  for (const { character } of data.teams.flatMap((team) => team.members))
    if (!byGameName.has(character) && !leftOut.has(character))
      throw new Error(`[seo-pages] a team has ${character}, who has no page`)
  return withPlayersNames(
    {
      ...data,
      teams: data.teams
        .filter((team) =>
          team.members.every((m) => byGameName.has(m.character))
        )
        .map((team) => ({
          ...team,
          // juanlab: seo-teams.json links to Stellar Optimizer's site; the pages and data files
          // open the team in this one
          link: team.link
            .replace(publicUrl(opts), opts.siteUrl)
            .replace(
              /^https:\/\/(www\.)?stellaroptimizer\.com\//,
              opts.siteUrl
            ),
        })),
    },
    byGameName
  )
}

/** …in each fight */
export function loadFights(chars: Character[], opts: Options) {
  const usual = loadTeams(chars, opts, USUAL)
  const idOf = (team: Team) => teamId(names(team))
  const rotations = new Map(
    usual.teams.map((team) => [idOf(team), team.rotation])
  )
  const inFight = (setting: Setting): Teams => {
    const data = loadTeams(chars, opts, setting)
    return {
      ...data,
      teams: data.teams.map((team) => ({
        ...team,
        fight: setting,
        isOtherRotation: rotations.get(idOf(team)) !== team.rotation,
      })),
    }
  }
  return Object.fromEntries(
    SETTINGS.map((setting) => [
      setting,
      setting === USUAL ? usual : inFight(setting),
    ])
  ) as Record<Setting, Teams>
}
