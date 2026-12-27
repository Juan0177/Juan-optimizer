import { drawTeamDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  consLine,
  pct,
  refinement,
  setIcons,
  setsName,
  type TeamPictureModel,
  weaponName,
} from './model'
import { drawMode } from './notes'
import { mix } from './palettes'
import { drawFoot, drawRotations } from './parts'

const M = 32
const GAP = 14
const R = 18
const SIDE = 400
const TILE = 208
const W = 1280

/** Tiles: the team's figure and how it splits, a tile a member, the rotation */
function drawBoard(k: ShareKit, s: TeamPictureModel): number {
  const { p } = k
  const w = W - 2 * M
  const n = s.members.length
  const cols = n >= 3 ? 2 : 1
  const rows = Math.ceil(n / cols)
  const tileH = n === 1 ? (s.mode ? 318 : 292) : TILE
  const H = rows * tileH + (rows - 1) * GAP
  const y0 = M

  // the figure, and its split
  k.box(M, y0, SIDE, H, R, p.panel)
  const x = M + 26
  const inner = SIDE - 52
  const title = { size: 28, min: 17, weight: 760, lines: 3 } as const
  const f = k.fit(s.name, inner, title, n === 1 ? 60 : 84)
  const th = s.name ? f.lines.length * f.size * 1.22 : 0
  k.block(s.name, x, y0 + 24, inner, th, { ...title, size: f.size })
  const legend = n * 34
  const barY = y0 + H - 24 - legend - 32
  const size = 74
  const figure = { size, weight: 820, tracking: -size * 0.035 }
  const unit = { size: 26, weight: 700, color: p.muted }
  const mode = (at: number) =>
    drawMode(k, s.mode, s.line, x, at, inner, { size: 17 })
  const under = k.measured(() => mode(0)) + 25
  const free = barY - (y0 + 24 + th) - size * 0.73 - under
  const base = y0 + 24 + th + size * 0.73 + free * 0.45
  const fw = k.text(s.figure, x - 3, base, {
    ...figure,
    max: inner - k.width(s.unit, unit) - 10,
    min: 44,
  })
  k.text(s.unit, x + fw + 8, base, unit)
  mode(base + 20)
  // (one element's second, third… member in another shade of it)
  const inks = s.members.map((m, i) => {
    const ink = k.ink(m.hue)
    const before = s.members.slice(0, i).filter((o) => o.hue === m.hue).length
    return [
      ink,
      mix(ink, p.panel, 0.5),
      mix(ink, p.text, 0.5),
      mix(ink, p.dark ? p.panel : p.text, 0.26),
    ][before % 4]
  })
  let bx = x
  k.ctx.save()
  k.path(x, barY, inner, 16, 8)
  k.ctx.clip()
  s.members.forEach((m, i) => {
    const bw = inner * m.share
    k.fill(bx, barY, bw, 16, inks[i])
    k.fill(bx + bw - 1, barY, 2, 16, p.panel)
    bx += bw
  })
  k.ctx.restore()
  s.members.forEach((m, i) => {
    const cy = barY + 32 + i * 34 + 17
    k.round(x, cy - 6, 12, 12, 4, inks[i])
    k.text(m.name, x + 24, k.middle(cy, 18), {
      size: 18,
      weight: 620,
      max: inner - 24 - 78 - k.width(m.damage, { size: 16, weight: 550 }) - 14,
      min: 13,
    })
    k.text(pct(m.share), x + inner, k.middle(cy, 18), {
      size: 18,
      weight: 760,
      align: 'right',
      tabular: true,
    })
    k.text(m.damage, x + inner - 78, k.middle(cy, 16), {
      size: 16,
      weight: 550,
      color: p.muted,
      align: 'right',
      tabular: true,
    })
  })

  // a tile a member
  const gx = M + SIDE + GAP
  const gw = W - M - gx
  s.members.forEach((m, i) => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, n - row * cols)
    const tw = (gw - (inRow - 1) * GAP) / inRow
    const tx = gx + (i % cols) * (tw + GAP)
    const ty = y0 + row * (tileH + GAP)
    k.box(tx, ty, tw, tileH, R, k.tint(m.hue))
    const pad = 16
    const face = 74
    k.avatar(m.face, m.hue, tx + pad, ty + pad, face, 14)
    const nx = tx + pad + face + 14
    const nw = tw - pad - (nx - tx)
    const name = { size: 23, min: 17, weight: 760 } as const
    k.block(m.name, nx, ty + pad + 4, nw, 34, name)
    const at = ty + pad + 56
    const small = { size: 17, weight: 550, color: p.muted } as const
    const strong = { size: 18, weight: 700 } as const
    let sx = nx + k.text(consLine(m), nx, at, strong) + 16
    if (m.field) {
      sx += k.text(s.labels.field, sx, at, small) + 6
      sx += k.text(m.field, sx, at, strong) + 16
    }
    sx += k.text(s.labels.er, sx, at, small) + 6
    k.text(m.er, sx, at, strong)
    const rest = Math.min(116, tileH - pad - face - 12 - 10)
    const item = { size: 18, min: 14, near: 15, weight: 600, icon: 42 }
    const iy = ty + pad + face + 12
    k.item(
      weaponName(m),
      [m.weapon.icon],
      tx + pad,
      iy,
      tw - 2 * pad,
      rest / 2,
      { ...item, tail: refinement(m) }
    )
    k.item(
      setsName(m),
      setIcons(m),
      tx + pad,
      iy + rest / 2,
      tw - 2 * pad,
      rest / 2,
      item
    )
  })
  let y = y0 + H + GAP

  // the rotations' own tile
  if (s.rotations.some((r) => r.turns.length)) {
    const h =
      k.measured(() => drawRotations(k, s.rotations, s.members, 0, 0, w - 52)) +
      40
    k.box(M, y, w, h, R, p.panel)
    drawRotations(k, s.rotations, s.members, M + 26, y + 20, w - 52)
    y += h + 16
  }
  y += drawTeamDetails(k, s, M + 6, y, w - 12) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M + 6, y, w - 12)
  return y + 22
}

export const boardLayout: ShareLayout<TeamPictureModel> = {
  width: () => W,
  draw: drawBoard,
}
