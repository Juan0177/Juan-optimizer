// juanlab: three teams for Stygian Onslaught, what a search of them holds and gives
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import type {
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { Stage } from '../searchClock'
import type { BestTeamRow } from '../searchRows'
import type { FindThreeTeamsArgs } from './searchThree'

/** A boss is beaten within this time */
export const BOSS_SECONDS = 120

/** A team with its times against the bosses, and what no other team may use with it */
export interface TimedTeam {
  /** Its main and `:`, then its members sorted, joined with `|` (`teamId`) */
  id: string
  main: CharacterKey
  /** (the Traveler is one, whatever the element) */
  characters: LocationCharacterKey[]
  /** The weapon and artifact ids of its real builds, but those made of the free pieces */
  gear: string[]
  /** Against each boss; undefined when unknown */
  seconds: (number | undefined)[]
  /** Whether that time is a full run's against that boss */
  full: boolean[]
  /** A member is under the Energy Recharge its rotation asks */
  erShort: boolean
  /** An owned member with a TC build has a weapon the user does not own */
  unowned: boolean
}

export interface Trio {
  /** One per boss; undefined: none for it */
  teams: (TimedTeam | undefined)[]
  /** Bosses beaten within `BOSS_SECONDS` */
  beaten: number
  /** Bosses with a team of known time */
  covered: number
  /** The sum of the times, only when every boss has one */
  total: number | undefined
}

/** A boss of the outcome, with its team */
export interface TrioRow {
  boss: StygianBoss
  team?: TimedTeam
  row?: BestTeamRow
  seconds?: number
  /** Its time is a full run's against this boss, made without the other two teams' weapons */
  settled: boolean
  /** The owned weapons its TC builds use, and the pieces its builds were made of (ids) */
  copies: string[]
  /** Owned members whose TC build has a weapon the user does not own */
  unowned: CharacterKey[]
  /** Other teams for this boss that go with the other two */
  alternatives: {
    team: TimedTeam
    row: BestTeamRow
    seconds: number | undefined
  }[]
}

export interface ThreeOutcome {
  rows: TrioRow[]
  beaten: number
  total: number | undefined
  difficulty: StygianDifficultyKey
  /** The mains' real weapons (ids), never dealt to a TC build */
  worn: string[]
  /** Teams a run was made of */
  tried: number
  interrupted: boolean
  budgetCut: boolean
  /** Mains no team could be made for */
  without: CharacterKey[]
}

/** What the outcome was made with, for its picture */
export interface ThreeUsed
  extends Pick<
    FindThreeTeamsArgs,
    'mains' | 'pool' | 'roll' | 'constellations' | 'mode' | 'weapons'
  > {
  /** The constellation each of them was considered at */
  playedAt: Partial<Record<CharacterKey, number>>
}

export interface ThreeProgress {
  stage: Stage
  done: number
  total: number
  /** The team being run */
  members?: CharacterKey[]
  rows: TrioRow[]
}
