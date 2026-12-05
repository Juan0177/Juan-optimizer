import type { KqmSheetTheme } from './kqmSheetThemes'
import { mix } from './kqmSheetThemes'
import { offscreen } from './renderBuildCard'
import { FONT } from './shareStyle'

/** A picture's images, member by member (any may be missing: drawn without it) */
export type SheetImages = {
  faces: (HTMLImageElement | undefined)[]
  weapons: (HTMLImageElement | undefined)[]
  sets: (HTMLImageElement | undefined)[][]
  splashes: (HTMLImageElement | undefined)[]
  mark?: HTMLImageElement
}

export type TextOptions = {
  size: number
  /** the smallest it may shrink to */
  minSize?: number
  weight?: number
  align?: CanvasTextAlign
  color?: string
  /** the theme's title type (its serif) */
  title?: boolean
  /** at most this many lines (2: a long name breaks where its lines are most even) */
  lines?: 1 | 2
  /** inner padding on the left and right */
  pad?: number
}

export const SHEET_W = 1760

// juanlab: the share's percent in the language of the picture's figures (88,0% in Italian), set
// for each picture by its renderer (`KqmCardData.locale`)
let decimal = '.'
export function setSheetLocale(locale?: string) {
  decimal =
    (locale &&
      new Intl.NumberFormat(locale)
        .formatToParts(1.1)
        .find((p) => p.type === 'decimal')?.value) ||
    '.'
}
/** A share (0…1) as a percent with one decimal: "88.0%", "88,0%" */
export const sheetPct = (share: number) =>
  `${(share * 100).toFixed(1).replace('.', decimal)}%`
export const M = 36
export const GAP = 18
/** the title's band at the top */
export const TITLE_H = 54
/** the footer's label column */
export const LABEL_W = 200

/**
 * The sheets' drawing: cells, frames, text that always fits its cell (smaller, then two even
 * lines, then cut with "…"), the members' tints, portraits, splash art, weapon and set cells,
 * share bars, the title and the footer
 */
