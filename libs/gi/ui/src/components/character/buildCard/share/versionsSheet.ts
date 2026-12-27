import { drawVersionsDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  investment,
  pct,
  refinement,
  setIcons,
  setsName,
  type VersionPictureMember,
  type VersionPictureTeam,
  type VersionsPictureModel,
  weaponName,
} from './model'
import { across, drawFoot, drawPlate, drawTurnLines } from './parts'

const M = 28
/** Between two tables beside each other */
const GUTTER = 24
const LEAD = 200
const COL = 226
const TURNS = 350
const HEAD = 72
const TOP = 80
const STAT = 36
const ITEM = 50
const WEAPON = {
  size: 16,
  min: 12,
  near: 15,
  weight: 600,
  lines: 2,
  icon: 38,
  gap: 7,
} as const
const SETS = { ...WEAPON, lines: 3 } as const

const most = (s: VersionsPictureModel) =>
  Math.max(...s.teams.map((t) => t.members.length))
const turnsWidth = (cols: number) => TURNS + (4 - cols) * 60
const tableWidth = (s: VersionsPictureModel) =>
  LEAD + most(s) * COL + turnsWidth(most(s))
/** (a row is about this tall) */
const ROW = 224
const tables = (s: VersionsPictureModel) =>
  across(s.teams.length, tableWidth(s) + GUTTER, ROW, 1)
const versionsSheetWidth = (s: VersionsPictureModel) =>
  2 * M + tables(s) * (tableWidth(s) + GUTTER) - GUTTER

type Cell = (x: number, y: number, w: number, h: number, color: string) => void
/** A team's row: its weapons' height and its sets', its rotation's, and what it takes in all */
type Row = {
  items: readonly [weapon: number, sets: number]
  turns: number
  gear: number
  h: number
}

/**
 * A theorycrafting table: a row a team, a column a member, so the same member's gear is compared
 * down the sheet; each team's DPS before it, its rotation after it. Many teams go on in a table
 * beside it.
 */
function drawVersionsSheet(k: ShareKit, s: VersionsPictureModel): number {
  const { p } = k
  const w = versionsSheetWidth(s) - 2 * M
  const n = s.teams.length
  const cols = most(s)
  const beside = tables(s)
  const down = Math.ceil(n / beside)
  const cells: [number, number, number, number][] = []
  const cell: Cell = (x, y, cw, h, color) => {
    k.fill(x, y, cw, h, color)
    cells.push([x, y, cw, h])
  }
  let y = M
  if (s.title || s.mode) {
    cell(M, y, w, HEAD, p.head)
    const aside = { size: 21, weight: 720 }
    const asideW = s.title && s.mode ? k.width(s.mode, aside) + 32 : 0
    k.block(s.title || s.mode!, M + 20, y + 6, w - 40 - asideW, HEAD - 12, {
      size: s.title ? 31 : 27,
      min: 18,
      weight: 780,
      lines: 2,
    })
    if (asideW)
      k.text(s.mode!, M + w - 20, k.middle(y + HEAD / 2, aside.size), {
        ...aside,
        align: 'right',
      })
    y += HEAD
  }

  const rows = s.teams.map((team) => measureRow(k, team, turnsWidth(cols)))
  for (let i = 0; i < down; i++) {
    const places = Array.from(
      { length: beside },
      (_, table) => table * down + i
    ).filter((at) => at < n)
    const h = Math.max(...places.map((at) => rows[at].h))
    places.forEach((at, table) => {
      const x = M + table * (tableWidth(s) + GUTTER)
      drawRow(k, s, at, cols, { ...rows[at], h }, x, y, cell)
    })
    y += h
  }

  k.ctx.fillStyle = p.line
  for (const [x, cy, cw, h] of cells) {
    const [l, t, r, b] = [x, cy, x + cw, cy + h].map(Math.round)
    k.ctx.fillRect(l, t, r - l, 1)
    k.ctx.fillRect(l, b, r - l + 1, 1)
    k.ctx.fillRect(l, t, 1, b - t)
    k.ctx.fillRect(r, t, 1, b - t)
  }
  y += 14
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 18
}

/** A team's rotation on as many lines as it needs (the row is as tall); returns their height */
function drawTurns(
  k: ShareKit,
  { rotations }: VersionPictureTeam,
  x: number,
  top: number,
  w: number
): number {
  let used = 0
  for (const r of rotations) {
    if (!r.turns.length) continue
    if (rotations.length > 1) {
      k.text(r.label, x + w / 2, top + used + 14, {
        size: 14,
        weight: 650,
        align: 'center',
        color: k.p.muted,
      })
      used += 22
    }
    used += drawTurnLines(k, r.turns, x + 14, top + used, w - 28, 17)
    used += 8
  }
  return Math.max(0, used - 8)
}

