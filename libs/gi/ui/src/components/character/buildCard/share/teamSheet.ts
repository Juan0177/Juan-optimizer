import { drawTeamDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  consName,
  pct,
  refinement,
  setIcons,
  setsName,
  type TeamPictureModel,
  weaponName,
} from './model'
import { drawMode, noteLines } from './notes'
import { drawStamp, drawTurnLines } from './parts'

const M = 28
const COL = 184
const PORTRAIT = 184
const ITEM = 72
const TITLE = 84
const LABEL = 168
const WEAPON = { size: 17, min: 13, lines: 3, icon: 44, gap: 8 } as const
/** (two long names, a 2+2, on four lines) */
const SETS = { ...WEAPON, min: 12, lines: 4 } as const
const TABLE = { name: 236, damage: 146, share: 98, field: 86, er: 90 }

const sheetWidth = (n: number) => 2 * M + Math.max(n, 2) * COL + 656

/**
 * A theorycrafting sheet: one grid of cells. The team and its DPS across the top, the members with
 * their weapon and sets beside the table of their damage, then the rotation and what it was run
 * under.
 */
function drawSheet(k: ShareKit, s: TeamPictureModel): number {
  const { p } = k
  const n = s.members.length
  const W = sheetWidth(n)
  const w = W - 2 * M
  const col = (Math.max(n, 2) * COL) / n
  const tableX = M + n * col
  const cells: [number, number, number, number][] = []
  const cell = (x: number, y: number, cw: number, h: number, color: string) => {
    k.fill(x, y, cw, h, color)
    cells.push([x, y, cw, h])
  }
  const heading = { size: 20, weight: 700 }

  // the team, its DPS (without its name: the game mode and the rotation's length lead)
  let y = M
  const title = s.name || [s.mode, s.seconds].filter(Boolean).join(' · ')
  if (title) {
    cell(M, y, tableX - M, TITLE, p.head)
    k.block(title, M + 22, y + 7, tableX - M - 44, TITLE - 14, {
      size: s.name ? 32 : 28,
      min: 18,
      near: s.name ? 26 : 22,
      weight: s.name ? 780 : 720,
      lines: 2,
    })
  }
  const figureX = title ? tableX : M
  cell(figureX, y, W - M - figureX, TITLE, p.head)
  const unit = { size: 22, weight: 700, color: p.muted }
  const unitW = k.width(s.unit, unit)
  const right = W - M - 20
  k.text(s.unit, right, k.middle(y + TITLE / 2, 50), {
    ...unit,
    align: 'right',
  })
  k.text(s.figure, right - unitW - 9, k.middle(y + TITLE / 2, 50), {
    size: 50,
    weight: 800,
    tracking: -1.4,
    align: 'right',
  })
  if (s.name) {
    const aside = (at: number) =>
      drawMode(k, s.mode, s.seconds ?? '', tableX + 20, at, 230, { size: 20 })
    aside(y + (TITLE - k.measured(() => aside(0))) / 2)
  }
  y += TITLE

  // the members: face, weapon, sets
  const weaponH = Math.max(
    ...s.members.map((m) => k.itemHeight(weaponName(m), col - 16, ITEM, WEAPON))
  )
  const setsH = Math.max(
    ...s.members.map((m) => k.itemHeight(setsName(m), col - 16, ITEM, SETS))
  )
  s.members.forEach((m, i) => {
    const x = M + i * col
    cell(x, y, col, PORTRAIT, k.tint(m.hue, 'portrait'))
    k.face(m.face, x, y, col, PORTRAIT)
    const light = k.tint(m.hue)
    let my = y + PORTRAIT
    cell(x, my, col, weaponH, light)
    k.item(weaponName(m), [m.weapon.icon], x + 10, my, col - 16, weaponH, {
      ...WEAPON,
      tail: refinement(m),
    })
    my += weaponH
    cell(x, my, col, setsH, light)
    k.item(setsName(m), setIcons(m), x + 10, my, col - 16, setsH, SETS)
  })

  // the table: a row a member, then the team's
  const field = s.members.some((m) => m.field)
  const spec = [
    { key: 'name', label: s.labels.team, w: TABLE.name },
    { key: 'damage', label: s.labels.damage, w: TABLE.damage },
    { key: 'share', label: s.labels.share, w: TABLE.share },
    ...(field
      ? [{ key: 'field', label: s.labels.field, w: TABLE.field } as const]
      : []),
    { key: 'er', label: s.labels.er, w: TABLE.er },
  ] as const
  const scale = (W - M - tableX) / spec.reduce((a, c) => a + c.w, 0)
  let cx = tableX
  const cols = spec.map((c) => {
    const at = { ...c, x: cx, w: c.w * scale }
    cx += at.w
    return at
  })
  const bodyH = PORTRAIT + weaponH + setsH
  const headH = 48
  const rowH = (bodyH - headH) / (n + 1)
  for (const c of cols) {
    cell(c.x, y, c.w, headH, p.head)
    k.block(c.label, c.x + 14, y, c.w - 28, headH, {
      ...heading,
      align: c.key === 'name' ? 'left' : 'right',
      min: 13,
    })
  }
  s.members.forEach((m, i) => {
    const ry = y + headH + i * rowH
    const values = {
      name: consName(m),
      damage: m.damage,
      share: pct(m.share),
      field: m.field ?? '–',
      er: m.er,
    }
    for (const c of cols) {
      cell(c.x, ry, c.w, rowH, k.tint(m.hue))
      if (c.key === 'name')
        k.block(values.name, c.x + 14, ry, c.w - 24, rowH, {
          size: 21,
          min: 14,
          weight: 680,
        })
      else
        k.text(values[c.key], c.x + c.w - 14, k.middle(ry + rowH / 2, 21), {
          size: 21,
          weight: c.key === 'damage' || c.key === 'share' ? 680 : 550,
          tabular: true,
          align: 'right',
          max: c.w - 22,
          min: 13,
        })
    }
  })
  const ty = y + headH + n * rowH
  const damage = cols[1]
  cell(tableX, ty, damage.x - tableX, rowH, p.head)
  cell(damage.x, ty, W - M - damage.x, rowH, p.head)
  k.block(s.labels.total, tableX + 14, ty, damage.x - tableX - 24, rowH, {
    ...heading,
    size: 21,
  })
  k.text(s.total, damage.x + damage.w - 14, k.middle(ty + rowH / 2, 21), {
    size: 21,
    weight: 750,
    tabular: true,
    align: 'right',
  })
  k.text(s.labels.dpr, damage.x + damage.w + 14, k.middle(ty + rowH / 2, 19), {
    size: 19,
    weight: 650,
    color: p.muted,
  })
  y += bodyH

  // the rotation, on as many lines as it needs
  for (const r of s.rotations) {
    if (!r.turns.length) continue
    const at = cells.length
    cells.push([0, 0, 0, 0], [0, 0, 0, 0])
    const textW = w - LABEL - 48
    const h = k.measured(() => drawTurnLines(k, r.turns, 0, 0, textW)) + 30
    k.fill(M, y, LABEL, h, p.head)
    k.fill(M + LABEL, y, w - LABEL, h, p.panel)
    cells[at] = [M, y, LABEL, h]
    cells[at + 1] = [M + LABEL, y, w - LABEL, h]
    k.block(r.label, M + 12, y, LABEL - 24, h, {
      ...heading,
      min: 14,
      align: 'center',
      lines: 2,
    })
    drawTurnLines(k, r.turns, M + LABEL + 24, y + 15, textW)
    y += h
  }

  // what it was run under: the enemy and the notes, side by side where each fits one line
  const facts = [
    [s.labels.enemy, s.enemy],
    [s.labels.notes, s.notes],
  ].filter((fact): fact is [string, string] => !!fact[1])
  const type = { size: 18, weight: 550 }
  const lead = 27
  const needed = facts.map(([, value]) => k.width(value, type) + 41)
  const room = w - facts.length * LABEL
  const extra = (room - needed.reduce((a, b) => a + b, 0)) / facts.length
  const oneRow = extra >= 0 && !facts.some(([, value]) => value.includes('\n'))
  let fx = M
  facts.forEach(([name, value], i) => {
    const vw = oneRow ? needed[i] + extra : w - LABEL
    const lines = noteLines(k, value, vw - 40, type)
    const h = lines.length * lead + 25
    cell(fx, y, LABEL, h, p.head)
    k.block(name, fx + 12, y, LABEL - 24, h, {
      ...heading,
      min: 14,
      align: 'center',
    })
    cell(fx + LABEL, y, vw, h, p.panel)
    lines.forEach((line, j) =>
      k.text(
        line,
        fx + LABEL + vw / 2,
        k.middle(y + 12.5 + (j + 0.5) * lead, 18),
        {
          ...type,
          align: 'center',
        }
      )
    )
    if (oneRow) fx += LABEL + vw
    if (!oneRow || i === facts.length - 1) y += h
  })

  // the grid over the cells, each line drawn once
  k.ctx.fillStyle = p.line
  for (const [x, cy, cw, h] of cells) {
    const [l, t, r, b] = [x, cy, x + cw, cy + h].map(Math.round)
    k.ctx.fillRect(l, t, r - l, 1)
    k.ctx.fillRect(l, b, r - l + 1, 1)
    k.ctx.fillRect(l, t, 1, b - t)
    k.ctx.fillRect(r, t, 1, b - t)
  }
  y += drawTeamDetails(k, s, M, y + 18, w) // juanlab
  drawStamp(k, s.stamp, s.mark, W - M, y + 25, 15)
  return y + 48
}

export const sheetLayout: ShareLayout<TeamPictureModel> = {
  width: (s) => sheetWidth(s.members.length),
  draw: drawSheet,
}
