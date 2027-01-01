import { fade, mix, type SharePalette } from './palettes'
import { FONT } from './shareStyle'
import { isArabic, setTextDirection } from './textDirection'

export type Picture = HTMLImageElement | undefined

export type TextOptions = {
  size: number
  weight?: number
  color?: string
  align?: 'left' | 'center' | 'right'
  /** its widest: drawn smaller down to `min`, then cut with "…" */
  max?: number
  min?: number
  /** digits of one width, for figures under each other */
  tabular?: boolean
  tracking?: number
}

export type BlockOptions = Omit<TextOptions, 'max' | 'tabular'> & {
  /** at most this many lines (even ones when one line does not fit) */
  lines?: number
  /** one line down to this size comes before a second line (default: a tenth smaller) */
  near?: number
  /** the end of the text ("R5") drawn quieter */
  tail?: string
  tailColor?: string
}
export type ItemOptions = BlockOptions & { icon: number; gap?: number }

/** Where a line may break: at spaces, and between the words of scripts written without them */
type Segmenter = { segment: (value: string) => Iterable<{ segment: string }> }
const { Segmenter } = Intl as unknown as {
  Segmenter?: new (
    locale: undefined,
    options: { granularity: 'word' }
  ) => Segmenter
}
const segmenter = Segmenter && new Segmenter(undefined, { granularity: 'word' })
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
/** Between names ("Furina - Xilonen"): at the end of a line, never the start of the next */
const SEPARATOR = /^[-\u2013\u2014|/\u00b7\u2022]$/
export function breakable(value: string): { text: string; space: boolean }[] {
  const parts: { text: string; space: boolean }[] = []
  value.split(' ').forEach((word, i) => {
    if (i && SEPARATOR.test(word)) parts[parts.length - 1].text += ` ${word}`
    else if (!segmenter || !UNSPACED.test(word))
      parts.push({ text: word, space: i > 0 })
    else
      [...segmenter.segment(word)].forEach((s, j) => {
        parts.push({ text: s.segment, space: i > 0 && !j })
      })
  })
  return parts
}
const joined = (parts: { text: string; space: boolean }[]) =>
  parts.map((p, i) => (p.space && i ? ' ' : '') + p.text).join('')

/** Inter's capitals and digits are this tall: half of it centres a line on its box */
const CAP = 0.727
const LEAD = 1.22
/** The smallest a name gets before it is cut */
const LEAST = 9

/**
 * Where splash art filling a box goes in it, its face at `at` (fractions of the box). `zoom`: the
 * art's height in boxes' heights.
 */
export function artPlace(
  img: { naturalWidth: number; naturalHeight: number },
  faceAt: readonly [number, number] | undefined,
  w: number,
  h: number,
  { at = [0.5, 0.3], zoom = 1.6 }: { at?: [number, number]; zoom?: number }
) {
  const ratio = img.naturalWidth / img.naturalHeight
  const dh = Math.max(h * zoom, w / ratio)
  const dw = dh * ratio
  const [fx, fy] = faceAt ?? [0.5, 0.3]
  const within = (v: number, low: number) => Math.min(0, Math.max(low, v))
  return {
    x: within(w * at[0] - fx * dw, w - dw),
    y: within(h * at[1] - fy * dh, h - dh),
    w: dw,
    h: dh,
  }
}

/**
 * What every share picture is drawn with: text that fits its place, the members' tints, faces and
 * art, bars and boxes, in one of the palettes
 */
