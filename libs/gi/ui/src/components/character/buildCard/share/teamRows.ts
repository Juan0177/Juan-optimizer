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
const ROW = 108
const GAP = 10
const W = 1280

/** A row a member: its face, weapon and sets, its part of the damage, its field time and ER */
function drawRows(k: ShareKit, s: TeamPictureModel): number {
  const { p } = k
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
    ) + 18

  const field = s.members.some((m) => m.field)
  const largest = largestShare(s)
  const erX = W - M - 24
  const fieldX = erX - 108
  const shareW = 270
  const shareX = (field ? fieldX : erX) - 96 - shareW
  const nameX = M + ROW + 20
  const gearX = nameX + 242
  const gearW = shareX - gearX - 28
  const heading = { size: 16, weight: 650, color: p.muted }
  k.text(s.labels.member, M + 2, y + 14, heading)
  k.text(`${s.labels.weapon} · ${s.labels.sets}`, gearX, y + 14, heading)
  k.text(s.labels.share, shareX, y + 14, heading)
  k.text(s.labels.damage, shareX + shareW, y + 14, {
    ...heading,
    align: 'right',
  })
  if (field)
    k.text(s.labels.field, fieldX, y + 14, { ...heading, align: 'right' })
  k.text(s.labels.er, erX, y + 14, { ...heading, align: 'right' })
  y += 26

  for (const m of s.members) {
    const cy = y + ROW / 2
    k.box(M, y, w, ROW, 14, p.panel, () => {
      k.fill(M, y, ROW, ROW, k.tint(m.hue, 'portrait'))
      k.face(m.face, M, y, ROW, ROW)
    })
    const fitted = k.fit(m.name, gearX - nameX - 20, {
      size: 25,
      min: 18,
      weight: 750,
      lines: 2,
    })
    const nameH = fitted.lines.length * fitted.size * 1.2
    const top = cy - (nameH + 26) / 2
    k.block(m.name, nameX, top, gearX - nameX - 20, nameH, {
      size: fitted.size,
      min: 18,
      weight: 750,
      lines: 2,
    })
    k.text(consLine(m), nameX, k.middle(top + nameH + 14, 18), {
      size: 18,
      weight: 650,
      color: p.muted,
    })
    const line = 42
    const item = {
      size: 19,
      min: 14,
      near: 15,
      weight: 600,
      lines: 2,
      icon: 38,
    } as const
    k.item(weaponName(m), [m.weapon.icon], gearX, cy - line - 2, gearW, line, {
      ...item,
      tail: refinement(m),
    })
    k.item(setsName(m), setIcons(m), gearX, cy + 2, gearW, line, item)
    const base = cy + 8
    k.text(pct(m.share), shareX, base, {
      size: 30,
      weight: 800,
      tracking: -0.6,
    })
    k.text(m.damage, shareX + shareW, base, {
      size: 21,
      weight: 600,
      tabular: true,
      align: 'right',
    })
    k.bar(shareX, base + 14, shareW, 9, m.share / largest, k.ink(m.hue))
    const figure = { size: 21, weight: 650, tabular: true } as const
    if (field)
      k.text(m.field ?? '–', fieldX, k.middle(cy, 21), {
        ...figure,
        align: 'right',
      })
    k.text(m.er, erX, k.middle(cy, 21), { ...figure, align: 'right' })
    y += ROW + GAP
  }
  y += 14
  const rotations = drawRotations(k, s.rotations, s.members, M, y, w)
  y += rotations ? rotations + 22 : 0
  y += drawTeamDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 28
}

export const rowsLayout: ShareLayout<TeamPictureModel> = {
  width: () => W,
  draw: drawRows,
}
