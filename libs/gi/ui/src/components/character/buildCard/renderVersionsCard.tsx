import type { CardFace, CardGear } from './renderKqmCard'
import type { KqmCardDetails } from './share/details'
import { elementHue, GAME_ELEMENT } from './share/elements'
import { VERSIONS_LAYOUTS } from './share/layouts'
import { mainOf, versionsModel } from './share/load'
import { sharePalette } from './share/palettes'
import type { ShareRotation } from './share/parts'
import { drawPicture } from './share/picture'
import {
  DEFAULT_SHARE_STYLE,
  type ShareStyle,
  type VersionsLayoutId,
} from './share/style'

/** A member of a team on the versions picture */
export type VersionsCardMember = CardFace &
  CardGear & {
    name: string
    constellation: number
    /** its weapon's refinement when that is its signature weapon: "C2R1" on its plate */
    signature?: number
    /** its share of the team's damage, 0…1 */
    share?: number
    /** its time on the field per rotation ("12.3s"), when known */
    field?: string
    /** the Energy Recharge it needs ("125%"), when known */
    er?: string
    /** juanlab: le sue statistiche principali e fuori combattimento (vista Dettagliata) */
    details?: KqmCardDetails
  }

/** A team on the versions picture: the original or one of its versions */
export type VersionsCardTeam = {
  members: VersionsCardMember[]
  /** team DPS (or damage per rotation), formatted, and the number the teams are compared by */
  dps: string
  value: number
  /** the rotation's length ("20.1 s") */
  seconds?: string
  /** juanlab: il suo danno per rotazione, accanto al DPS (quando è al secondo) */
  dpr?: string
  /** the written rotations as they are played: the first one if it is its own, then the one that
   * goes round */
  rotations: ShareRotation[]
}

export type VersionsCardData = {
  /** the original team's name */
  title: string
  /** the game mode they were run for, when it is not the usual one ("Stygian Onslaught") */
  mode?: string
  teams: VersionsCardTeam[]
  /** best first: each numbered by its place (absent: as arranged, unnumbered) */
  ranked?: boolean
  /** what they were all run under (`joinNotes`: "KQM Standards · Talents 10/10/10", "First 4"…) */
  notes: string
  /** juanlab: sotto le fasce della vista Dettagliata */
  detailsNote?: string
  /** it shows unreleased content: this name over the whole picture */
  beta?: string
  labels: {
    dps: string
    /** share of the damage, field time, Energy Recharge needed */
    share: string
    field: string
    er: string
    stamp: string
    /** juanlab: l'unità del danno per rotazione ("DPR") */
    dpr?: string
  }
}

/** The best team's main damage dealer's element color: the "element" colors are made from it */
export const versionsCardHue = ({ teams }: VersionsCardData) => {
  const best = teams.reduce<VersionsCardTeam | undefined>(
    (a, b) => (!a || b.value > a.value ? b : a),
    undefined
  )
  const main = best && mainOf(best.members)
  return main ? elementHue(main) : GAME_ELEMENT['physical']
}

/**
 * A team and its versions compared in one picture to share, in the layout and colors picked: each
 * team's DPS and how it stands against the best one's, its members with their constellation, weapon
 * and sets, and, where the layout has the room, their figures and the rotation. `small`: a
 * thumbnail of it.
 */
export async function renderVersionsCard(
  data: VersionsCardData,
  { layout, colors, name = true }: ShareStyle<VersionsLayoutId> = {
    layout: DEFAULT_SHARE_STYLE.versions,
    colors: DEFAULT_SHARE_STYLE.colors,
  },
  scale = 2,
  small = false
): Promise<HTMLCanvasElement> {
  const drawn = VERSIONS_LAYOUTS[layout]
  const model = await versionsModel(name ? data : { ...data, title: '' }, {
    art: drawn.art,
    small,
  })
  const palette = sharePalette(colors, versionsCardHue(data))
  return drawPicture(drawn, model, palette, scale, data.beta)
}