function measureRow(
  k: ShareKit,
  team: VersionPictureTeam,
  turnsW: number
): Row {
  const turns = k.measured(() => drawTurns(k, team, 0, 0, turnsW))
  const tallest = (
    name: (m: VersionPictureMember) => string,
    type: typeof WEAPON | typeof SETS
  ) =>
    Math.max(
      ...team.members.map((m) => k.itemHeight(name(m), COL - 16, ITEM, type))
    )
  const items = [tallest(weaponName, WEAPON), tallest(setsName, SETS)] as const
  const gear = TOP + STAT + items[0] + items[1]
  return { items, turns, gear, h: Math.max(gear, turns + 24) }
}

function drawRow(
  k: ShareKit,
  s: VersionsPictureModel,
  place: number,
  cols: number,
  { items, turns, gear, h }: Row,
  left: number,
  y: number,
  cell: Cell
) {
  const { p } = k
  const team = s.teams[place]
  const extra = (h - gear) / 3

  // the team's place, DPS and rotation length
  cell(left, y, LEAD, h, p.head)
  const mid = left + LEAD / 2
  const cy = y + h / 2
  if (s.ranked)
    k.text(`#${place + 1}`, mid, cy - 42, {
      size: 19,
      weight: 700,
      align: 'center',
      color: p.muted,
    })
  k.text(team.dps, mid, cy + 6, {
    size: 38,
    min: 24,
    weight: 800,
    tracking: -1,
    align: 'center',
    max: LEAD - 20,
  })
  k.text(
    [pct(team.ratio), team.seconds].filter(Boolean).join('  ·  '),
    mid,
    cy + 38,
    { size: 17, weight: 620, align: 'center', color: p.muted, max: LEAD - 16 }
  )

  // a column a member
  for (let j = 0; j < cols; j++) {
    const m = team.members[j]
    const x = left + LEAD + j * COL
    if (!m) {
      cell(x, y, COL, h, p.panel)
      continue
    }
    const light = k.tint(m.hue)
    cell(x, y, COL, TOP, light)
    k.fill(x, y, TOP, TOP, k.tint(m.hue, 'portrait'))
    k.face(m.face, x, y, TOP, TOP)
    const tx = x + TOP + 10
    const tw = COL - TOP - 16
    k.block(m.name, tx, y + 6, tw, 38, {
      size: 17,
      min: 13,
      near: 16,
      weight: 720,
      lines: 2,
    })
    drawPlate(k, investment(m), m.constellation, tx, y + 48, 15)
    k.text(m.share, x + COL - 10, k.middle(y + 59, 18), {
      size: 18,
      weight: 760,
      align: 'right',
    })
    let top = y + TOP
    cell(x, top, COL, STAT + extra, light)
    const label = { size: 14, weight: 550, color: p.muted } as const
    const value = { size: 16, weight: 680 } as const
    const at = k.middle(top + (STAT + extra) / 2, 15)
    if (m.field) {
      const lw = k.text(s.labels.field, x + 12, at, label)
      k.text(m.field, x + 12 + lw + 5, at, value)
    }
    if (m.er) {
      const vw = k.text(m.er, x + COL - 10, at, { ...value, align: 'right' })
      k.text(s.labels.er, x + COL - 15 - vw, at, { ...label, align: 'right' })
    }
    top += STAT + extra
    const [weaponH, setsH] = items.map((ih) => ih + extra)
    cell(x, top, COL, weaponH, light)
    k.item(weaponName(m), [m.weapon.icon], x + 8, top, COL - 16, weaponH, {
      ...WEAPON,
      tail: refinement(m),
    })
    top += weaponH
    cell(x, top, COL, setsH, light)
    k.item(setsName(m), setIcons(m), x + 8, top, COL - 16, setsH, SETS)
  }

  // its rotation
  const turnsX = left + LEAD + cols * COL
  const turnsW = turnsWidth(cols)
  cell(turnsX, y, turnsW, h, p.panel)
  drawTurns(k, team, turnsX, y + (h - turns) / 2, turnsW)
}

export const versionsSheetLayout: ShareLayout<VersionsPictureModel> = {
  width: versionsSheetWidth,
  draw: drawVersionsSheet,
}
