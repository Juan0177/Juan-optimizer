// juanlab: the detailed view on Stellar's themed sheets: a band with each member's main stats and
// stats out of combat, between the sheet's body and its footer, in the theme's colours and type
import { GAP, M, SHEET_W, type SheetImages, type SheetKit } from './kqmSheetKit'
import type { SheetModel } from './kqmSheetLayouts'
import type { KqmSheetTheme } from './kqmSheetThemes'
import {
  drawKqmCardDetails,
  KQM_CARD_DETAILS_H,
  type KqmDetailsLook,
} from './renderKqmCard'

const CW = SHEET_W - 2 * M
/** a member's head over its block: its face and name */
const HEAD = 48
const FACE = 36

const hasDetails = (s: SheetModel) => s.members.some((m) => m.details)

/** The band's height with the gap after it (none without details: the sheet as Stellar's) */
export function detailsBandHeight(s: SheetModel) {
  return hasDetails(s) ? HEAD + KQM_CARD_DETAILS_H + GAP : 0
}

/** The theme's look for the stats: its text, muted text, rule and type, a change in its accent */
export function detailsLookOf(theme: KqmSheetTheme): KqmDetailsLook {
  return {
    text: theme.text,
    secondary: theme.muted,
    changed: theme.dark ? '#8fb8ff' : '#2557a7',
    changedTint: theme.dark
      ? 'rgba(143, 184, 255, 0.16)'
      : 'rgba(37, 87, 167, 0.12)',
    rule: theme.grid,
    family: theme.font,
  }
}

/**
 * The band at `y`, a column per member (its tint, face and name over its stats); returns where the
 * footer goes next (`y` itself without details)
 */
export function drawDetailsBand(
  k: SheetKit,
  s: SheetModel,
  img: SheetImages | undefined,
  y: number
) {
  if (!hasDetails(s)) return y
  const { ctx, theme } = k
  const n = Math.max(1, s.members.length)
  const colW = CW / n
  const h = HEAD + KQM_CARD_DETAILS_H
  const look = detailsLookOf(theme)
  k.table(M, y, CW, h, () => {
    s.members.forEach((m, i) => {
      const x = M + i * colW
      k.cell(x, y, colW, HEAD, k.tone(m.hue, 'portrait'))
      const face = img?.faces[i]
      if (face) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(x + 12 + FACE / 2, y + HEAD / 2, FACE / 2, 0, Math.PI * 2)
        ctx.clip()
        ctx.drawImage(face, x + 12, y + (HEAD - FACE) / 2, FACE, FACE)
        ctx.restore()
      }
      k.write(
        `C${m.constellation} ${m.name}`,
        x + 12 + (face ? FACE + 6 : 0),
        y,
        colW - 24 - (face ? FACE + 6 : 0),
        HEAD,
        {
          size: 19,
          minSize: 14,
          weight: 700,
          align: 'left',
          pad: 4,
          color: theme.headText,
        }
      )
      k.cell(x, y + HEAD, colW, KQM_CARD_DETAILS_H, theme.cell)
      if (m.details) drawKqmCardDetails(ctx, m.details, x, y + HEAD, colW, look)
    })
  })
  return y + h + GAP
}