export function sheetKit(ctx: CanvasRenderingContext2D, theme: KqmSheetTheme) {
  const family = (title?: boolean) =>
    (title && theme.titleFont) || theme.font || FONT
  const setFont = (px: number, weight: number, title?: boolean) => {
    ctx.font = `${weight} ${px}px ${family(title)}`
  }
  const width = (value: string) => ctx.measureText(value).width

  /**
   * How `value` fits `maxW`: its lines and their size. One line a little smaller first, then two
   * even lines (a long name stays as large as its neighbours), then one line smaller still, cut
   * with "…" only when nothing else fits.
   */
  const fitText = (value: string, maxW: number, o: TextOptions) => {
    const weight = o.weight ?? 500
    const min = o.minSize ?? Math.max(12, Math.round(o.size * 0.75))
    const floor = Math.max(min, Math.round(o.size * 0.88))
    const oneLine = (from: number, to: number) => {
      for (let px = from; px >= to; px--) {
        setFont(px, weight, o.title)
        if (width(value) <= maxW) return { lines: [value], size: px }
      }
      return undefined
    }
    const near = oneLine(o.size, floor)
    if (near) return near
    const words = value.split(' ')
    if ((o.lines ?? 1) > 1 && words.length > 1)
      for (let px = o.size; px >= min; px--) {
        setFont(px, weight, o.title)
        let best: string[] | undefined
        let widest = Number.POSITIVE_INFINITY
        for (let i = 1; i < words.length; i++) {
          const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
          const w = Math.max(width(pair[0]), width(pair[1]))
          if (w < widest) {
            widest = w
            best = pair
          }
        }
        if (best && widest <= maxW) return { lines: best, size: px }
      }
    const small = oneLine(floor - 1, min)
    if (small) return small
    setFont(min, weight, o.title)
    let cut = value
    while (cut.length > 1 && width(`${cut}…`) > maxW) cut = cut.slice(0, -1)
    return { lines: [`${cut.trimEnd()}…`], size: min }
  }

  /** `value` in the box, centred on its height, aligned in its width */
  const write = (
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    o: TextOptions
  ) => {
    if (!value) return
    const pad = o.pad ?? 14
    const { lines, size } = fitText(value, w - 2 * pad, o)
    setFont(size, o.weight ?? 500, o.title)
    ctx.fillStyle = o.color ?? theme.text
    const align = o.align ?? 'center'
    ctx.textAlign = align
    ctx.textBaseline = 'alphabetic'
    const ax =
      align === 'left' ? x + pad : align === 'right' ? x + w - pad : x + w / 2
    const lh = size * 1.18
    lines.forEach((line, i) => {
      const baseline =
        y + h / 2 + size * 0.35 + (i - (lines.length - 1) / 2) * lh
      ctx.fillText(line, ax, baseline)
    })
  }

  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const frame = (x: number, y: number, w: number, h: number) => {
    ctx.strokeStyle = theme.grid
    ctx.lineWidth = theme.gridWidth
    ctx.strokeRect(x, y, w, h)
  }
  /** A cell: its fill, its frame */
  const cell = (x: number, y: number, w: number, h: number, color: string) => {
    fill(x, y, w, h, color)
    frame(x, y, w, h)
  }
  const tone = (hue: string, which: 'portrait' | 'row') =>
    mix(hue, theme.toneBase, theme.tones[which === 'portrait' ? 0 : 1])
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }
  /**
   * A table drawn inside rounded corners (the theme's `radius`): the cells clipped to them, then
   * the outline. Square themes draw it as it is.
   */
  const table = (
    x: number,
    y: number,
    w: number,
    h: number,
    draw: () => void
  ) => {
    if (!theme.radius) return draw()
    ctx.save()
    round(x, y, w, h, theme.radius)
    ctx.clip()
    draw()
    ctx.restore()
    round(x, y, w, h, theme.radius)
    ctx.strokeStyle = theme.grid
    ctx.lineWidth = theme.gridWidth * 1.5
    ctx.stroke()
  }
  /** A member's color along an edge (`accentBar` themes) */
  const accent = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string
  ) => {
    if (theme.accentBar) fill(x, y, w, h, color)
  }
  /** A face icon standing on the cell's foot, as tall as it fits, centred */
  const portrait = (
    img: HTMLImageElement | undefined,
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    if (!img) return
    const size = Math.min(h, w)
    ctx.save()
    if (theme.faceFilter) ctx.filter = theme.faceFilter
    ctx.drawImage(img, x + (w - size) / 2, y + h - size, size, size)
    ctx.restore()
  }
  /** Splash art filling the box (cropped, its upper part kept: the face) */
  const cover = (
    img: HTMLImageElement | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    focus = 0.16
  ) => {
    if (!img?.naturalWidth) return
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.08
    const dw = img.naturalWidth * scale
    const dh = img.naturalHeight * scale
    // (the crop starts a little below the art's top: its face)
    const top = Math.min(Math.max(0, dh * focus - h * 0.25), dh - h)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    if (theme.faceFilter) ctx.filter = theme.faceFilter
    ctx.drawImage(img, x + (w - dw) / 2, y - top, dw, dh)
    ctx.restore()
  }
  /** A weapon's or sets' cell: its icons at the left, its name in the rest (at most two lines) */
  const item = (
    value: string,
    icons: (HTMLImageElement | undefined)[],
    x: number,
    y: number,
    w: number,
    h: number,
    o: { size?: number; icon?: number; lines?: 1 | 2; color?: string } = {}
  ) => {
    const shown = icons.filter((img): img is HTMLImageElement => !!img)
    const two = shown.length > 1
    const size = Math.min(h - 10, o.icon ?? 46) * (two ? 0.84 : 1)
    shown.forEach((img, k) => {
      const ix = x + 10 + k * size * 0.45
      const iy = y + (h - size) / 2 + (two ? (k ? 5 : -5) : 0)
      ctx.drawImage(img, ix, iy, size, size)
    })
    const used = shown.length ? 10 + size * (two ? 1.45 : 1) : 0
    write(value, x + used, y, w - used, h, {
      size: o.size ?? 19,
      minSize: Math.min(14, o.size ?? 19),
      lines: o.lines ?? 2,
      color: o.color,
      align: shown.length ? 'left' : 'center',
      pad: shown.length ? 10 : 14,
    })
  }
  /** A share: its bar (against the largest) and its number */
  const share = (
    value: number,
    largest: number,
    color: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size = 19
  ) => {
    const label = sheetPct(value)
    if (!theme.shareBars)
      return write(label, x, y, w, h, { size, align: 'right' })
    setFont(size, 500)
    const numW = Math.max(width('100.0%'), width(label)) + 8
    const bx = x + 16
    const bw = Math.max(20, w - 32 - numW)
    const bh = 10
    const by = y + (h - bh) / 2
    round(bx, by, bw, bh, bh / 2)
    ctx.fillStyle = theme.track
    ctx.fill()
    round(
      bx,
      by,
      Math.max(bh, bw * Math.min(1, value / (largest || 1))),
      bh,
      bh / 2
    )
    ctx.fillStyle = theme.barColor ?? color
    ctx.fill()
    write(label, x + w - numW - 16, y, numW + 16, h, {
      size,
      align: 'right',
      pad: 14,
    })
  }

  return {
    ctx,
    theme,
    fitText,
    write,
    fill,
    frame,
    cell,
    tone,
    round,
    table,
    accent,
    portrait,
    cover,
    item,
    share,
    setFont,
    width,
  }
}
export type SheetKit = ReturnType<typeof sheetKit>

