import { drawVersionsDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  refinement,
  setIcons,
  type VersionPictureMember,
  type VersionPictureTeam,
  type VersionsPictureModel,
  weaponName,
} from './model'
import { mix } from './palettes'
import { across, drawFoot, drawTitle, drawTurnLines } from './parts'

const M = 32
const GAP = 24
const TABLE = 800
const HEAD = 66
const PORTRAIT = 118
const NAME = 40
const STATS = 50
const ITEM = 52
const TURNS = 66
const LABEL = 104
const WEAPON = {
  size: 15,
  min: 12,
  near: 14,
  weight: 500,
  align: 'center',
  lines: 3,
  icon: 34,
  gap: 4,
} as const
const SETS = { ...WEAPON, lines: 4 } as const

/** (a table is about this tall with a rotation of a line or two) */
const TALL = 444
const columns = (n: number) =>
  across(n, TABLE + GAP, TALL + GAP, n <= 1 ? 1 : n <= 4 ? 2 : 3)
const simpleWidth = (n: number) => 2 * M + columns(n) * (TABLE + GAP) - GAP

const setsLine = (m: VersionPictureMember) =>
  m.sets.map((set) => set.name).join(' / ')

/** The heights of the weapons' row and the sets' */
type Items = readonly [weapon: number, sets: number]
const bodyHeight = ([weapon, sets]: Items) =>
  HEAD + PORTRAIT + NAME + STATS + weapon + sets

/** A rotation's row: its text's size and height, and the row's */
type TurnsRow = { size: number; text: number; h: number }
const TURNS_W = TABLE - LABEL - 28
/** On one line where that takes no smaller type than 14, else on as many as it needs */
function turnsRows(k: ShareKit, team: VersionPictureTeam): TurnsRow[] {
  return team.rotations.map(({ turns }) => {
    const at = (size: number) => ({
      size,
      text: k.measured(() => drawTurnLines(k, turns, 0, 0, TURNS_W, size)),
    })
    const one = [17, 16, 15, 14]
      .map(at)
      .find(({ size, text }) => text <= Math.round(size * 1.5))
    const row = one ?? at(15)
    return { ...row, h: Math.max(TURNS, row.text + 20) }
  })
}
const total = (rows: readonly TurnsRow[]) => rows.reduce((h, r) => h + r.h, 0)

/**
 * A plain ruled table a team, two or three across: its DPS, each member's face, figures, weapon and
 * sets, and the rotation as text
 */
function drawVersionsSimple(k: ShareKit, s: VersionsPictureModel): number {
  const n = s.teams.length
  const cols = columns(n)
  const w = simpleWidth(n) - 2 * M
  // (every table's rows as tall as the longest names need, so that the tables line up)
  const tallest = (
    name: (m: VersionPictureMember) => string,
    type: typeof WEAPON | typeof SETS
  ) =>
    Math.max(
      ...s.teams.flatMap(({ members }) =>
        members.map((m) =>
          k.itemHeight(name(m), TABLE / members.length - 12, ITEM, type)
        )
      )
    )
  const items: Items = [tallest(weaponName, WEAPON), tallest(setsLine, SETS)]
  let y = M
  y += drawTitle(k, s.title, M, y - 4, w)
  for (let i = 0; i < n; i += cols) {
    const row = s.teams.slice(i, i + cols)
    const turns = row.map((team) => turnsRows(k, team))
    // (the tables beside each other are as tall as the one with the longest rotation)
    const h = Math.max(...turns.map(total))
    row.forEach((team, j) => {
      const x = M + j * (TABLE + GAP)
      drawTeam(k, s, team, i + j, x, y, items, turns[j], h)
    })
    y += bodyHeight(items) + h + GAP
  }
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y - 6, w, 18)
  return y + 18
}

