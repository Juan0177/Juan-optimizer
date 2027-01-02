/**
 * The numbers of the site's pages for programs that answer one question at a time, as small files:
 * whom and which teams there are numbers for is in `data/index.json`, their numbers are in a file of
 * their own. The server chats ask reads them (tools/mcp-worker), and its card in the chat (src/chat).
 */
import type { PageCharacter } from './pageData'
import type { AskedMember, Rotation } from './teamQuery'

export const INDEX_FILE = 'data/index.json'
export const RANKING_FILE = 'data/ranking.json'
export const GEAR_FILE = 'data/gear.json'
/**
 * `teams/<members>/` has `data/teams/<members>.json`, `<name>/` `data/characters/<name>.json`
 * (and so had `<name>-optimizer/`, their address until v2.14)
 */
export const factsFile = (page: string) =>
  page.startsWith('teams/')
    ? `data/${page.replace(/\/$/, '')}.json`
    : `data/characters/${page.replace(/(-optimizer)?\/$/, '')}.json`

/** Who has to be won on a banner: the Traveler, of the same rarity, is everyone's */
export const isFiveStar = (character: { name: string; rarity: number }) =>
  character.rarity === 5 && !character.name.endsWith('Traveler')

export interface RankedWeapon {
  /** Its place among all weapons: those anyone can get are listed from further down too */
  rank: number
  weapon: string
  refinement: number
  rarity: number
  /** Where it comes from, e.g. "limited banner" */
  from: string
  /** The sets it is best with, e.g. "4 Noblesse Oblige" */
  sets: string
  percentOfBest: number
  missesEnergyNeeds?: boolean
}
export interface RankedSet {
  sets: string
  /** "Elemental Mastery / Pyro DMG Bonus / CRIT DMG" */
  mainStats: string
  percentOfBest: number
  missesEnergyNeeds?: boolean
}
export interface MemberFacts {
  character: string
  constellation: number
  dps: number
  sharePercent: number
  energyRecharge: { has: number; needs: number }
  weapon: { name: string; refinement: number }
  sets: Record<string, number>
  sands: string
  goblet: string
  circlet: string
  /** As the character screen shows them, by stat key */
  stats: Record<string, number>
}
/** A rotation, and the constellations of a member at which it does more than the team's own */
export interface OtherRotation {
  rotation: string
  opener?: string
  /** On weapons that are not from a limited banner */
  free?: number[]
  /** On their own weapon that is, or the best one without it */
  withWeapon?: number[]
}
/** What a team does with each constellation of one member, C0 to C6 */
export interface Upgrades {
  members: string[]
  /** On the best weapon that is not from a limited banner */
  free: number[]
  /** Their own weapon that is, or the best one without it, and the team's DPS on it */
  weapon?: { name: string; refinement: number; isSignature?: true }
  withWeapon?: number[]
  /** Rotations were searched at these: each number is with the best of them */
  searched?: number[]
  rotations?: OtherRotation[]
}

/** A team in a list. All addresses here are from the site's root. */
export interface TeamLine {
  /** What players call it, or whom and what it is built around: "Raiden National", "Ayaka Freeze" */
  name: string
  members: string[]
  dps: number
  page: string
}
export interface KnownCharacter extends Omit<PageCharacter, 'art'> {
  /** They have a file with numbers */
  isCalculated?: true
}
export interface FactsIndex {
  /** The game's version the numbers are for, e.g. "7.3" */
  game: string
  calculatedOn: string
  /** The engine's worker, and where a namespace of the game's texts is that it reads */
  engine: string
  texts: string
  characters: KnownCharacter[]
  /** Most DPS first */
  teams: TeamLine[]
}

/** What a team does in a fight, with the rotation that does the most there */
export interface FightFacts {
  dps: number
  rotationSeconds: number
  damagePerRotation: number
  rotation: string
  /** What the first rotation is played as, where it differs */
  opener?: string
  /** Opens the team in the app */
  link: string
}
export interface TeamFacts extends Omit<TeamLine, 'members'>, FightFacts {
  game: string
  members: MemberFacts[]
  source: { name: string; url?: string }
  notes: string[]
  /** In the others than the usual one (settings.ts) */
  fights: Record<string, FightFacts>
}

export interface CharacterFacts {
  name: string
  game: string
  page: string
  /** Those of the role they are known for first, most DPS first, with the Energy Recharge they need there */
  teams: (TeamLine & { sharePercent: number; energyNeed: number })[]
  /** What they need in all of these teams, usually: "120% to 180%" */
  energyRecharge: string
  /** In the first of the teams: how much of its DPS is left with each */
  weapons: RankedWeapon[]
  sets: RankedSet[]
  /** The weapon the sets are ranked with */
  setsWith: string
  upgrades?: Upgrades
  rotation: string
}

/** A main DPS and what their best team does with their constellations */
export interface RankedCharacter extends Upgrades {
  name: string
  element: string
  rarity: number
  page: string
  teamPage: string
}
export interface Ranking {
  game: string
  characters: RankedCharacter[]
}

/** A weapon or artifact set and whom it is for, each in the team they are judged in */
export interface GearFacts {
  /** "Staff of Homa", "Golden Troupe", "2 Gladiator's Finale + 2 Shimenawa's Reminiscence" */
  name: string
  /** A weapon's "5★ R1, limited banner" */
  about?: string
  bestFor: string[]
  /** Those whose team keeps most of its DPS (%) with it, next to their best one */
  goodFor: { character: string; percentOfBest: number }[]
}
export interface Gear {
  game: string
  weapons: GearFacts[]
  sets: GearFacts[]
}

/** Where in the answer's `_meta` it is: chats show the rest of the answer to the model, not this */
export const TEAM_REPLY = 'com.stellaroptimizer/team'
/**
 * What the server tells its card in the chat: the team asked for. The card shows the site's numbers
 * where it has them for exactly this team (on `page`), and calculates any other one on the player's
 * device.
 */
export interface TeamReply extends Rotation {
  members: AskedMember[]
  page?: string
}