/** The page: its ground, its lights, its grain */
export function paintPage(
  ctx: CanvasRenderingContext2D,
  theme: KqmSheetTheme,
  W: number,
  H: number
) {
  ctx.fillStyle = theme.page
  ctx.fillRect(0, 0, W, H)
  for (const g of theme.glows ?? []) {
    const cx = g.x * W
    const cy = g.y * H
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, g.r)
    gradient.addColorStop(0, g.color)
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, W, H)
  }
  if (theme.grain) {
    const tile = offscreen(4, 4)
    const t = tile.getContext('2d')
    if (t) {
      t.fillStyle = 'rgba(70, 45, 15, 0.06)'
      t.fillRect(0, 0, 1, 1)
      t.fillRect(2, 2, 1, 1)
      const pattern = ctx.createPattern(tile, 'repeat')
      if (pattern) {
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, W, H)
      }
    }
  }
}

/** The team's name at the top left, the site's mark and stamp at the right */
export function sheetTitle(
  k: SheetKit,
  name: string,
  stamp: string,
  mark: HTMLImageElement | undefined
) {
  const { ctx, theme } = k
  k.setFont(15, 500)
  const stampW = k.width(stamp)
  k.write(name, M, M, SHEET_W - 2 * M - stampW - 70, 40, {
    size: 28,
    minSize: 18,
    weight: 700,
    align: 'left',
    title: true,
    pad: 0,
  })
  k.write(stamp, SHEET_W - M - stampW - 4, M, stampW + 4, 40, {
    size: 15,
    align: 'right',
    color: theme.muted,
    pad: 0,
  })
  if (mark) {
    ctx.save()
    k.round(SHEET_W - M - stampW - 32, M + 9, 22, 22, 5)
    ctx.clip()
    ctx.drawImage(mark, SHEET_W - M - stampW - 32, M + 9, 22, 22)
    ctx.restore()
  }
}

/** What the footer shows: the rotation (its turns), the enemy, the notes */
export type SheetFooter = {
  rotation?: string[]
  enemy?: string
  notes: string
  labels: { rotation: string; enemy?: string; notes: string }
  /** the members' names and faces: a turn's chip shows its member */
  members: { name: string; face?: HTMLImageElement; tint: string }[]
}

const CHIP = { h: 42, face: 32, size: 19, gap: 8, rowGap: 8 }
const ROW = 60

/** The rotation's chips, in rows that fit `width` */
function chipRows(k: SheetKit, turns: string[], width: number) {
  k.setFont(CHIP.size, 650)
  const rows: { text: string; w: number }[][] = [[]]
  let used = 0
  for (const text of turns) {
    const w = Math.min(width, 6 + CHIP.face + 8 + k.width(text) + 16)
    if (used && used + CHIP.gap + w > width) {
      rows.push([])
      used = 0
    }
    rows[rows.length - 1].push({ text, w })
    used += (used ? CHIP.gap : 0) + w
  }
  return rows
}

/** The rotation's chips' height, in rows that fit `width` */
export function chipsHeight(k: SheetKit, turns: string[], width: number) {
  return chipRows(k, turns, width).length * (CHIP.h + CHIP.rowGap) - CHIP.rowGap
}

