import { drawVersionsDetails, teamSeconds } from './details' // juanlab: vista Dettagliata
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
import {
  across,
  cellX,
  drawFoot,
  drawPlate,
  drawRotations,
  drawTitle,
} from './parts'

const M = 30
const GAP = 18
const CELL = 640
const HEAD = 72
const PORTRAIT = 124
const NAME = 38
const STATS = 52
const ITEM = 60
const PAD = 16
const WEAPON = {
  size: 15,
  min: 12,
  weight: 600,
  lines: 3,
  icon: 38,
  gap: 6,
} as const
/** (two long names, a 2+2, on four lines) */
const SETS = { ...WEAPON, lines: 4 } as const

/** The heights of the weapons' row and the sets' */
type Items = readonly [weapon: number, sets: number]
const bodyHeight = ([weapon, sets]: Items) =>
  HEAD + PORTRAIT + NAME + STATS + weapon + sets

/** (a card is about this tall with a rotation of a line or two) */
const CARD = 520
const columns = (n: number) =>
  across(n, CELL + GAP, CARD + GAP, n <= 1 ? 1 : n <= 4 ? 2 : 3)
const cardsWidth = (n: number) =>
  2 * M + columns(n) * CELL + (columns(n) - 1) * GAP + (n <= 1 ? 160 : 0)

/** A card a team, two or more across: every member's gear and figures, and the rotation */
function drawVersionsCards(k: ShareKit, s: VersionsPictureModel): number {
  const n = s.teams.length
  const cols = columns(n)
  const w = cardsWidth(n) - 2 * M
  const cw = (w - (cols - 1) * GAP) / cols
  // (every card's rows as tall as the longest names need, so that the cards line up)
  const tallest = (
    name: (m: VersionPictureMember) => string,
    type: typeof WEAPON | typeof SETS
  ) =>
    Math.max(
      ...s.teams.flatMap(({ members }) =>
        members.map((m) =>
          k.itemHeight(name(m), cw / members.length - 10, ITEM, type)
        )
      )
    )
  const items: Items = [tallest(weaponName, WEAPON), tallest(setsName, SETS)]
  const body = bodyHeight(items)
  let y = 28
  y += drawTitle(k, s.title, M, y, w)
  for (let i = 0; i < n; i += cols) {
    const row = s.teams.slice(i, i + cols)
    // (the cards beside each other are as tall as the one with the longest rotation)
    const rotations = k.measured(() =>
      Math.max(...row.map((team) => drawTurns(k, team, 0, 0, cw)))
    )
    row.forEach((team, j) => {
      const x = M + cellX(i + j, n, cols, cw + GAP)
      drawTeam(k, s, team, i + j, x, y, cw, body + rotations, items)
    })
    y += body + rotations + GAP
  }
  y += 2
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 24
}

const drawTurns = (
  k: ShareKit,
  team: VersionPictureTeam,
  x: number,
  y: number,
  w: number
) => {
  const h = drawRotations(
    k,
    team.rotations,
    team.members,
    x + PAD,
    y + 14,
    w - 2 * PAD,
    8,
    16
  )
  return h ? h + 28 : 0
}

function drawTeam(
  k: ShareKit,
  s: VersionsPictureModel,
  team: VersionPictureTeam,
  place: number,
  x: number,
  y: number,
  w: number,
  h: number,
  items: Items
) {
  const { p } = k
  const n = team.members.length
  const col = w / n
  const body = bodyHeight(items)
  k.box(x, y, w, h, 14, p.panel, () => {
    k.fill(x, y, w, HEAD, p.head)
    team.members.forEach((m, i) => {
      const cx = x + i * col
      k.portrait(m.face, m.hue, cx, y + HEAD, col, PORTRAIT)
      k.fill(
        cx,
        y + HEAD + PORTRAIT,
        col,
        body - HEAD - PORTRAIT,
        k.tint(m.hue)
      )
      if (i) k.fill(cx, y + HEAD, 1, body - HEAD, p.line)
    })
    for (const at of [
      HEAD,
      HEAD + PORTRAIT + NAME,
      HEAD + PORTRAIT + NAME + STATS,
      body - items[1],
      body,
    ])
      k.rule(x, y + at, w)
  })
  // its place, its DPS
  const cy = y + HEAD / 2
  let cx = x + PAD + 2
  if (s.ranked)
    cx +=
      k.text(`${place + 1}`, cx, k.middle(cy, 25), {
        size: 25,
        weight: 800,
        color: p.muted,
      }) + 16
  const fw = k.text(team.dps, cx, k.middle(cy, 40), {
    size: 40,
    weight: 800,
    tracking: -1.1,
  })
  k.text(s.labels.dps, cx + fw + 8, k.middle(cy, 40), {
    size: 18,
    weight: 700,
    color: p.muted,
  })
  const right = x + w - PAD - 2
  const pw = k.text(pct(team.ratio), right, k.middle(cy, 24), {
    size: 23,
    weight: 750,
    align: 'right',
  })
  // juanlab: con il danno per rotazione
  if (teamSeconds(s, team))
    k.text(teamSeconds(s, team) ?? '', right - pw - 16, k.middle(cy, 24), {
      size: 18,
      weight: 550,
      align: 'right',
      color: p.muted,
    })

  team.members.forEach((m, i) => {
    const mx = x + i * col
    let my = y + HEAD
    drawPlate(k, investment(m), m.constellation, mx + col - 8, my + 8, 16, true)
    my += PORTRAIT
    k.block(m.name, mx + 6, my, col - 12, NAME, {
      size: 18,
      min: 13,
      weight: 720,
      align: 'center',
    })
    my += NAME
    const stats: [string, string][] = [
      [s.labels.share, m.share],
      ...(m.field ? [[s.labels.field, m.field] as [string, string]] : []),
      ...(m.er ? [[s.labels.er, m.er] as [string, string]] : []),
    ]
    // (the first at the left edge, the last at the right one: as far apart as they go)
    const last = stats.length - 1
    stats.forEach(([label, value], j) => {
      const align = !last || (j && j < last) ? 'center' : j ? 'right' : 'left'
      const sx = mx + 10 + (last ? j / last : 0.5) * (col - 20)
      const max = (col - 20) / stats.length
      k.text(label, sx, my + 20, {
        size: 13,
        min: 10,
        weight: 600,
        align,
        color: p.muted,
        max,
      })
      k.text(value, sx, my + 41, { size: 16, min: 13, weight: 700, align, max })
    })
    my += STATS
    k.item(weaponName(m), [m.weapon.icon], mx + 6, my, col - 10, items[0], {
      ...WEAPON,
      tail: refinement(m),
    })
    my += items[0]
    k.item(setsName(m), setIcons(m), mx + 6, my, col - 10, items[1], SETS)
  })
  drawTurns(k, team, x, y + body, w)
}

export const versionsCardsLayout: ShareLayout<VersionsPictureModel> = {
  width: (s) => cardsWidth(s.teams.length),
  draw: drawVersionsCards,
}
