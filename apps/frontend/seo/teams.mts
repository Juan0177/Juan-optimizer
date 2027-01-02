/**
 * The known teams as the pages about them, about characters and the calculator use them. The numbers
 * are in seo-numbers/, made by tools/seo-builds/teams.mjs with the tools AI agents get.
 */
// biome-ignore lint/style/noRestrictedImports: build-time Node code, by the app's own route
import { TEAM_SHARE_PATH } from '../../../libs/gi/ui/src/util/teamShare'
import type { MemberFacts, RankedSet, RankedWeapon, Upgrades } from './facts'
import { ENGLISH } from './language.mts'
import type { Ranking } from './numbersFile.mts'
import type { RoleId } from './roles.mts'
import type { Setting } from './settings'
import {
  CALCULATOR_PATH,
  type Element,
  pct,
  slugify,
  stat,
  TEAMS_PATH,
} from './shell.mts'
import { teamQuery } from './teamQuery'
import { fill } from './texts'
import { legend } from './words'

export type TeamMember = MemberFacts & {
  bestWeapons: RankedWeapon[]
  bestSets: RankedSet[]
  /** the weapon the sets are ranked with */
  setsWith: string
  /** all there are for them */
  all: Ranking
}
export type Team = {
  mainDps: string
  /** what players call it, where it has a name of its own, e.g. "Raiden National" */
  name?: string
  /** what it is built around, e.g. "Vaporize" */
  kind: string
  dps: number
  rotationSeconds: number
  damagePerRotation: number
  rotation: string
  opener?: string
  source: { name: string; url?: string }
  /** a guide's, where our own search found one that does more: each with builds of its own */
  guide?: Pick<Team, 'dps' | 'rotation' | 'source'>
  notes: string[]
  members: TeamMember[]
  /** opens the team in the app */
  link: string
  /** calculated with a beta's characters, weapons and talents */
  isBeta?: boolean
  /** the fight its numbers are for, where that is not the usual one */
  fight?: Setting
  /** another rotation than in the usual fight does more there */
  isOtherRotation?: boolean
}
export type Teams = {
  generated: string
  version: string
  /** the game's version the numbers are for, e.g. "7.3" */
  game: string
  teams: Team[]
  /** by character, for each role they have (roles.mts) in the best team of it */
  upgrades: Record<string, ByRole>
}
export type ByRole = Partial<Record<RoleId, Upgrades>>

/** A character as the site calls them, and their page */
export type SiteCharacter = {
  key: string
  name: string
  path: string
  rarity: number
  element: Element
  /** e.g. "polearm" */
  weaponType: string
  /** not released yet */
  isUpcoming: boolean
}