/** The rotation as chips (each with its member's face and tint) in rows from `y` */
export function drawChips(
  k: SheetKit,
  turns: string[],
  members: SheetFooter['members'],
  x: number,
  y: number,
  width: number,
  center = true
) {
  const { ctx, theme } = k
  let i = 0
  chipRows(k, turns, width).forEach((line, r) => {
    const lineW =
      line.reduce((s, c) => s + c.w, 0) + CHIP.gap * (line.length - 1)
    let cx = center ? x + (width - lineW) / 2 : x
    const cy = y + r * (CHIP.h + CHIP.rowGap)
    for (const chip of line) {
      const owner = memberOf(members, turns[i++])
      k.round(cx, cy, chip.w, CHIP.h, CHIP.h / 2)
      ctx.fillStyle = owner?.tint ?? theme.head
      ctx.fill()
      if (owner?.face) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(
          cx + 6 + CHIP.face / 2,
          cy + CHIP.h / 2,
          CHIP.face / 2,
          0,
          Math.PI * 2
        )
        ctx.clip()
        ctx.drawImage(
          owner.face,
          cx + 6,
          cy + (CHIP.h - CHIP.face) / 2,
          CHIP.face,
          CHIP.face
        )
        ctx.restore()
      }
      k.write(
        chip.text,
        cx + 6 + CHIP.face,
        cy,
        chip.w - 6 - CHIP.face,
        CHIP.h,
        {
          size: CHIP.size,
          weight: 650,
          align: 'left',
          pad: 8,
        }
      )
      cx += chip.w + CHIP.gap
    }
  })
}

/** The footer's height, as `drawFooter` draws it */
export function footerHeight(k: SheetKit, f: SheetFooter, w: number) {
  const avail = w - LABEL_W - 48
  const rotation = k.theme.chips
    ? Math.max(
        84,
        chipRows(k, f.rotation ?? [], avail).length * (CHIP.h + CHIP.rowGap) +
          24
      )
    : 84
  return rotation + (f.enemy ? ROW : 0) + ROW
}

/** The footer: labelled rows, the rotation (a line of text, or the members' chips) first */
export function drawFooter(
  k: SheetKit,
  f: SheetFooter,
  x: number,
  y: number,
  w: number
) {
  const { theme } = k
  const total = footerHeight(k, f, w)
  const rotH = total - (f.enemy ? ROW : 0) - ROW
  const avail = w - LABEL_W - 48
  const rows: [string, number][] = [
    [f.labels.rotation, rotH],
    ...(f.enemy ? [[f.labels.enemy ?? 'Enemy', ROW] as [string, number]] : []),
    [f.labels.notes, ROW],
  ]
  k.table(x, y, w, total, () => {
    let ry = y
    for (const [label, h] of rows) {
      k.cell(x, ry, LABEL_W, h, theme.head)
      k.write(label, x, ry, LABEL_W, h, {
        size: 21,
        weight: 700,
        title: true,
        color: theme.headText,
      })
      k.cell(x + LABEL_W, ry, w - LABEL_W, h, theme.cell)
      ry += h
    }
  })
  const tx = x + LABEL_W + 24
  const turns = f.rotation ?? []
  if (turns.length && theme.chips)
    drawChips(
      k,
      turns,
      f.members,
      tx,
      y + (rotH - chipsHeight(k, turns, avail)) / 2,
      avail
    )
  else if (turns.length) {
    k.write(turns.join('   ›   '), tx, y, avail, rotH, {
      size: 28,
      minSize: 15,
      weight: 700,
      pad: 0,
    })
  }
  let ry = y + rotH
  if (f.enemy) {
    k.write(f.enemy, tx, ry, avail, ROW, { size: 19, pad: 0 })
    ry += ROW
  }
  k.write(f.notes, tx, ry, avail, ROW, { size: 19, pad: 0 })
}

/** A turn's member: the one whose name starts the turn ("mitya CA Q", "Valeriy E") */
function memberOf(members: SheetFooter['members'], turn: string) {
  const first = turn.split(' ')[0]?.toLowerCase() ?? ''
  if (!first) return undefined
  return members.find((m) => {
    const name = m.name.toLowerCase()
    return (
      name === first ||
      name.startsWith(first) ||
      name.split(' ').includes(first)
    )
  })
}
