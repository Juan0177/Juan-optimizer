import { characterAsset } from '@genshin-optimizer/gi/assets'
import {
  charIllustration,
  charSplash,
  charSplashFace,
  charSplashSmall,
} from '@genshin-optimizer/gi/char-cards'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { cardElementColor } from './buildCardData'
import type { KqmCardDetails } from './share/details'
import { elementHue, GAME_ELEMENT } from './share/elements'
import { TEAM_LAYOUTS } from './share/layouts'
import { mainOf, teamModel } from './share/load'
import { sharePalette } from './share/palettes'
import type { ShareRotation } from './share/parts'
import { drawPicture } from './share/picture'
import { DEFAULT_SHARE_STYLE, type ShareStyle } from './share/style'

// juanlab: la vista Dettagliata (share/details)
export type { KqmCardDetails } from './share/details'

/** A member's art and color, for every share picture (`kqmCardFace`) */
export type CardFace = {
  /** its element ("cryo"): its cells' tints */
  element: string
  elementColor: string
  /** its face icon */
  face: string
  /** its splash art (the layouts with art), and a small copy of it for a thumbnail */
  splash?: string
  splashSmall?: string
  /** where its face is in it (fractions of its width and height), if known */
  splashFace?: readonly [number, number]
}

/** What a member holds */
export type CardGear = {
  weapon: { name: string; refinement: number; icon?: string }
  /** its set bonuses: name and icon (two for 2+2) */
  sets: { name: string; icon?: string }[]
}

/** A member on the KQM sheet */
export type KqmCardMember = CardFace &
  CardGear & {
    name: string
    constellation: number
    /** its level, when below the cap */
    level?: number
    /** its damage per rotation, formatted */
    damage: string
    /** its share of the team's damage, 0…1 */
    share: number
    /** its time on the field per rotation ("13.2s"), when known */
    field?: string
    /** its Energy Recharge ("111%") */
    er: string
    /** juanlab: le sue statistiche principali e fuori combattimento (vista Dettagliata) */
    details?: KqmCardDetails
  }

/** What a team plays once before its written rotation goes round */
export type CardOpener = {
  /** "First rotation"; "Setup" when it is only what comes before the rotation */
  label: string
  /** its members' turns apart */
  turns: string[]
}

/** Everything a team's picture shows, as plain text and image URLs */
export type KqmCardData = {
  name: string
  /** the game mode it was run for, when it is not the usual one ("Stygian Onslaught") */
  mode?: string
  members: KqmCardMember[]
  /** the team's damage per rotation, and per second when the rotation's length is known */
  total: string
  dps?: string
  /** "20.6s rotation" */
  seconds?: string
  /** the written rotations as they are played: the first one if it is its own, then the one that
   * goes round */
  rotations: ShareRotation[]
  /** the enemy, in one line (`enemyDetails`) */
  enemy?: string
  /** what else to know of it (`joinNotes`) */
  notes: string
  /** juanlab: sotto le fasce della vista Dettagliata (cosa lasciano fuori le statistiche) */
  detailsNote?: string
  /** it shows unreleased content: this name ("7.3 beta v5") over the whole sheet; absent: none */
  beta?: string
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
    siteName: string
  }
}

/** A member's face, splash and color for the share pictures */
export function kqmCardFace(characterKey: CharacterKey, gender: GenderKey) {
  const element = getCharEle(characterKey)
  return {
    element,
    elementColor: GAME_ELEMENT[element] ?? cardElementColor(element),
    face: characterAsset(characterKey, 'icon', gender) ?? '',
    splash:
      charSplash(characterKey, gender) ?? charIllustration(characterKey) ?? '',
    splashSmall: charSplashSmall(characterKey, gender),
    splashFace: charSplash(characterKey, gender)
      ? charSplashFace(characterKey, gender)
      : undefined,
  }
}

/** A team's picture's usual proportions, for its placeholder */
export const KQM_CARD_RATIO = '1280 / 800'

/** The main damage dealer's element color: the "element" colors are made from it */
export const teamCardHue = (data: KqmCardData) => {
  const main = mainOf(data.members)
  return main ? elementHue(main) : GAME_ELEMENT['physical']
}

/**
 * A team's result as a picture to share, in the layout and colors picked: its members with their
 * weapon and sets, each one's damage, share, field time and Energy Recharge, the team's damage per
 * second and rotation, the written rotation, and what it was worked out under. `small`: a
 * thumbnail of it.
 */
export async function renderKqmCard(
  data: KqmCardData,
  { layout, colors, name = true }: ShareStyle = {
    layout: DEFAULT_SHARE_STYLE.team,
    colors: DEFAULT_SHARE_STYLE.colors,
  },
  scale = 2,
  small = false
): Promise<HTMLCanvasElement> {
  const drawn = TEAM_LAYOUTS[layout]
  const model = await teamModel(name ? data : { ...data, name: '' }, {
    art: drawn.art,
    small,
  })
  const palette = sharePalette(colors, teamCardHue(data))
  return drawPicture(drawn, model, palette, scale, data.beta)
}
