import type { KqmCardDetails } from './details'
import type { ShareMember, ShareRotation } from './parts'

/** What a member holds */
type Gear = {
  weapon: { name: string; refinement: number; icon?: HTMLImageElement }
  sets: { name: string; icon?: HTMLImageElement }[]
}

export type TeamPictureMember = ShareMember &
  Gear & {
    damage: string
    share: number
    field?: string
    er: string
    /** juanlab: il suo blocco nella vista Dettagliata */
    details?: KqmCardDetails
  }

/** What a team's layouts draw */
export type TeamPictureModel = {
  /** none: '' */
  name: string
  /** the game mode it was run for, when it is not the usual one */
  mode?: string
  members: TeamPictureMember[]
  /** the team's figure: its DPS, or its damage per rotation when no rotation's length is known */
  figure: string
  unit: string
  /** the figure's other half: damage per rotation and the rotation's length */
  line: string
  total: string
  dps?: string
  seconds?: string
  rotations: ShareRotation[]
  /** what it was worked out under: the enemy, then the player's or the run's own notes */
  foot: string
  stamp: string
  mark?: HTMLImageElement
  labels: {
    team: string
    member: string
    weapon: string
    sets: string
    damage: string
    share: string
    field: string
    er: string
    total: string
    dpr: string
    dps: string
    enemy: string
    notes: string
  }
  enemy?: string
  notes: string
  /** juanlab: sotto le fasce della vista Dettagliata (cosa lasciano fuori le statistiche) */
  detailsNote?: string
}

export const pct = (share: number) =>
  `${(share * 100).toFixed(share >= 0.9995 ? 0 : 1)}%`
export const consName = (m: ShareMember) =>
  `${m.level !== undefined ? `Lv. ${m.level} · ` : ''}C${m.constellation} ${m.name}`
export const consLine = (m: ShareMember) =>
  `${m.level !== undefined ? `Lv. ${m.level} · ` : ''}C${m.constellation}`
export const refinement = (m: Gear) => `R${m.weapon.refinement}`
export const weaponName = (m: Gear) => `${m.weapon.name} ${refinement(m)}`
export const setsName = (m: Gear) => m.sets.map((s) => s.name).join(' + ')
export const setIcons = (m: Gear) => m.sets.map((s) => s.icon)
/** The largest share: the longest bar */
export const largestShare = (s: TeamPictureModel) =>
  Math.max(0.0001, ...s.members.map((m) => m.share))

export type VersionPictureMember = ShareMember &
  Gear & {
    /** its weapon's refinement when that is its signature weapon */
    signature?: number
    /** its share of the team's damage ("39%") */
    share: string
    field?: string
    er?: string
    /** juanlab: il suo blocco nella vista Dettagliata */
    details?: KqmCardDetails
  }
export type VersionPictureTeam = {
  members: VersionPictureMember[]
  dps: string
  /** its figure over the best team's (0…1) */
  ratio: number
  seconds?: string
  /** juanlab: il suo danno per rotazione, accanto al DPS (quando è al secondo) */
  dpr?: string
  rotations: ShareRotation[]
}
/** What the layouts comparing teams draw */
export type VersionsPictureModel = {
  /** none: '' */
  title: string
  /** the game mode they were run for, when it is not the usual one */
  mode?: string
  teams: VersionPictureTeam[]
  /** best first: each numbered by its place */
  ranked: boolean
  foot: string
  stamp: string
  mark?: HTMLImageElement
  labels: {
    dps: string
    share: string
    field: string
    er: string
    /** juanlab: l'unità del danno per rotazione ("DPR") */
    dpr?: string
  }
  /** juanlab: sotto le fasce della vista Dettagliata */
  detailsNote?: string
}
/** "C2", or "C2R1" with its signature weapon */
export const investment = (m: VersionPictureMember) =>
  `C${m.constellation}${m.signature ? `R${m.signature}` : ''}`
