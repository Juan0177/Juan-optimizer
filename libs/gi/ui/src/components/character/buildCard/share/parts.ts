import type { ShareKit } from './kit'
import { drawMode, noteLines } from './notes'

/** A member as every share picture draws it */
export type ShareMember = {
  name: string
  constellation: number
  /** its level, when below the cap */
  level?: number
  /** its element's color */
  hue: string
  face?: HTMLImageElement
  splash?: HTMLImageElement
  /** where the face is in its splash (fractions of its width and height) */
  splashFace?: readonly [number, number]
}

/** A member's turn in a rotation */
export type ShareTurn = {
  /** as written: "Furina E Q" */
  text: string
  /** whose turn it is (its place in the team), and the turn without its name: "E Q" */
  member?: number
  actions?: string
}
/** A labelled rotation: the one that goes round, or what is played before it */
export type ShareRotation = { label: string; turns: readonly ShareTurn[] }

/** Words in as few lines of `max` as they need */
function wrapWords(k: ShareKit, value: string, max: number, size: number) {
  const lines: string[] = []
  for (const word of value.split(' ')) {
    const last = lines[lines.length - 1]
    if (
      last !== undefined &&
      k.width(`${last} ${word}`, { size, weight: 650 }) <= max
    )
      lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

const chipOf = (size: number) => ({
  h: Math.round(size * 2.1),
  size,
  gap: Math.round(size * 0.42),
  lead: Math.round(size * 1.32),
  pad: Math.round(size * 0.68),
})
type ChipType = ReturnType<typeof chipOf>

type Chip = {
  turn: ShareTurn
  member?: ShareMember
  lines: string[]
  w: number
  h: number
}

/** The turns as chips in rows of at most `w`: a member's face and what it does */
function chipRows(
  k: ShareKit,
  turns: readonly ShareTurn[],
  members: readonly ShareMember[],
  w: number,
  CHIP: ChipType
) {
  const rows: Chip[][] = []
  let used = Number.POSITIVE_INFINITY
  for (const turn of turns) {
    const member = turn.member !== undefined ? members[turn.member] : undefined
    const text = member?.face ? turn.actions || turn.text : turn.text
    const side = (member?.face ? CHIP.h : 0) + 2 * CHIP.pad
    const lines = wrapWords(k, text, w - side, CHIP.size)
    const chip = {
      turn,
      member,
      lines,
      w:
        side +
        Math.max(
          ...lines.map((l) => k.width(l, { size: CHIP.size, weight: 650 }))
        ),
      h: CHIP.h + (lines.length - 1) * CHIP.lead,
    }
    if (used + CHIP.gap + chip.w > w) {
      rows.push([])
      used = -CHIP.gap
    }
    rows[rows.length - 1].push(chip)
    used += CHIP.gap + chip.w
  }
  return rows
}

/** The turns as chips from `x`, `y`; returns their height */
export function drawChips(
  k: ShareKit,
  turns: readonly ShareTurn[],
  members: readonly ShareMember[],
  x: number,
  y: number,
  w: number,
  size = 19
): number {
  const CHIP = chipOf(size)
  let cy = y
  for (const row of chipRows(k, turns, members, w, CHIP)) {
    let cx = x
    const h = Math.max(...row.map((c) => c.h))
    for (const chip of row) {
      const { member } = chip
      const own = member?.face ? CHIP.h : 0
      const at = cx
      k.ctx.save()
      k.path(at, cy, chip.w, chip.h, size * 0.47)
      k.ctx.clip()
      k.fill(at, cy, chip.w, chip.h, member ? k.tint(member.hue) : k.p.panel)
      if (member && own) {
        k.fill(at, cy, own, chip.h, k.tint(member.hue, 'portrait'))
        k.face(member.face, at, cy, own, own)
      }
      k.ctx.restore()
      const tx = at + own + CHIP.pad
      chip.lines.forEach((line, i) =>
        k.text(line, tx, k.middle(cy + CHIP.h / 2 + i * CHIP.lead, CHIP.size), {
          size: CHIP.size,
          weight: 650,
        })
      )
      cx += chip.w + CHIP.gap
    }
    cy += h + CHIP.gap
  }
  return Math.max(0, cy - y - CHIP.gap)
}

/** The rotations, each behind its label; returns their height */
export function drawRotations(
  k: ShareKit,
  rotations: readonly ShareRotation[],
  members: readonly ShareMember[],
  x: number,
  y: number,
  w: number,
  gap = 14,
  size = 19
): number {
  const shown = rotations.filter((r) => r.turns.length)
  const label = {
    size: Math.round(size * 0.9),
    weight: 650,
    color: k.p.muted,
  }
  const labelW = Math.max(0, ...shown.map((r) => k.width(r.label, label))) + 20
  let cy = y
  for (const r of shown) {
    k.text(r.label, x, k.middle(cy + chipOf(size).h / 2, label.size), label)
    cy += drawChips(k, r.turns, members, x + labelW, cy, w - labelW, size) + gap
  }
  return Math.max(0, cy - y - gap)
}

/**
 * The rotations as a sheet writes them: the turns' text in bold, " › " between them, centred on as
 * many lines as they need; returns their height
 */
export function drawTurnLines(
  k: ShareKit,
  turns: readonly ShareTurn[],
  x: number,
  y: number,
  w: number,
  size = 22
): number {
  const type = { size, weight: 700 }
  const sep = k.width('›', type) + 2 * size * 0.55
  const lines: { parts: string[]; w: number }[] = []
  for (const { text } of turns) {
    // (a turn longer than a line goes on under itself)
    for (const [i, part] of wrapWords(k, text, w, size).entries()) {
      const partW = k.width(part, type)
      const last = lines[lines.length - 1]
      if (!i && last && last.w + sep + partW <= w) {
        last.parts.push(part)
        last.w += sep + partW
      } else lines.push({ parts: [part], w: partW })
    }
  }
  const lead = Math.round(size * 1.5)
  lines.forEach((line, i) => {
    let cx = x + (w - line.w) / 2
    const at = k.middle(y + lead / 2 + i * lead, size)
    line.parts.forEach((part, j) => {
      if (j) {
        k.text('›', cx + sep / 2, at, {
          ...type,
          align: 'center',
          color: k.p.muted,
        })
        cx += sep
      }
      cx += k.text(part, cx, at, type)
    })
  })
  return lines.length * lead
}

/** The site's mark and stamp, ending at `right`; returns the width they take */
export function drawStamp(
  k: ShareKit,
  stamp: string,
  mark: HTMLImageElement | undefined,
  right: number,
  cy: number,
  size = 15
): number {
  const type = { size, weight: 500, color: k.p.muted }
  const w = k.width(stamp, type)
  k.text(stamp, right, k.middle(cy, size), { ...type, align: 'right' })
  if (!mark) return w
  const s = Math.round(size * 1.4)
  k.ctx.save()
  k.path(right - w - s - 9, cy - s / 2, s, s, 5)
  k.ctx.clip()
  k.icon(mark, right - w - s - 9, cy - s / 2, s)
  k.ctx.restore()
  return w + s + 9
}

/**
 * The foot: what the figures were worked out under, on as many lines as it needs, and the site's
 * stamp at the right, or under them where that takes no more lines; returns its height
 */
export function drawFoot(
  k: ShareKit,
  notes: string,
  stamp: string,
  mark: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  size = 17
): number {
  const lead = Math.round(size * 1.5)
  const type = { size, weight: 500, color: k.p.muted }
  const beside =
    w - k.width(stamp, { size: 15, weight: 500 }) - (mark ? 30 : 0) - 40
  const linesOf = (max: number) => (notes ? noteLines(k, notes, max, type) : [])
  const short = linesOf(beside)
  const whole = linesOf(w)
  const under = short.length > whole.length + 1
  const lines = under ? whole : short
  lines.forEach((line, i) =>
    k.text(line, x, k.middle(y + (i + 0.5) * lead, size), type)
  )
  const at = under ? lines.length : 0
  drawStamp(k, stamp, mark, x + w, y + (at + 0.5) * lead)
  return Math.max(at + 1, lines.length) * lead
}

/**
 * The head: the picture's title over its game mode and a line at the left, its figure large at the
 * right; without a title the figure leads. Returns its height.
 */
export function drawHead(
  k: ShareKit,
  o: {
    title: string
    mode?: string
    line: string
    figure: string
    unit: string
  },
  x: number,
  y: number,
  w: number,
  { size = 76, title = 34 }: { size?: number; title?: number } = {}
): number {
  const unitO = {
    size: Math.round(size * 0.36),
    weight: 700,
    color: k.p.muted,
  }
  const unitW = k.width(o.unit, unitO)
  const figureO = { size, weight: 800, tracking: -size * 0.03 }
  const figureW = k.width(o.figure, figureO)
  const room = w - unitW - figureW - size * 0.12 - 40
  const underH = k.measured(() => drawMode(k, o.mode, o.line, 0, 0, room))
  const tall = Math.round(size * 1.08)
  if (!o.title) {
    const h = Math.max(tall, underH)
    const base = y + h * 0.5 + size * 0.36
    k.text(o.figure, x - size * 0.03, base, figureO)
    k.text(o.unit, x + figureW + size * 0.12, base, unitO)
    drawMode(k, o.mode, o.line, x + w, y + (h - underH) / 2, room, {
      right: true,
    })
    return h
  }
  const heavy = { min: 20, weight: 780 } as const
  const near = Math.round(title * 0.82)
  // (a title on two lines is set smaller)
  const one = k.fit(o.title, room, { ...heavy, size: title, near })
  const { lines, size: px } =
    one.size >= near && !one.lines[0].endsWith('…')
      ? one
      : k.fit(o.title, room, { ...heavy, size: near, lines: 3 })
  const lead = Math.round(px * 1.16)
  const total = lines.length * lead + (underH && underH + 2)
  const h = Math.max(tall, total)
  const base = y + h * 0.5 + size * 0.36
  k.text(o.unit, x + w, base, { ...unitO, align: 'right' })
  k.text(o.figure, x + w - unitW - size * 0.12, base, {
    ...figureO,
    align: 'right',
  })
  const top = y + (h - total) / 2
  lines.forEach((line, i) =>
    k.text(line, x, k.middle(top + lead / 2 + i * lead, px), {
      size: px,
      weight: 780,
      tracking: -px * 0.012,
    })
  )
  drawMode(k, o.mode, o.line, x, top + lines.length * lead + 4, room)
  return h
}

/**
 * A member's investment ("C2", "C2R1") as a plate, its color rising with the constellation so the
 * higher ones are seen at once; `right`: `x` is its right edge
 */
export function drawPlate(
  k: ShareKit,
  value: string,
  cons: number,
  x: number,
  y: number,
  size = 16,
  right = false
): number {
  const type = { size, weight: 760 }
  const w = k.width(value, type) + size * 0.84
  const h = Math.round(size * 1.5)
  const [ground, color] =
    cons >= 6
      ? ['#e8b04a', '#2b1c00']
      : cons >= 3
        ? ['#8a63dc', '#ffffff']
        : cons >= 1
          ? ['#3f74d6', '#ffffff']
          : k.p.dark
            ? ['#e4e2dc', '#23252b']
            : ['#ffffff', '#3b414d']
  const left = right ? x - w : x
  k.round(left, y, w, h, size * 0.36, ground)
  k.text(value, left + w / 2, k.middle(y + h / 2, size), {
    ...type,
    align: 'center',
    color,
  })
  return w
}

/** What shape a picture of many cells keeps, width to height */
const SHAPE = 1.2
/**
 * How many of `n` cells of `w` by `h` stand side by side: `least`, and more once those would make
 * the picture a strip
 */
export function across(n: number, w: number, h: number, least: number) {
  const off = (cols: number) =>
    Math.abs(Math.log((cols * w) / (Math.ceil(n / cols) * h) / SHAPE))
  let cols = least
  while (cols < n && off(cols + 1) < off(cols)) cols++
  return cols
}

/** How far in a grid's cell starts (`step`: a cell and its gap): a last row not full is centred */
export const cellX = (i: number, n: number, cols: number, step: number) => {
  const inRow = Math.min(cols, n - Math.floor(i / cols) * cols)
  return ((i % cols) + (cols - inRow) / 2) * step
}

/**
 * The title of a picture without a figure of its own, its game mode at the right (in the title's
 * place without one); returns its height with the `gap` under it, nothing with neither
 */
export function drawTitle(
  k: ShareKit,
  { title, mode }: { title: string; mode?: string },
  x: number,
  y: number,
  w: number,
  { size = 34, gap = 16 }: { size?: number; gap?: number } = {}
): number {
  if (!title && !mode) return 0
  const aside = { size: 20, min: 14, weight: 720 }
  const asideW =
    title && mode ? Math.min(w * 0.4, k.width(mode, aside)) + 32 : 0
  const type = {
    size: title ? size : Math.round(size * 0.82),
    min: 20,
    weight: 780,
    lines: 2,
  } as const
  const { lines, size: px } = k.fit(title || mode!, w - asideW, type)
  const h = lines.length * px * 1.22
  k.block(title || mode!, x, y, w - asideW, h, { ...type, size: px })
  if (asideW)
    k.text(mode!, x + w, k.middle(y + h / 2, aside.size), {
      ...aside,
      align: 'right',
      max: asideW - 32,
    })
  return h + gap
}
