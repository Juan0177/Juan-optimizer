// juanlab: what the pictures of the searches for teams share: the sheets' theme made flat, a member's
// panel and gear, and the foot with the filters and the characters considered
import {
  BETA_GRAY,
  betaMark,
  FONT,
  hexRgb,
  loadImage,
  loadShareFont,
  offscreen,
} from '@genshin-optimizer/gi/share-picture'
import { type KqmSheetThemeId, kqmSheetTheme, mix } from './kqmSheetThemes'
import {
  elementIconUrl,
  roundRect,
  type TextOptions,
  text,
} from './renderBuildCard'

type Face = {
  /** its icon's URL */
  face: string
  element: string
  elementColor: string
}

export type TeamsCardMember = Face & {
  name: string
  constellation?: number
  /** its splash art, or the official art when it has none */
  splash?: string
  /** where the face is in `splash` (fractions of its width and height), if known */
  splashFace?: readonly [number, number]
  /** its build in a word: real, or made at so many rolls */
  build: string
  own: boolean
  weapon?: { icon: string; refinement: number }
  sets: { icon: string; pieces: number }[]
}

export type TeamsCardConsidered = Face & {
  constellation: number
  /** the constellation is not its own: it was chosen */
  chosen: boolean
  /** always in the team */
  locked: boolean
  /** in one of the teams shown */
  shown: boolean
}