export function shareKit(ctx: CanvasRenderingContext2D, palette: SharePalette) {
  const p = palette
  const spaced = ctx as { letterSpacing?: string }
  const font = (size: number, weight = 600, tracking = 0) => {
    ctx.font = `${weight} ${size}px ${FONT}`
    spaced.letterSpacing = `${tracking}px`
  }

  /** A figure's width with every digit as wide as "0" (joined letters are drawn as one) */
  const tabularWidth = (value: string) => {
    if (isArabic(value)) return ctx.measureText(value).width
    const zero = ctx.measureText('0').width
    let w = 0
    for (const c of value)
      w += c >= '0' && c <= '9' ? zero : ctx.measureText(c).width
    return w
  }
  const extent = (value: string, tabular?: boolean) =>
    tabular ? tabularWidth(value) : ctx.measureText(value).width

  /** `value`'s width in this type */
  const width = (value: string, o: TextOptions) => {
    font(o.size, o.weight, isArabic(value) ? 0 : o.tracking)
    return extent(value, o.tabular)
  }

  /** One line of text on its baseline; returns its width */
  const text = (
    value: string,
    x: number,
    baseline: number,
    o: TextOptions
  ): number => {
    let size = o.size
    const tracking = isArabic(value) ? 0 : o.tracking
    setTextDirection(ctx, value)
    font(size, o.weight, tracking)
    let shown = value
    if (o.max !== undefined) {
      const min = o.min ?? o.size
      while (size > min && extent(shown, o.tabular) > o.max)
        font(--size, o.weight, tracking)
      if (extent(shown, o.tabular) > o.max) {
        while (shown.length > 1 && extent(`${shown}…`, o.tabular) > o.max)
          shown = shown.slice(0, -1)
        shown = `${shown.trimEnd()}…`
      }
    }
    ctx.fillStyle = o.color ?? p.text
    ctx.textBaseline = 'alphabetic'
    const w = extent(shown, o.tabular)
    const left =
      o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    ctx.textAlign = 'left'
    if (!o.tabular || isArabic(value)) {
      ctx.fillText(shown, left, baseline)
      return w
    }
    const zero = ctx.measureText('0').width
    let cx = left
    for (const c of shown) {
      const own = ctx.measureText(c).width
      const slot = c >= '0' && c <= '9' ? zero : own
      ctx.fillText(c, cx + (slot - own) / 2, baseline)
      cx += slot
    }
    return w
  }

  /** The baseline that centres a line of `size` on `y` */
  const middle = (y: number, size: number) => y + (size * CAP) / 2

  /** `parts` on `n` lines, as even as they go (a refinement never alone on one) */
  const split = (
    parts: ReturnType<typeof breakable>,
    n: number,
    measure: (line: string) => number,
    tail: boolean
  ): { lines: string[]; w: number } | undefined => {
    if (n === 1) {
      if (tail && parts.length < 2) return undefined
      const line = joined(parts)
      return { lines: [line], w: measure(line) }
    }
    let best: { lines: string[]; w: number } | undefined
    for (let i = 1; i <= parts.length - n + 1; i++) {
      const first = joined(parts.slice(0, i))
      const w = measure(first)
      if (best && w >= best.w) break
      const rest = split(parts.slice(i), n - 1, measure, tail)
      if (rest && (!best || Math.max(w, rest.w) < best.w))
        best = { lines: [first, ...rest.lines], w: Math.max(w, rest.w) }
    }
    return best
  }

  /** `value` on as few lines of `max` as its words take; none when a word is wider than that */
  const wrap = (value: string, max: number, o: TextOptions) => {
    const lines: ReturnType<typeof breakable>[] = []
    for (const part of breakable(value)) {
      const line = lines[lines.length - 1]
      if (line && width(joined([...line, part]), o) <= max) line.push(part)
      else if (width(part.text, o) <= max) lines.push([part])
      else return undefined
    }
    return lines.map(joined)
  }

  /**
   * How `value` fits `max` (and `height`): on one line down to `near`, then on more even lines,
   * then on one line smaller still. A name longer than its box was made for gets smaller yet, on
   * all the lines there is room for; cut with "…" only when nothing else fits.
   */
  const fitted = (
    value: string,
    max: number,
    o: BlockOptions,
    height = Number.POSITIVE_INFINITY
  ) => {
    const min = o.min ?? Math.max(11, Math.round(o.size * 0.72))
    const most = o.lines ?? 1
    const one = (from: number, to: number) => {
      for (let size = from; size >= to; size--)
        if (width(value, { ...o, size }) <= max) return { lines: [value], size }
      return undefined
    }
    const near = Math.max(min, o.near ?? Math.ceil(o.size * 0.9))
    const single = one(o.size, near)
    if (single) return single
    const parts = breakable(value)
    for (let size = o.size; size >= min; size--)
      for (let n = 2; n <= Math.min(most, parts.length); n++) {
        if (n * size * LEAD > height) break
        const best = split(
          parts,
          n,
          (line) => width(line, { ...o, size }),
          !!o.tail
        )
        if (best && best.w <= max) return { lines: best.lines, size }
      }
    const small = one(near - 1, min)
    if (small) return small
    for (let size = min; size >= LEAST; size--) {
      const lines = wrap(value, max, { ...o, size })
      if (!lines || lines.length * size * LEAD > height) continue
      if (lines.length <= most || Number.isFinite(height))
        return { lines, size }
    }
    font(LEAST, o.weight, o.tracking)
    let cut = value
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max)
      cut = cut.slice(0, -1)
    return { lines: [`${cut.trimEnd()}…`], size: LEAST }
  }

  /** Text in a box: centred on its height, aligned in its width, on up to `lines` lines */
  const block = (
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    o: BlockOptions
  ) => {
    const { lines, size } = fitted(value, w, o, h)
    const align = o.align ?? 'left'
    const lead = Math.round(size * LEAD)
    const anchor =
      align === 'right' ? x + w : align === 'center' ? x + w / 2 : x
    lines.forEach((line, i) => {
      const at = middle(y + h / 2 + (i - (lines.length - 1) / 2) * lead, size)
      const tail =
        o.tail && i === lines.length - 1 && line.endsWith(o.tail)
          ? o.tail
          : undefined
      if (!tail) {
        text(line, anchor, at, { ...o, size, align })
        return
      }
      const name = line.slice(0, -tail.length)
      const nameW = width(name, { ...o, size })
      const tailO = { ...o, size, color: o.tailColor ?? p.muted }
      const total = nameW + width(tail, tailO)
      const left =
        align === 'right'
          ? anchor - total
          : align === 'center'
            ? anchor - total / 2
            : anchor
      text(name, left, at, { ...o, size, align: 'left' })
      text(tail, left + nameW, at, { ...tailO, align: 'left' })
    })
    return { lines: lines.length, size }
  }

  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const path = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }
  const round = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string
  ) => {
    path(x, y, w, h, r)
    ctx.fillStyle = color
    ctx.fill()
  }
  /** A rounded box: what `draw` paints is cut to it, its hairline on top */
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string,
    draw?: () => void
  ) => {
    round(x, y, w, h, r, color)
    if (draw) {
      ctx.save()
      path(x, y, w, h, r)
      ctx.clip()
      draw()
      ctx.restore()
    }
    path(x + 0.5, y + 0.5, w - 1, h - 1, r)
    ctx.strokeStyle = p.line
    ctx.lineWidth = 1
    ctx.stroke()
  }
  const rule = (x: number, y: number, w: number) => fill(x, y, w, 1, p.line)

  /** A member's cells: its element's color on the panel's, strong (portrait) or faint */
  const tint = (hue: string, which: 'portrait' | 'cell' = 'cell') =>
    mix(hue, p.panel, p.tints[which === 'portrait' ? 0 : 1])
  /** A member's color as a bar: a little deeper on light grounds, where pale ones fade */
  const ink = (hue: string) => (p.dark ? hue : mix(hue, '#20242e', 0.84))

  /** A face icon standing on its box's foot, as tall as fits (never cropped) */
  const face = (img: Picture, x: number, y: number, w: number, h: number) => {
    if (!img) return
    const size = Math.min(w, h)
    ctx.drawImage(img, x + (w - size) / 2, y + h - size, size, size)
  }
  /**
   * A face on a band of its element's color wider than the icon, whose shoulders end at the icon's
   * sides: they run out into the color
   */
  const portrait = (
    img: Picture,
    hue: string,
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    const color = tint(hue, 'portrait')
    fill(x, y, w, h, color)
    if (!img) return
    face(img, x, y, w, h)
    if (w - h < 2) return
    const run = h * 0.17
    const left = x + (w - h) / 2
    for (const [from, to] of [
      [left - 1, left + run],
      [left + h + 1, left + h - run],
    ]) {
      const g = ctx.createLinearGradient(from, 0, to, 0)
      g.addColorStop(0, color)
      g.addColorStop(1, fade(color, 0))
      ctx.fillStyle = g
      ctx.fillRect(Math.min(from, to), y, Math.abs(to - from), h)
    }
  }
  /** A small face in a rounded square of its element's color */
  const avatar = (
    img: Picture,
    hue: string,
    x: number,
    y: number,
    size: number,
    r = size / 2
  ) => {
    ctx.save()
    path(x, y, size, size, r)
    ctx.fillStyle = tint(hue, 'portrait')
    ctx.fill()
    ctx.clip()
    face(img, x, y, size, size)
    ctx.restore()
  }
  /** Splash art filling a box, its face at `at` (`artPlace`) */
  const art = (
    img: Picture,
    faceAt: readonly [number, number] | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    options: { at?: [number, number]; zoom?: number }
  ) => {
    if (!img?.naturalWidth) return
    const place = artPlace(img, faceAt, w, h, options)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.drawImage(img, x + place.x, y + place.y, place.w, place.h)
    ctx.restore()
  }
  /** A darkening toward the box's foot, for white text over art */
  const scrim = (
    x: number,
    y: number,
    w: number,
    h: number,
    from: number,
    strength = 0.86
  ) => {
    const g = ctx.createLinearGradient(0, y + h * from, 0, y + h)
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      g.addColorStop(t, fade('#08090d', strength * t * (2 - t)))
    ctx.fillStyle = g
    ctx.fillRect(x, y + h * from, w, h * (1 - from) + 1)
  }

  const icon = (img: Picture, x: number, y: number, size: number) => {
    if (img) ctx.drawImage(img, x, y, size, size)
  }
  /** One icon, or two sets' overlapping; returns the width they take */
  const icons = (
    imgs: readonly Picture[],
    x: number,
    y: number,
    size: number
  ) => {
    if (imgs.length < 2) {
      icon(imgs[0], x, y, size)
      return size
    }
    const small = Math.round(size * 0.78)
    icon(imgs[0], x, y, small)
    icon(imgs[1], x + size - small + 2, y + size - small, small)
    return size + 2
  }
  /** An item: its icon(s) at the left, its name beside them (on up to two lines) */
  const item = (
    name: string,
    imgs: readonly Picture[],
    x: number,
    y: number,
    w: number,
    h: number,
    o: ItemOptions
  ) => {
    const shown = imgs.some(Boolean)
    const used = shown
      ? icons(imgs, x, y + (h - o.icon) / 2, o.icon) + (o.gap ?? 10)
      : 0
    block(name, x + used, y, w - used, h, { lines: 2, ...o })
  }

  /** An item's height: `h`, or what a name longer than that has room for needs at its `min` */
  const itemHeight = (
    name: string,
    w: number,
    h: number,
    o: ItemOptions & { min: number }
  ) => {
    const room = w - o.icon - 2 - (o.gap ?? 10)
    if (fitted(name, room, o, h).size >= o.min) return h
    for (let size = o.min; size >= LEAST; size--) {
      const lines = wrap(name, room, { ...o, size })
      if (lines) return Math.max(h, Math.ceil(lines.length * size * LEAD) + 10)
    }
    return h
  }

  /** A bar: its track, and `ratio` of it filled */
  const bar = (
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    color: string,
    track = fade(p.text, p.dark ? 0.14 : 0.12)
  ) => {
    round(x, y, w, h, h / 2, track)
    if (ratio > 0)
      round(x, y, Math.max(h, w * Math.min(1, ratio)), h, h / 2, color)
  }

  /** What `draw` returns, nothing of it seen: how tall a part would be */
  const measured = <T>(draw: () => T): T => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, 0, 0)
    ctx.clip()
    const result = draw()
    ctx.restore()
    return result
  }

  return {
    ctx,
    p,
    measured,
    width,
    text,
    middle,
    fit: fitted,
    block,
    fill,
    round,
    path,
    box,
    rule,
    tint,
    ink,
    face,
    portrait,
    avatar,
    art,
    scrim,
    icon,
    icons,
    item,
    itemHeight,
    bar,
  }
}
export type ShareKit = ReturnType<typeof shareKit>

/** A picture's arrangement: how wide it is, and drawing it (its height returned) */
export type ShareLayout<M> = {
  /** the splash art it draws: the main damage dealer's, or every member's */
  art?: 'main' | 'all'
  /** its pixels at most, when its art makes a heavy file */
  pixels?: (model: M) => number
  width: (model: M) => number
  /** `height`: the picture's, once it is known (none while it is measured) */
  draw: (k: ShareKit, model: M, height?: number) => number
}
