/** The site's characters and the computed builds and teams they have, from the game's data and ours */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// biome-ignore lint/style/noRestrictedImports: build-time Node code reads the same character list the app uses
import * as charConsts from '../../../engine/packages/data/consts/src/character'
import { keepLive } from '../vite-plugin-released.mts'
import { withBeta } from './betaTeams.mts'
import { type SkillParams, SUPPORT_NOTES } from './characterNotes.mts'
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
  slugify,
} from './shell.mts'
import type { Kit, KitLevels } from './talents.mts'
import { type Teams, withPlayersNames } from './teams.mts'

/** Names the community searches with, e.g. "tsaritsa optimizer" */
export const ALIASES: Record<
  string,
  { name: string; short: string; slug: string }
> = {
  Anastasya: {
    name: 'Tsaritsa (Anastasya)',
    short: 'the Tsaritsa',
    slug: 'tsaritsa',
  },
}
const BETA_TEAMS = 'apps/frontend/seo-teams-beta.json'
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
  slug: string
  element: Element
  weapon: string
  rarity: number
  upcoming: boolean
  /** the beta whose changes of their talents the page has, e.g. "7.4 beta 3" */
  changedIn?: string
  kit: Kit
  levels: KitLevels
  /** computed builds (tools/seo-builds): none, one, or one per team type */
  builds: ComputedBuild[]
  /** SUPPORT_NOTES section, for characters who are (also) played as supports */
  support?: string
}
/** "Tsaritsa" for "Tsaritsa (Anastasya)" */
export const plainName = (c: Character) => c.name.replace(/ \(.*\)$/, '')
/** Their page */
export const characterPath = ({ slug }: Character) => `${slug}/`
export const siteCharacter = (c: Character) => ({
  key: c.key,
  name: plainName(c),
  path: characterPath(c),
  rarity: c.rarity,
  element: c.element,
  weaponType: c.weapon,
  isUpcoming: c.upcoming,
})

/** One character's entry in seo-builds.json (see tools/seo-builds/generate.tool.test.ts) */
export type ComputedBuild = {
  /** for characters with several builds: what tells them apart, e.g. "Stellar Swirl team" */
  variant?: string
  label: string
  target: string
  sets: { sets: Record<string, number>; rel: number }[]
  mains: {
    sands: string
    goblet: string
    circlet: string
    rel: number
    swappable: boolean
  }[]
  rolls: { key: string; rolls: number }[]
  weapons: {
    key: string
    rarity: number
    refinement: number
    rel: number
    cycled?: boolean
    /** always shown, wherever it ranks (e.g. a weapon at both R1 and R5) */
    pinned?: boolean
    /** the assumption behind its passive, e.g. the party it counts */
    note?: string
  }[]
  scalesWith: string[]
}
export type Builds = {
  generated: string
  characters: Record<string, ComputedBuild[]>
}

export const setName = (k: string): string =>
  readLoc(`artifact_${k}_gen.json`).setName ?? k
export const weaponName = (k: string): string =>
  readLoc(`weapon_${k}_gen.json`).name ?? k
/**
 * A character's computed builds without the excluded weapons and artifact sets; the rest re-ranked
 * against the best one left (`rel`, in %)
 */
function withoutExcluded(
  list: ComputedBuild[],
  exclude?: Set<string>
): ComputedBuild[] {
  if (!exclude?.size) return list
  const rescale = <T extends { rel: number }>(rows: T[]) => {
    const top = Math.max(...rows.map((r) => r.rel))
    return rows.map((r) => ({
      ...r,
      rel: top > 0 ? (r.rel / top) * 100 : r.rel,
    }))
  }
  return list.map((b) => ({
    ...b,
    sets: rescale(
      b.sets.filter((s) => !Object.keys(s.sets).some((k) => exclude.has(k)))
    ),
    weapons: rescale(b.weapons.filter((w) => !exclude.has(w.key))),
  }))
}

export function loadBuilds(): Builds {
  const file = resolve(ROOT, 'apps/frontend/seo-builds.json')
  return existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { generated: '', characters: {} }
}

export function loadCharacters(builds: Builds, opts: Options): Character[] {
  const { beta } = opts
  const allStats = readJson('engine/packages/data/stats/src/allStat_gen.json')
  const stats = allStats.char.data
  const skillParams: Record<string, SkillParams> = allStats.char.skillParam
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
        slug: slugify(name),
        element,
        weapon: data.weaponType,
        rarity: data.rarity,
        upcoming: false,
        ...kitOf(`${key}F`),
        builds: [],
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
      slug: alias?.slug ?? slugify(names[key]),
      element: data.ele,
      weapon: data.weaponType,
      rarity: data.rarity,
      upcoming: !!beta?.characters.includes(key),
      ...(!opts.exclude &&
        beta?.kitUpdates?.includes(key) && { changedIn: beta.label }),
      ...kitOf(key),
      builds: withoutExcluded(builds.characters[key] ?? [], opts.exclude),
      support: skillParams[key] && SUPPORT_NOTES[key]?.(skillParams[key]),
    })
  }
  return chars.sort((a, b) => a.name.localeCompare(b.name))
}

/** The computed teams of the characters on this site, with what a beta changes on the beta site */
export function loadTeams(chars: Character[], opts: Options): Teams {
  const names: Record<string, string> = readJson(`${LOC}charNames_gen.json`)
  // (the Traveler's as libs/gi/agent says them)
  const byGameName = new Map(
    chars.map((c) => [
      names[c.key] ?? `Traveler (${ELEMENT_LABEL[c.element]})`,
      siteCharacter(c),
    ])
  )
  const leftOut = new Set([...(opts.exclude ?? [])].map((key) => names[key]))
  const released: Teams = readJson('apps/frontend/seo-teams.json')
  const beta: Teams | undefined =
    !opts.exclude && existsSync(resolve(ROOT, BETA_TEAMS))
      ? readJson(BETA_TEAMS)
      : undefined
  const data = beta ? withBeta(released, beta) : released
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