/** "Community calcs (beta)": from before the character was out */
const withoutNote = ({ name, url }: Team['source']) => ({
  name: name.replace(/ \(.*/, ''),
  ...(url && { url }),
})

/** The teams with the names players use: "Tsaritsa" for Anastasya, "Yae Miko" for a rotation's "YaeMiko" */
export function withPlayersNames(
  data: Teams,
  byGameName: Map<string, SiteCharacter>
): Teams {
  const named = (name: string) => byGameName.get(name)?.name ?? name
  const spaced = (rotation: string) =>
    rotation
      .replace(/\b([A-Z][a-z]+)([A-Z][a-z]+)\b/g, '$1 $2')
      .replace(/\b[A-Z][a-z]+\b/g, named)
  const renamed = (upgrades: Upgrades): Upgrades => ({
    ...upgrades,
    members: upgrades.members.map(named),
    ...(upgrades.rotations && {
      rotations: upgrades.rotations.map((other) => ({
        ...other,
        rotation: spaced(other.rotation),
        ...(other.opener && { opener: spaced(other.opener) }),
      })),
    }),
  })
  return {
    ...data,
    teams: data.teams.map((team) => ({
      ...team,
      mainDps: named(team.mainDps),
      rotation: spaced(team.rotation),
      opener: team.opener && spaced(team.opener),
      source: withoutNote(team.source),
      ...(team.guide && {
        guide: {
          ...team.guide,
          rotation: spaced(team.guide.rotation),
          source: withoutNote(team.guide.source),
        },
      }),
      members: team.members.map((m) => ({
        ...m,
        character: named(m.character),
      })),
    })),
    upgrades: Object.fromEntries(
      Object.entries(data.upgrades).map(([name, byRole]) => [
        named(name),
        Object.fromEntries(
          Object.entries(byRole).map(([role, each]) => [role, renamed(each)])
        ),
      ])
    ),
  }
}

/** What players call those with a family name or a title */
const SHORT_NAMES: Record<string, string> = {
  'Arataki Itto': 'Itto',
  'Kaedehara Kazuha': 'Kazuha',
  'Kamisato Ayaka': 'Ayaka',
  'Kamisato Ayato': 'Ayato',
  'Kujou Sara': 'Sara',
  'Raiden Shogun': 'Raiden',
  'Sangonomiya Kokomi': 'Kokomi',
  'Shikanoin Heizou': 'Heizou',
  Tartaglia: 'Childe',
  'Yumemizuki Mizuki': 'Mizuki',
}
export const shortName = (name: string) => SHORT_NAMES[name] ?? name

/** What else players call them, where no part of the name gives it away */
export const NICKNAMES: Record<string, string[]> = {
  Alhaitham: ['Haitham'],
  Bennett: ['Benny'],
  Columbina: ['Bina'],
  'Raiden Shogun': ['Ei'],
  Tartaglia: ['Childe'],
  Tsaritsa: ['Ana'],
  Wanderer: ['Scaramouche', 'Scara'],
  Xiangling: ['XL'],
  Xianyun: ['Cloud Retainer', 'XY'],
  Xingqiu: ['XQ'],
}

/** What players search for: "Raiden National", "Ayaka Freeze" */
export const teamLabel = (
  { name, kind, mainDps }: Team,
  language = ENGLISH
) => {
  if (language === ENGLISH) return name ?? `${shortName(mainDps)} ${kind}`
  const { words, kinds } = language.texts
  return fill(words.teamLabel, {
    character: language.character(mainDps),
    kind: kinds[kind as keyof typeof kinds],
  })
}

export const names = (team: Team) => team.members.map((m) => m.character)
const membersOf = (team: Team) => names(team).map(slugify).join('-')
export const teamPath = (team: Team) => `teams/${membersOf(team)}/`
/** The team in the app, to look into and change: what its page's data say, `data/teams/<members>.json` */
export const openPath = (team: Team) =>
  `#${TEAM_SHARE_PATH}/${[membersOf(team), team.fight].filter(Boolean).join('-')}`
/** The list of all teams with only theirs in it (find.js) */
export const teamsWith = (name: string) =>
  `${TEAMS_PATH}?find=${encodeURIComponent(name)}#find`
/** The best team of each kind, so that no way to play is missing, and whichever do the most */
export function bestOfKinds(teams: readonly Team[], count: number) {
  const kinds = teams.map(({ kind }) => kind)
  const best = teams.filter(({ kind }, i) => kinds.indexOf(kind) === i)
  const shown = [...new Set([...best, ...teams])].slice(0, count)
  return teams.filter((team) => shown.includes(team))
}
export const teamName = (team: Team, language = ENGLISH) =>
  language.row(names(team).map(language.character))
/** The calculator with this team in it, from the site's root. By itself it plays the usual rotation */
export const calculatorLink = (team: Team) =>
  CALCULATOR_PATH +
  teamQuery(
    team.members.map(({ character }) => ({ character })),
    team.isOtherRotation ? team : {}
  )

export const mainsText = ({ sands, goblet, circlet }: TeamMember) =>
  [sands, goblet, circlet].map(stat).join(' / ')
/** (everyone has 100% to begin with) */
export const energyNeed = ({ energyRecharge: { needs } }: TeamMember) =>
  needs > 100 ? `needs ${pct(needs)}` : ''
export const rowsOf = <T,>(
  rows: T[],
  row: (value: T, index: number) => string
) => rows.map((value, i) => `<tr>${row(value, i)}</tr>`).join('\n')
export const legendOf = ({ rotation, opener, guide }: Team) =>
  legend(rotation, opener, guide?.rotation)
