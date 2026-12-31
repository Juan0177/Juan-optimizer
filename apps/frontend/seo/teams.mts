/**
 * The known teams as the pages about them, about characters and the calculator use them. The numbers
 * are in seo-teams.json, made by tools/seo-builds/teams.mjs with the tools AI agents get, so a chat
 * that can only read pages gives the same answer as an agent that calculates.
 */
import type { MemberFacts, RankedSet, RankedWeapon, Upgrades } from './facts'
import { ENGLISH } from './language.mts'
import {
  CALCULATOR_PATH,
  type Element,
  esc,
  pct,
  share,
  slugify,
  stat,
} from './shell.mts'
import { teamQuery } from './teamQuery'
import { fill } from './texts'
import { legend } from './words'

export type TeamMember = MemberFacts & {
  bestWeapons: RankedWeapon[]
  bestSets: RankedSet[]
  /** the weapon the sets are ranked with */
  setsWith: string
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
}
export type Teams = {
  generated: string
  version: string
  /** the game's version the numbers are for, e.g. "7.3" */
  game: string
  teams: Team[]
  /** by character, in the team they are judged in (tools/seo-builds/teams.mjs says which that is) */
  upgrades: Record<string, Upgrades>
  /** …and in the best one built around them, for those who are judged in someone else's */
  asMainDps: Record<string, Upgrades>
}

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
  const renamed = (upgrades: Record<string, Upgrades>) =>
    Object.fromEntries(
      Object.entries(upgrades).map(([name, each]) => [
        named(name),
        {
          ...each,
          members: each.members.map(named),
          ...(each.rotations && {
            rotations: each.rotations.map((other) => ({
              ...other,
              rotation: spaced(other.rotation),
              ...(other.opener && { opener: spaced(other.opener) }),
            })),
          }),
        },
      ])
    )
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
    upgrades: renamed(data.upgrades),
    asMainDps: renamed(data.asMainDps),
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
export const teamPath = (team: Team) =>
  `teams/${names(team).map(slugify).join('-')}/`
export const teamName = (team: Team, language = ENGLISH) =>
  language.row(names(team).map(language.character))
/** The calculator with this team in it, from the site's root */
export const calculatorLink = (team: Team) =>
  `${CALCULATOR_PATH}${teamQuery(team.members.map(({ character }) => ({ character })))}`

export const mainsText = ({ sands, goblet, circlet }: TeamMember) =>
  [sands, goblet, circlet].map(stat).join(' / ')
/** (everyone has 100% to begin with) */
export const energyNeed = ({ energyRecharge: { needs } }: TeamMember) =>
  needs > 100 ? `needs ${pct(needs)}` : ''
export const rowsOf = <T,>(
  rows: T[],
  row: (value: T, index: number) => string
) => rows.map((value, i) => `<tr>${row(value, i)}</tr>`).join('\n')
const shareCell = (value: number, missesEnergyNeeds = false) =>
  `<td class="n">${share(value)}${missesEnergyNeeds ? '<small>not enough Energy</small>' : ''}</td>`

export const legendOf = ({ rotation, opener, guide }: Team) =>
  legend(rotation, opener, guide?.rotation)

export function weaponsTable(member: TeamMember) {
  const usual = member.bestSets[0]?.sets
  return `<table><thead><tr><th></th><th>Weapon</th><th>From</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  member.bestWeapons,
  (w) =>
    `<td class="r">${w.rank}</td><td>${esc(w.weapon)} R${w.refinement}${
      w.sets === usual ? '' : `<small>with ${esc(w.sets)}</small>`
    }</td><td>${w.rarity}★, ${esc(w.from)}</td>${shareCell(w.percentOfBest, w.missesEnergyNeeds)}`
)}
</tbody></table>`
}

export const setsTable = (member: TeamMember) =>
  `<p class="note">With ${esc(member.setsWith)}.</p>
<table><thead><tr><th></th><th>Set</th><th class="n">Team DPS</th></tr></thead><tbody>
${rowsOf(
  member.bestSets,
  (s, i) =>
    `<td class="r">${i + 1}</td><td>${esc(s.sets)}<small>${esc(s.mainStats)}</small></td>${shareCell(s.percentOfBest, s.missesEnergyNeeds)}`
)}
</tbody></table>`