function drawTeam(
  k: ShareKit,
  s: VersionsPictureModel,
  team: VersionPictureTeam,
  place: number,
  x: number,
  y: number,
  items: Items,
  turns: readonly TurnsRow[],
  turnsH: number
) {
  const { p } = k
  const cells: [number, number, number, number][] = []
  const cell = (
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    color?: string
  ) => {
    if (color) k.fill(cx, cy, cw, ch, color)
    cells.push([cx, cy, cw, ch])
  }

  cell(x, y, TABLE, HEAD, p.head)
  const base = k.middle(y + HEAD / 2, 38)
  const quiet = { weight: 700, color: p.muted } as const
  const figure = k.text(team.dps, x + 16, base, {
    size: 38,
    weight: 800,
    tracking: -0.6,
  })
  k.text(s.labels.dps, x + 16 + figure + 7, base, { ...quiet, size: 15 })
  if (s.ranked)
    k.text(`#${place + 1}`, x + TABLE - 16, base, {
      ...quiet,
      size: 18,
      align: 'right',
    })

  const col = TABLE / team.members.length
  team.members.forEach((m, i) => {
    const mx = x + i * col
    const light = k.tint(m.hue)
    let my = y + HEAD
    k.portrait(m.face, m.hue, mx, my, col, PORTRAIT)
    cell(mx, my, col, PORTRAIT)
    drawPill(k, `C${m.constellation}`, consPill(m), mx + col - 10, my + 10)
    if (m.signature)
      drawPill(k, `R${m.signature}`, SIGNATURE, mx + col - 10, my + 42)
    my += PORTRAIT
    cell(mx, my, col, NAME, light)
    k.block(m.name, mx + 8, my, col - 16, NAME, {
      size: 16,
      min: 12,
      weight: 700,
      align: 'center',
    })
    my += NAME
    const stats = [
      [s.labels.share, m.share],
      [s.labels.field, m.field ?? '–'],
      [s.labels.er, m.er ?? '–'],
    ]
    const sw = col / stats.length
    stats.forEach(([label, value], j) => {
      const at = mx + (j + 0.5) * sw
      const type = { align: 'center', max: sw - 8 } as const
      cell(mx + j * sw, my, sw, STATS, light)
      k.text(label, at, my + 19, {
        ...type,
        size: 12,
        min: 9,
        weight: 600,
        color: p.muted,
      })
      k.text(value, at, my + 39, { ...type, size: 15, min: 11, weight: 700 })
    })
    my += STATS
    cell(mx, my, col, items[0], light)
    k.item(weaponName(m), [m.weapon.icon], mx + 6, my, col - 12, items[0], {
      ...WEAPON,
      tail: refinement(m),
      tailColor: p.text,
    })
    my += items[0]
    cell(mx, my, col, items[1], light)
    k.item(setsLine(m), setIcons(m), mx + 6, my, col - 12, items[1], SETS)
  })

  let ry = y + bodyHeight(items)
  const spare = turnsH - total(turns)
  if (!turns.length && spare) cell(x, ry, TABLE, spare, p.panel)
  team.rotations.forEach((rotation, i) => {
    const { size, text, h } = turns[i]
    const last = i === turns.length - 1
    const rh = h + (last ? spare : 0)
    // (the time is the one that goes round's)
    const seconds = last ? team.seconds : undefined
    cell(x, ry, LABEL, rh, p.head)
    const cy = ry + rh / 2
    k.block(rotation.label, x + 6, cy - (seconds ? 30 : 20), LABEL - 12, 40, {
      size: 15,
      min: 11,
      weight: 700,
      align: 'center',
      lines: seconds ? 1 : 2,
    })
    if (seconds)
      k.text(seconds, x + LABEL / 2, k.middle(cy + 11, 14), {
        size: 14,
        weight: 600,
        align: 'center',
        color: p.muted,
      })
    cell(x + LABEL, ry, TABLE - LABEL, rh, p.panel)
    const top = ry + (rh - text) / 2
    drawTurnLines(k, rotation.turns, x + LABEL + 14, top, TURNS_W, size)
    ry += rh
  })

  k.ctx.fillStyle = mix(p.text, p.line, p.dark ? 0.15 : 0.35)
  for (const [cx, cy, cw, ch] of cells) {
    const [l, t, r, b] = [cx, cy, cx + cw, cy + ch].map(Math.round)
    k.ctx.fillRect(l - 0.5, t - 0.5, r - l + 1.5, 1.5)
    k.ctx.fillRect(l - 0.5, b - 0.5, r - l + 1.5, 1.5)
    k.ctx.fillRect(l - 0.5, t - 0.5, 1.5, b - t + 1.5)
    k.ctx.fillRect(r - 0.5, t - 0.5, 1.5, b - t + 1.5)
  }
}

type Pill = { ground: string; ring: string; color: string }
const SIGNATURE: Pill = { ground: '#d8f1ec', ring: '#7bc2b3', color: '#16695b' }
/** The higher the constellation the stronger its pill, so that those are seen at once */
const consPill = ({ constellation: c }: VersionPictureMember): Pill =>
  c >= 6
    ? { ground: '#e8b04a', ring: '#b07a17', color: '#3a2500' }
    : c === 5
      ? { ground: '#ffdca3', ring: '#d9a24a', color: '#7a4a00' }
      : c >= 3
        ? { ground: '#e1d0ff', ring: '#a98be6', color: '#5a32b8' }
        : c >= 1
          ? { ground: '#d2e2ff', ring: '#8fb0ec', color: '#2b55c4' }
          : { ground: '#f8fafc', ring: '#b7c0ce', color: '#636b79' }

/** `right`, `y`: its upper right corner */
function drawPill(
  k: ShareKit,
  value: string,
  { ground, ring, color }: Pill,
  right: number,
  y: number
) {
  const [w, h, line] = [40, 26, 1.5]
  k.round(right - w, y, w, h, h / 2, ring)
  k.round(
    right - w + line,
    y + line,
    w - 2 * line,
    h - 2 * line,
    h / 2 - line,
    ground
  )
  k.text(value, right - w / 2, k.middle(y + h / 2, 15), {
    size: 15,
    weight: 800,
    align: 'center',
    color,
  })
}

export const versionsSimpleLayout: ShareLayout<VersionsPictureModel> = {
  width: (s) => simpleWidth(s.teams.length),
  draw: drawVersionsSimple,
}
