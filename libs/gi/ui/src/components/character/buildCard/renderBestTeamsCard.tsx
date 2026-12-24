// juanlab: find the best teams, the picture to share: the teams, then what they were chosen from
import { CARD } from './cardTheme'
import {
  elementIconUrl,
  FAINT,
  GOLD,
  HAIRLINE,
  hexRgb,
  loadImage,
  MUTED,
  milkyWay,
  NIGHT,
  offscreen,
  RARITY,
  rarityGlow,
  roundRect,
  SANS,
  SERIF,
  seeded,
  TEXT,
  text,
} from './renderBuildCard'
import { BETA_GRAY, betaMark } from './shareStyle'

type Look = {
  /** its icon's URL */
  face: string
  element: string
  elementColor: string
}

export type BestTeamsCardMember = Look & {
  name: string
  constellation?: number
  /** its splash art, or the official art when it has none */
  splash?: string
  /** where the face is in `splash` (fractions of its width and height), if known */
  splashFace?: readonly [number, number]
  /** its build in a word: real, or made at so many rolls */
  build: string
  own: boolean
  weapon?: { icon: string; refinement: number; rarity: number }
  sets: { icon: string; pieces: number }[]
}

export type BestTeamsCardTeam = {
  dps: string
  /** its DPS over the first's: how far its row is lit */
  share: number
  /** its gap to the first ("−2,7%") */
  gap?: string
  /** its rotation, or what it falls short of */
  note: string
  warning: boolean
  members: BestTeamsCardMember[]
}

export type BestTeamsCardConsidered = Look & {
  constellation: number
  /** the constellation is not its own: it was chosen */
  chosen: boolean
  /** always in the team */
  locked: boolean
  /** in one of the teams shown */
  shown: boolean
}

/** Everything the picture shows, as plain text and URLs */
export type BestTeamsCardData = {
  title: string
  subtitle: string
  /** the best first */
  teams: BestTeamsCardTeam[]
  filters: { label: string; value: string }[]
  considered: BestTeamsCardConsidered[]
  labels: {
    dps: string
    filters: string
    considered: string
    shown: string
    chosen: string
    locked: string
    siteName: string
  }
  /** it shows unreleased content: this name over the whole picture; absent: none */
  beta?: string
}

export const BEST_TEAMS_CARD_WIDTH = 1600

const W = BEST_TEAMS_CARD_WIDTH
const M = 48
const INNER = W - 2 * M
const HEADER_H = 152
const HERO_H = 440
const HERO_FIGURES = 326
const PANEL_GAP = 14
const ROW_H = 124
const ROW_GAP = 12
const ROW_FIGURES = 236
const CHIP_H = 40
const CHIP_GAP = 10
/** a considered character's place in the grid */
const CELL_W = 58
const CELL_H = 66
const FACE = 48
const FOOTER_H = 58

const tint = (hex: string, alpha: number) => `rgba(${hexRgb(hex)}, ${alpha})`

type Chip = { label: string; value: string; x: number; row: number; w: number }

/** The filters as chips, on as many lines as they need */
function chipLayout(
  ctx: CanvasRenderingContext2D,
  filters: BestTeamsCardData['filters']
): { chips: Chip[]; rows: number } {
  let x = 0
  let row = 0
  const chips = filters.map(({ label, value }) => {
    ctx.font = `500 15px ${SANS}`
    const labelW = ctx.measureText(label).width
    ctx.font = `700 16px ${SANS}`
    const w = Math.min(INNER, 40 + labelW + ctx.measureText(value).width)
    if (x && x + w > INNER) {
      x = 0
      row++
    }
    const chip = { label, value, x, row, w }
    x += w + CHIP_GAP
    return chip
  })
  return { chips, rows: chips.length ? row + 1 : 0 }
}

const PER_ROW = Math.floor(INNER / CELL_W)

type Cell =
  | { element: string; color: string }
  | { character: BestTeamsCardConsidered }

/**
 * The considered characters by element, each element after its own symbol, which is never left
 * alone at a line's end. Its place: `col`, `row`
 */
export function consideredLayout(all: readonly BestTeamsCardConsidered[]): {
  cells: (Cell & { col: number; row: number })[]
  rows: number
} {
  const cells: (Cell & { col: number; row: number })[] = []
  let at = 0
  const put = (cell: Cell) => {
    cells.push({ ...cell, col: at % PER_ROW, row: Math.floor(at / PER_ROW) })
    at++
  }
  for (const element of new Set(all.map((c) => c.element))) {
    const those = all.filter((c) => c.element === element)
    if (at % PER_ROW === PER_ROW - 1) at++
    put({ element, color: those[0]!.elementColor })
    for (const character of those) put({ character })
  }
  return { cells, rows: Math.ceil(at / PER_ROW) }
}

