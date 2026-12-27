import { drawTeamDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  consLine,
  largestShare,
  pct,
  refinement,
  setIcons,
  setsName,
  type TeamPictureModel,
  weaponName,
} from './model'
import { drawFoot, drawHead, drawRotations } from './parts'

const M = 40
const GAP = 14
const COL = 289
const PORTRAIT = 196
const PAD = 18
const ITEM = 64

const cardsWidth = (n: number) =>
  2 * M + Math.max(n, 3) * COL + (Math.max(n, 3) - 1) * GAP

/** A card a member, side by side: its face, its part of the damage, its weapon and sets */
function drawCards(k: ShareKit, s: TeamPictureModel): number {
  const { p } = k
  const n = s.members.length
  const W = cardsWidth(n)
  const w = W - 2 * M
  let y = 32
  y +=
    drawHead(
      k,
      {
        title: s.name,
        mode: s.mode,
        line: s.line,
        figure: s.figure,
        unit: s.unit,
      },
      M,
      y,
      w
    ) + 22
  const cardW = (w - (n - 1) * GAP) / n
  const largest = largestShare(s)
  const H = PORTRAIT + 126 + 2 * ITEM + 54
  s.members.forEach((m, i) => {
    const x = M + i * (cardW + GAP)
    const inner = cardW - 2 * PAD
    k.box(x, y, cardW, H, 16, p.panel, () =>
      k.portrait(m.face, m.hue, x, y, cardW, PORTRAIT)
    )
    let cy = y + PORTRAIT
    const cons = { size: 19, weight: 650, color: p.muted } as const
    const consW = k.width(consLine(m), cons)
    k.block(m.name, x + PAD, cy + 8, inner - consW - 12, 46, {
      size: 24,
      min: 17,
      weight: 760,
    })
    k.text(consLine(m), x + cardW - PAD, k.middle(cy + 31, 19), {
      ...cons,
      align: 'right',
    })
    cy += 54
    k.text(pct(m.share), x + PAD, cy + 32, {
      size: 38,
      weight: 800,
      tracking: -1,
    })
    k.text(m.damage, x + cardW - PAD, cy + 32, {
      size: 20,
      weight: 600,
      tabular: true,
      align: 'right',
    })
    k.bar(x + PAD, cy + 46, inner, 9, m.share / largest, k.ink(m.hue))
    cy += 72
    const item = { size: 18, min: 13, weight: 600, icon: 46 }
    k.rule(x, cy, cardW)
    k.item(weaponName(m), [m.weapon.icon], x + PAD - 4, cy, inner + 4, ITEM, {
      ...item,
      tail: refinement(m),
    })
    cy += ITEM
    k.rule(x, cy, cardW)
    k.item(setsName(m), setIcons(m), x + PAD - 4, cy, inner + 4, ITEM, item)
    cy += ITEM
    k.rule(x, cy, cardW)
    const label = { size: 17, weight: 550, color: p.muted }
    const value = { size: 19, weight: 700 }
    const at = k.middle(cy + 27, 18)
    if (m.field) {
      const lw = k.text(s.labels.field, x + PAD, at, label)
      k.text(m.field, x + PAD + lw + 7, at, value)
    }
    const vw = k.text(m.er, x + cardW - PAD, at, { ...value, align: 'right' })
    k.text(s.labels.er, x + cardW - PAD - vw - 7, at, {
      ...label,
      align: 'right',
    })
  })
  y += H + 22
  const rotations = drawRotations(k, s.rotations, s.members, M, y, w)
  y += rotations ? rotations + 22 : 0
  y += drawTeamDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 28
}

export const cardsLayout: ShareLayout<TeamPictureModel> = {
  width: (s) => cardsWidth(s.members.length),
  draw: drawCards,
}