/** What the teams were chosen from, at the picture's foot */
export type TeamsCardFoot = {
  filters: { label: string; value: string }[]
  considered: TeamsCardConsidered[]
  labels: {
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

export const TEAMS_CARD_W = 1600
export const TEAMS_CARD_M = 48
const W = TEAMS_CARD_W
const M = TEAMS_CARD_M
const INNER = W - 2 * M
const CHIP_H = 40
const CHIP_GAP = 10
/** a considered character's place in the grid */
const CELL_W = 58
const CELL_H = 66
const FACE = 48
const FOOTER_H = 58
const PER_ROW = Math.floor(INNER / CELL_W)

type Cell =
  | { element: string; color: string }
  | { character: TeamsCardConsidered }

/**
 * The considered characters by element, each element after its own symbol, which is never left
 * alone at a line's end. Its place: `col`, `row`
 */
export function consideredLayout(all: readonly TeamsCardConsidered[]): {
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

/** The sheets' theme as these pictures use it: flat, without its lights, glow or grain */
export function teamsCardLook(id: KqmSheetThemeId) {
  const theme = kqmSheetTheme(id)
  const hue = theme.barColor ?? theme.headText
  const faint = /, 0?\.[0-5]\d*\)$/.test(theme.muted)
  const font = theme.font ?? FONT
  return {
    page: theme.page,
    panel: theme.cell,
    head: theme.head,
    line: theme.grid,
    lineWidth: theme.gridWidth,
    track: theme.track,
    text: theme.text,
    // (the sheets' own is for a few small labels: here it is for whole lines, which must read)
    muted:
      theme.dark && !faint ? theme.muted : mix(theme.text, theme.page, 0.72),
    /** the figures' and marks' colour, dark enough on a light page */
    accent: theme.dark
      ? (hue ?? '#f0c674')
      : hue
        ? mix(hue, theme.text, 0.6)
        : '#875a08',
    /** a member's ground: its element's hue */
    tone: (color: string) => mix(color, theme.toneBase, theme.tones[0]),
    faceFilter: theme.faceFilter,
    font,
    titleFont: theme.titleFont ?? font,
    radius: (r: number) => Math.min(r, theme.radius ?? 0),
  }
}
export type TeamsCardLook = ReturnType<typeof teamsCardLook>

type Images = {
  of: (url: string | undefined) => HTMLImageElement | undefined
  element: (element: string) => HTMLImageElement | undefined
}

/** Every image of a picture, and its type: ready before anything is measured or drawn */
export async function loadTeamsCard(
  faces: readonly Face[],
  urls: readonly (string | undefined)[]
): Promise<Images> {
  // the icons are rendered with React (flushSync): not while React commits the caller's effect
  await new Promise((resolve) => setTimeout(resolve, 0))
  const images = new Map<string, HTMLImageElement | undefined>()
  const elements = new Map<string, HTMLImageElement | undefined>()
  const all = new Set([...faces.map((f) => f.face), ...urls])
  await Promise.all([
    loadShareFont(),
    ...[...all].map(async (url) => {
      if (url) images.set(url, await loadImage(url))
    }),
    ...[...new Map(faces.map((f) => [f.element, f.elementColor]))].map(
      async ([element, color]) =>
        elements.set(element, await loadImage(elementIconUrl(element, color)))
    ),
  ])
  await document.fonts?.ready
  return {
    of: (url) => (url ? images.get(url) : undefined),
    element: (element) => elements.get(element),
  }
}
export const memberUrls = (members: readonly TeamsCardMember[]) =>
  members.flatMap((m) => [m.weapon?.icon, ...m.sets.map((s) => s.icon)])

type Write = Omit<TextOptions, 'family'> & { title?: boolean }

/** The drawing of a picture `scale` times its size; `above`: the height over its foot */
export function teamsCardKit(
  look: TeamsCardLook,
  images: Images,
  foot: TeamsCardFoot,
  above: number,
  scale: number
) {
  const measure = offscreen(1, 1).getContext('2d')
  if (!measure) throw new Error('Canvas is not supported')
  const { chips, rows: chipRows } = chipLayout(measure, look, foot.filters)
  const considered = consideredLayout(foot.considered)
  const chipsY = above + 26
  const poolY = chipsY + chipRows * (CHIP_H + CHIP_GAP) + 38
  const gridY = poolY + 26
  const H = Math.ceil(gridY + considered.rows * CELL_H + FOOTER_H)

  const canvas = offscreen(W * scale, H * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = look.page
  ctx.fillRect(0, 0, W, H)

  const write = (
    value: string,
    x: number,
    y: number,
    { title, ...options }: Write
  ) =>
    text(ctx, value, x, y, {
      color: look.text,
      ...options,
      family: title ? look.titleFont : look.font,
    })

  const art = (draw: () => void) => {
    ctx.save()
    if (look.faceFilter) ctx.filter = look.faceFilter
    draw()
    ctx.restore()
  }

  /** A flat panel with its outline; `inside`: drawn within its corners */
  const panel = (
    x: number,
    y: number,
    w: number,
    h: number,
    inside?: () => void
  ) => {
    const r = look.radius(16)
    ctx.save()
    roundRect(ctx, x, y, w, h, r)
    ctx.clip()
    ctx.fillStyle = look.panel
    ctx.fillRect(x, y, w, h)
    inside?.()
    ctx.restore()
    roundRect(ctx, x, y, w, h, r)
    ctx.lineWidth = look.lineWidth
    ctx.strokeStyle = look.line
    ctx.stroke()
  }

  /** A small tag that reads over any art */
  const tag = (x: number, y: number, w: number, h: number) => {
    roundRect(ctx, x, y, w, h, h / 3)
    ctx.fillStyle = look.page
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = look.line
    ctx.stroke()
  }

  /** A constellation in its tag, from its right end or its middle */
  const constellationTag = (
    constellation: number,
    x: number,
    y: number,
    size: number,
    color: string,
    align: 'right' | 'center'
  ) => {
    const value = `C${constellation}`
    ctx.font = `700 ${size}px ${look.font}`
    const w = ctx.measureText(value).width + size * 0.8
    const left = align === 'right' ? x - w : x - w / 2
    tag(left, y, w, size * 1.5)
    write(value, left + w / 2, y + size * 1.11, {
      size,
      weight: 700,
      color,
      align: 'center',
    })
  }

  /** A face in a circle on its element's tint; `ring`: its outline */
  const portrait = (
    of: Face,
    x: number,
    y: number,
    size: number,
    ring: string,
    ringW: number
  ) => {
    const r = size / 2
    const img = images.of(of.face)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x + r, y + r, r, 0, Math.PI * 2)
    ctx.fillStyle = look.tone(of.elementColor)
    ctx.fill()
    ctx.clip()
    if (img) art(() => ctx.drawImage(img, x, y, size, size))
    ctx.restore()
    ctx.beginPath()
    ctx.arc(x + r, y + r, r, 0, Math.PI * 2)
    ctx.strokeStyle = ring
    ctx.lineWidth = ringW
    ctx.stroke()
  }

  /** A member's weapon with its refinement, then its sets with their pieces */
  const gear = (m: TeamsCardMember, x: number, y: number, size: number) => {
    let gx = x
    const label = size * 0.32
    const labelY = y + size / 2 + label * 0.36
    if (m.weapon) {
      const icon = images.of(m.weapon.icon)
      if (icon) ctx.drawImage(icon, gx, y, size, size)
      gx += size + 5 + size * 0.3
      gx += write(`R${m.weapon.refinement}`, gx - size * 0.3 - 2, labelY, {
        size: label,
        weight: 700,
        color: look.accent,
      })
    }
    for (const set of m.sets.slice(0, 2)) {
      const icon = images.of(set.icon)
      const s = size * 0.86
      if (icon) ctx.drawImage(icon, gx, y + (size - s) / 2, s, s)
      gx += s + 3 + size * 0.2
      gx += write(`${set.pieces}`, gx - size * 0.2 - 1, labelY, {
        size: label,
        weight: 700,
        color: look.muted,
      })
    }
  }

  /** A member's panel: the art from the head down, the name and the gear at its foot */
  const memberPanel = (
    m: TeamsCardMember,
    x: number,
    y: number,
    w: number,
    h: number,
    dense = false
  ) => {
    const footH = dense ? 112 : 134
    const artH = h - footH
    const splash = images.of(m.splash)
    const element = images.element(m.element)
    panel(x, y, w, h, () => {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, artH)
      ctx.clip()
      ctx.fillStyle = look.tone(m.elementColor)
      ctx.fillRect(x, y, w, artH)
      if (splash?.naturalWidth) {
        const [fx, fy] = m.splashFace ?? [0.5, 0.24]
        // (tall enough to fill the panel, and wide enough for it)
        const zoom = Math.max(
          (artH * (dense ? 2.6 : 2.1)) / splash.naturalHeight,
          w / splash.naturalWidth
        )
        const iw = splash.naturalWidth * zoom
        const ih = splash.naturalHeight * zoom
        // the face in the middle, a little above the panel's; never past the art's own edges
        const left = Math.min(0, Math.max(w - iw, w / 2 - fx * iw))
        const top = Math.min(0, Math.max(artH - ih, artH * 0.46 - fy * ih))
        art(() => ctx.drawImage(splash, x + left, y + top, iw, ih))
      }
      ctx.restore()
      ctx.fillStyle = m.elementColor
      ctx.fillRect(x, y + artH, w, 3)
    })
    const inset = dense ? 10 : 14
    tag(x + inset, y + inset, 34, 30)
    if (element) ctx.drawImage(element, x + inset + 6, y + inset + 4, 22, 22)
    if (m.constellation !== undefined)
      constellationTag(
        m.constellation,
        x + w - inset,
        y + inset,
        20,
        look.accent,
        'right'
      )
    const maxWidth = w - 32
    write(m.name, x + 16, y + artH + (dense ? 31 : 36), {
      title: true,
      size: dense ? 24 : 29,
      minSize: dense ? 16 : 19,
      weight: 650,
      maxWidth,
    })
    write(m.build, x + 16, y + artH + (dense ? 52 : 61), {
      size: 15,
      minSize: 12,
      weight: 600,
      color: m.own ? look.text : look.muted,
      maxWidth,
    })
    gear(m, x + 14, y + artH + (dense ? 60 : 72), dense ? 42 : 50)
  }

  const title = (value: string, subtitle: string) => {
    write(value, M, M + 44, {
      title: true,
      size: 50,
      minSize: 32,
      weight: 700,
      maxWidth: INNER,
    })
    write(subtitle, M, M + 80, {
      size: 20,
      minSize: 15,
      color: look.muted,
      maxWidth: INNER,
    })
  }

  const heading = (value: string, y: number) => {
    const w = write(value, M, y, { title: true, size: 22, weight: 650 })
    ctx.fillStyle = look.line
    ctx.fillRect(M + w + 18, y - 7, INNER - w - 18, 1)
  }

  /** The filters, the characters considered, what the marks say and what made it */
  const drawFoot = () => {
    heading(foot.labels.filters, above + 6)
    for (const chip of chips) {
      const x = M + chip.x
      const y = chipsY + chip.row * (CHIP_H + CHIP_GAP)
      roundRect(ctx, x, y, chip.w, CHIP_H, look.radius(10))
      ctx.fillStyle = look.head
      ctx.fill()
      const w = write(chip.label, x + 15, y + 26, {
        size: 15,
        weight: 500,
        color: look.muted,
      })
      write(chip.value, x + 25 + w, y + 26, {
        size: 16,
        weight: 700,
        maxWidth: chip.w - w - 38,
      })
    }

    heading(foot.labels.considered, poolY + 6)
    for (const cell of considered.cells) {
      const x = M + cell.col * CELL_W
      const y = gridY + cell.row * CELL_H
      if ('element' in cell) {
        const icon = images.element(cell.element)
        if (icon) ctx.drawImage(icon, x + 11, y + 11, 26, 26)
        continue
      }
      const { character: c } = cell
      ctx.save()
      if (!c.shown) ctx.globalAlpha = 0.72
      portrait(
        c,
        x,
        y,
        FACE,
        c.shown ? look.accent : `rgba(${hexRgb(c.elementColor)}, 0.5)`,
        c.shown ? 3 : 1.5
      )
      ctx.restore()
      constellationTag(
        c.constellation,
        x + FACE / 2,
        y + FACE - 9,
        11,
        c.chosen ? look.accent : look.text,
        'center'
      )
      if (c.locked) {
        ctx.beginPath()
        ctx.arc(x + FACE - 6, y + 7, 10, 0, Math.PI * 2)
        ctx.fillStyle = look.page
        ctx.fill()
        padlock(ctx, x + FACE - 13, y, 14, look.accent)
      }
    }

    // (the marks used only)
    let lx = M
    const ly = H - 22
    const legend = (draw: (x: number) => number, label: string) => {
      lx += draw(lx) + 8
      lx += write(label, lx, ly, { size: 14, color: look.muted }) + 28
    }
    if (foot.considered.some((c) => c.shown))
      legend((x) => {
        ctx.beginPath()
        ctx.arc(x + 8, ly - 5, 7, 0, Math.PI * 2)
        ctx.strokeStyle = look.accent
        ctx.lineWidth = 2.5
        ctx.stroke()
        return 16
      }, foot.labels.shown)
    if (foot.considered.some((c) => c.chosen))
      legend(
        (x) => write('C', x, ly, { size: 15, weight: 800, color: look.accent }),
        foot.labels.chosen
      )
    if (foot.considered.some((c) => c.locked))
      legend((x) => {
        padlock(ctx, x, ly - 13, 15, look.accent)
        return 15
      }, foot.labels.locked)
    write(foot.labels.siteName, W - M, ly, {
      size: 13,
      weight: 500,
      color: look.muted,
      align: 'right',
    })
    if (foot.beta) betaMark(ctx, W, H, foot.beta, BETA_GRAY)
  }

  return {
    canvas,
    ctx,
    write,
    panel,
    portrait,
    constellationTag,
    gear,
    memberPanel,
    title,
    drawFoot,
  }
}

type Chip = { label: string; value: string; x: number; row: number; w: number }

/** The filters as chips, on as many lines as they need */
function chipLayout(
  ctx: CanvasRenderingContext2D,
  look: TeamsCardLook,
  filters: TeamsCardFoot['filters']
): { chips: Chip[]; rows: number } {
  let x = 0
  let row = 0
  const chips = filters.map(({ label, value }) => {
    ctx.font = `500 15px ${look.font}`
    const labelW = ctx.measureText(label).width
    ctx.font = `700 16px ${look.font}`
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