/** The usual proportions, for the placeholder */
export const BEST_TEAMS_CARD_HEIGHT = 1640

/** A small padlock, `size` tall */
function padlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string
) {
  ctx.strokeStyle = color
  ctx.lineWidth = size * 0.14
  ctx.beginPath()
  ctx.arc(x + size / 2, y + size * 0.4, size * 0.24, Math.PI, 0)
  ctx.lineTo(x + size * 0.74, y + size * 0.52)
  ctx.moveTo(x + size * 0.26, y + size * 0.4)
  ctx.lineTo(x + size * 0.26, y + size * 0.52)
  ctx.stroke()
  roundRect(ctx, x + size * 0.12, y + size * 0.48, size * 0.76, size * 0.5, 2)
  ctx.fillStyle = color
  ctx.fill()
}

/** A constellation as a small dark tag, from its right end or its middle */
function constellationTag(
  ctx: CanvasRenderingContext2D,
  constellation: number,
  x: number,
  y: number,
  size: number,
  color: string,
  align: 'right' | 'center'
) {
  const value = `C${constellation}`
  ctx.font = `700 ${size}px ${SANS}`
  const w = ctx.measureText(value).width + size * 0.8
  const h = size * 1.5
  const left = align === 'right' ? x - w : x - w / 2
  roundRect(ctx, left, y, w, h, h / 3)
  ctx.fillStyle = `rgba(${CARD.shade}, 0.86)`
  ctx.fill()
  text(ctx, value, left + w / 2, y + size * 1.11, {
    size,
    weight: 700,
    color,
    align: 'center',
  })
}

/** A face in a circle on its element's tint; `ring`: its outline */
function portrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  size: number,
  color: string,
  ring: string,
  ringW: number
) {
  const r = size / 2
  ctx.save()
  ctx.beginPath()
  ctx.arc(x + r, y + r, r, 0, Math.PI * 2)
  ctx.fillStyle = tint(color, 0.24)
  ctx.fill()
  ctx.clip()
  if (img) ctx.drawImage(img, x, y, size, size)
  ctx.restore()
  ctx.beginPath()
  ctx.arc(x + r, y + r, r, 0, Math.PI * 2)
  ctx.strokeStyle = ring
  ctx.lineWidth = ringW
  ctx.stroke()
}

type GearImages = {
  weapon?: HTMLImageElement
  sets: (HTMLImageElement | undefined)[]
}

/** A member's weapon with its refinement, then its sets with their pieces */
function gear(
  ctx: CanvasRenderingContext2D,
  member: BestTeamsCardMember,
  images: GearImages,
  x: number,
  y: number,
  size: number
) {
  let gx = x
  const label = size * 0.32
  if (member.weapon) {
    rarityGlow(
      ctx,
      gx + size / 2,
      y + size / 2,
      size * 0.72,
      RARITY[member.weapon.rarity] ?? RARITY[1]
    )
    if (images.weapon) ctx.drawImage(images.weapon, gx, y, size, size)
    gx +=
      size +
      5 +
      text(
        ctx,
        `R${member.weapon.refinement}`,
        gx + size + 3,
        y + size / 2 + label * 0.36,
        { size: label, weight: 700, color: GOLD }
      ) +
      size * 0.3
  }
  member.sets.slice(0, 2).forEach((set, i) => {
    const icon = images.sets[i]
    const s = size * 0.86
    if (icon) ctx.drawImage(icon, gx, y + (size - s) / 2, s, s)
    gx +=
      s +
      3 +
      text(ctx, `${set.pieces}`, gx + s + 2, y + size / 2 + label * 0.36, {
        size: label,
        weight: 700,
        color: MUTED,
      }) +
      size * 0.2
  })
}

/** A tall panel of the first team: the art from the head down, the name and the gear at its foot */
function heroPanel(
  ctx: CanvasRenderingContext2D,
  member: BestTeamsCardMember,
  splash: HTMLImageElement | undefined,
  element: HTMLImageElement | undefined,
  images: GearImages,
  x: number,
  y: number,
  w: number
) {
  const h = HERO_H
  ctx.save()
  roundRect(ctx, x, y, w, h, 18)
  ctx.clip()
  const ground = ctx.createLinearGradient(x, y, x, y + h)
  ground.addColorStop(0, tint(member.elementColor, 0.5))
  ground.addColorStop(1, tint(member.elementColor, 0.08))
  ctx.fillStyle = ground
  ctx.fillRect(x, y, w, h)
  if (splash) {
    const [fx, fy] = member.splashFace ?? [0.5, 0.24]
    // (tall enough to fill the panel, and wide enough for it)
    const zoom = Math.max(
      (h * 1.75) / splash.naturalHeight,
      w / splash.naturalWidth
    )
    const iw = splash.naturalWidth * zoom
    const ih = splash.naturalHeight * zoom
    // the face in the middle, a little above the panel's; never past the art's own edges
    const left = Math.min(0, Math.max(w - iw, w / 2 - fx * iw))
    const top = Math.min(0, Math.max(h - ih, h * 0.36 - fy * ih))
    ctx.drawImage(splash, x + left, y + top, iw, ih)
  }
  const foot = ctx.createLinearGradient(x, y + h * 0.48, x, y + h)
  foot.addColorStop(0, `rgba(${CARD.shade}, 0)`)
  foot.addColorStop(0.5, `rgba(${CARD.shade}, 0.72)`)
  foot.addColorStop(1, `rgba(${CARD.shade}, 0.94)`)
  ctx.fillStyle = foot
  ctx.fillRect(x, y + h * 0.48, w, h * 0.52)
  ctx.restore()
  roundRect(ctx, x, y, w, h, 18)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = tint(member.elementColor, 0.55)
  ctx.stroke()

  if (element) ctx.drawImage(element, x + 14, y + 14, 28, 28)
  if (member.constellation !== undefined)
    constellationTag(
      ctx,
      member.constellation,
      x + w - 14,
      y + 14,
      20,
      GOLD,
      'right'
    )
  text(ctx, member.name, x + 18, y + h - 98, {
    size: 29,
    minSize: 19,
    weight: 600,
    family: SERIF,
    maxWidth: w - 36,
  })
  text(ctx, member.build, x + 18, y + h - 73, {
    size: 15,
    weight: 600,
    color: member.own ? TEXT : MUTED,
    maxWidth: w - 36,
  })
  gear(ctx, member, images, x + 16, y + h - 62, 50)
}

/**
 * The best teams in one picture: the first large, with its members' art; the others in rows, lit as
 * far as their DPS goes; at the foot the filters and every character considered, those of the teams
 * shown ringed in gold.
 */
export async function renderBestTeamsCard(
  data: BestTeamsCardData,
  scale = 2
): Promise<HTMLCanvasElement> {
  // the icons are rendered with React (flushSync): not while React commits the caller's effect
  await new Promise((resolve) => setTimeout(resolve, 0))
  const [best, ...others] = data.teams
  const elements = new Map(
    [...(best?.members ?? []), ...data.considered].map((m) => [
      m.element,
      m.elementColor,
    ])
  )
  const images = new Map<string, HTMLImageElement | undefined>()
  const elementImages = new Map<string, HTMLImageElement | undefined>()
  const urls = new Set([
    ...(best?.members ?? []).map((m) => m.splash ?? ''),
    ...data.considered.map((c) => c.face),
    ...data.teams.flatMap((team) =>
      team.members.flatMap((m) => [
        m.face,
        m.weapon?.icon ?? '',
        ...m.sets.map((s) => s.icon),
      ])
    ),
  ])
  await Promise.all([
    ...[...urls].map(async (url) => images.set(url, await loadImage(url))),
    ...[...elements].map(async ([element, color]) =>
      elementImages.set(
        element,
        await loadImage(elementIconUrl(element, color))
      )
    ),
  ])
  // the system fonts must be ready, or the first draw (and measuring) falls back to another one
  await document.fonts?.ready
  const gearImages = (m: BestTeamsCardMember): GearImages => ({
    weapon: images.get(m.weapon?.icon ?? ''),
    sets: m.sets.map((s) => images.get(s.icon)),
  })

  const measure = offscreen(1, 1).getContext('2d')
  if (!measure) throw new Error('Canvas is not supported')
  const { chips, rows: chipRows } = chipLayout(measure, data.filters)
  const considered = consideredLayout(data.considered)

  const heroY = M + HEADER_H - 36
  const rowsY = heroY + HERO_H + 20
  const filtersY = rowsY + others.length * (ROW_H + ROW_GAP) + 26
  const chipsY = filtersY + 26
  const poolY = chipsY + chipRows * (CHIP_H + CHIP_GAP) + 38
  const gridY = poolY + 26
  const H = Math.ceil(gridY + considered.rows * CELL_H + FOOTER_H)

  const canvas = offscreen(W * scale, H * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // ── the night, lit by the main's element
  const light = best?.members[0]?.elementColor ?? '#8aa0c0'
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.72, 0, 40, W * 0.72, 0, W * 0.75)
  glow.addColorStop(0, tint(light, 0.26))
  glow.addColorStop(1, tint(light, 0))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  milkyWay(ctx, W, H, seeded(data.title), light)

  // ── the title
  text(ctx, data.title, M, M + 44, {
    size: 50,
    minSize: 32,
    weight: 600,
    family: SERIF,
    maxWidth: INNER,
  })
  text(ctx, data.subtitle, M, M + 80, {
    size: 20,
    color: MUTED,
    maxWidth: INNER,
  })

  // ── the first team
  if (best) {
    text(ctx, '1', M, heroY + 118, {
      size: 150,
      weight: 600,
      family: SERIF,
      color: GOLD,
    })
    text(ctx, best.dps, M, heroY + 226, {
      size: 74,
      minSize: 44,
      weight: 800,
      maxWidth: HERO_FIGURES - 24,
    })
    text(ctx, data.labels.dps, M + 2, heroY + 260, {
      size: 22,
      weight: 700,
      color: GOLD,
    })
    text(ctx, best.note, M + 2, heroY + 300, {
      size: 18,
      minSize: 13,
      color: best.warning ? GOLD : MUTED,
      maxWidth: HERO_FIGURES - 24,
    })
    const n = Math.max(1, best.members.length)
    const w = (INNER - HERO_FIGURES - (n - 1) * PANEL_GAP) / n
    best.members.forEach((m, i) =>
      heroPanel(
        ctx,
        m,
        images.get(m.splash ?? ''),
        elementImages.get(m.element),
        gearImages(m),
        M + HERO_FIGURES + i * (w + PANEL_GAP),
        heroY,
        w
      )
    )
  }

  // ── the others
  others.forEach((team, i) => {
    const y = rowsY + i * (ROW_H + ROW_GAP)
    ctx.save()
    roundRect(ctx, M, y, INNER, ROW_H, 16)
    ctx.clip()
    ctx.fillStyle = `rgba(${CARD.shade}, 0.5)`
    ctx.fillRect(M, y, INNER, ROW_H)
    // (lit as far as its DPS goes against the first's)
    const lit = INNER * Math.min(1, Math.max(0, team.share))
    const bar = ctx.createLinearGradient(M, 0, M + lit, 0)
    bar.addColorStop(0, `rgba(${CARD.accent}, 0)`)
    // (no edge across the names: only the line below ends sharp)
    bar.addColorStop(0.75, `rgba(${CARD.accent}, 0.12)`)
    bar.addColorStop(1, `rgba(${CARD.accent}, 0)`)
    ctx.fillStyle = bar
    ctx.fillRect(M, y, lit, ROW_H)
    ctx.fillStyle = `rgba(${CARD.accent}, 0.85)`
    ctx.fillRect(M, y + ROW_H - 3, lit, 3)
    ctx.restore()
    roundRect(ctx, M, y, INNER, ROW_H, 16)
    ctx.lineWidth = 1
    ctx.strokeStyle = HAIRLINE
    ctx.stroke()

    text(ctx, `${i + 2}`, M + 36, y + 78, {
      size: 48,
      weight: 600,
      family: SERIF,
      color: MUTED,
      align: 'center',
    })
    const from = M + 76
    const cell = (INNER - 76 - ROW_FIGURES) / Math.max(1, team.members.length)
    team.members.forEach((m, k) => {
      const x = from + k * cell
      portrait(
        ctx,
        images.get(m.face),
        x,
        y + 20,
        80,
        m.elementColor,
        tint(m.elementColor, 0.8),
        2.5
      )
      if (m.constellation !== undefined)
        constellationTag(
          ctx,
          m.constellation,
          x + 88,
          y + 82,
          15,
          GOLD,
          'right'
        )
      const tx = x + 96
      text(ctx, m.name, tx, y + 38, {
        size: 20,
        minSize: 14,
        weight: 700,
        maxWidth: cell - 106,
      })
      text(ctx, m.build, tx, y + 57, {
        size: 13,
        weight: 600,
        color: m.own ? TEXT : MUTED,
        maxWidth: cell - 106,
      })
      gear(ctx, m, gearImages(m), tx - 2, y + 66, 38)
    })
    const right = M + INNER - 22
    text(ctx, team.dps, right, y + 52, {
      size: 36,
      minSize: 24,
      weight: 800,
      align: 'right',
      maxWidth: ROW_FIGURES - 30,
    })
    text(
      ctx,
      [data.labels.dps, team.gap].filter(Boolean).join('  '),
      right,
      y + 77,
      { size: 16, weight: 700, color: GOLD, align: 'right' }
    )
    text(ctx, team.note, right, y + 101, {
      size: 14,
      minSize: 11,
      color: team.warning ? GOLD : MUTED,
      align: 'right',
      maxWidth: ROW_FIGURES - 30,
    })
  })

  // ── the filters
  const heading = (value: string, y: number) => {
    const w = text(ctx, value, M, y, { size: 22, weight: 600, family: SERIF })
    ctx.fillStyle = HAIRLINE
    ctx.fillRect(M + w + 18, y - 7, INNER - w - 18, 1)
  }
  heading(data.labels.filters, filtersY + 6)
  for (const chip of chips) {
    const x = M + chip.x
    const y = chipsY + chip.row * (CHIP_H + CHIP_GAP)
    roundRect(ctx, x, y, chip.w, CHIP_H, 10)
    ctx.fillStyle = `rgba(${CARD.text}, 0.06)`
    ctx.fill()
    const w = text(ctx, chip.label, x + 15, y + 26, {
      size: 15,
      weight: 500,
      color: MUTED,
    })
    text(ctx, chip.value, x + 25 + w, y + 26, {
      size: 16,
      weight: 700,
      maxWidth: chip.w - w - 38,
    })
  }

  // ── the characters considered, by element
  heading(data.labels.considered, poolY + 6)
  for (const cell of considered.cells) {
    const x = M + cell.col * CELL_W
    const y = gridY + cell.row * CELL_H
    if ('element' in cell) {
      const icon = elementImages.get(cell.element)
      if (icon) ctx.drawImage(icon, x + 11, y + 11, 26, 26)
      continue
    }
    const { character: c } = cell
    ctx.save()
    if (!c.shown) ctx.globalAlpha = 0.72
    portrait(
      ctx,
      images.get(c.face),
      x,
      y,
      FACE,
      c.elementColor,
      c.shown ? GOLD : tint(c.elementColor, 0.45),
      c.shown ? 3 : 1.5
    )
    ctx.restore()
    constellationTag(
      ctx,
      c.constellation,
      x + FACE / 2,
      y + FACE - 9,
      11,
      c.chosen ? GOLD : TEXT,
      'center'
    )
    if (c.locked) {
      ctx.beginPath()
      ctx.arc(x + FACE - 6, y + 7, 10, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${CARD.shade}, 0.9)`
      ctx.fill()
      padlock(ctx, x + FACE - 13, y, 14, GOLD)
    }
  }

  // ── what the marks say, those used only, and what made it
  let lx = M
  const ly = H - 22
  const legend = (draw: (x: number) => number, label: string) => {
    lx += draw(lx) + 8
    lx += text(ctx, label, lx, ly, { size: 14, color: MUTED }) + 28
  }
  if (data.considered.some((c) => c.shown))
    legend((x) => {
      ctx.beginPath()
      ctx.arc(x + 8, ly - 5, 7, 0, Math.PI * 2)
      ctx.strokeStyle = GOLD
      ctx.lineWidth = 2.5
      ctx.stroke()
      return 16
    }, data.labels.shown)
  if (data.considered.some((c) => c.chosen))
    legend(
      (x) => text(ctx, 'C', x, ly, { size: 15, weight: 800, color: GOLD }),
      data.labels.chosen
    )
  if (data.considered.some((c) => c.locked))
    legend((x) => {
      padlock(ctx, x, ly - 13, 15, GOLD)
      return 15
    }, data.labels.locked)
  text(ctx, data.labels.siteName, W - M, ly, {
    size: 13,
    weight: 500,
    color: FAINT,
    align: 'right',
  })
  if (data.beta) betaMark(ctx, W, H, data.beta, BETA_GRAY)
  return canvas
}
