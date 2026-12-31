import {
  charIllustration,
  charSplash,
  charSplashFace,
} from '@genshin-optimizer/gi/char-cards'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import {
  BAR,
  BAR_TEXT,
  BAR_UNMET,
  BETA_GRAY,
  betaMark,
  CARD,
  FONT,
  face,
  figure,
  GROUND_BOTTOM,
  GROUND_TOP,
  HAIRLINE,
  hexRgb,
  ink,
  loadImage,
  loadShareFont,
  MUTED,
  offscreen,
  page,
  pale,
  rounded,
  TEXT,
} from '@genshin-optimizer/gi/share-picture'

/** A bar of a comparison: an option (a weapon, sets or a constellation) and the team's damage with it */
export type CompareRow = {
  label: string
  /** after the label, quieter: a weapon's refinement ("R5") */
  tag?: string
  /** its icons (two for 2+2 sets) */
  icons: { src: string; rarity?: number }[]
  /** the team's damage with it, in any unit (bars and percentages are relative) */
  value: number
  /**
   * the member's own damage with it (the constellation chart): a second, slimmer bar under the
   * team's, with its own percentage of the 100%'s
   */
  personal?: number
  /** the 100%: the option the others are measured against */
  base?: boolean
  /** it misses a requirement the chosen build meets (an Energy Recharge target) */
  unmet?: boolean
}

/** Everything a comparison chart shows */
export type CompareChartData = {
  title: string
  subtitle: string
  rows: CompareRow[]
  /** every row, smaller the more they are; absent: the first 20 */
  showsAll?: boolean
  /** the member compared: its face, its color */
  member: {
    face: string
    elementColor: string
    /** its splash art (transparent), or official art (opaque): on the right, full strength */
    splash?: string
    /** where the face is in `splash` (fractions of its width and height), if known */
    splashFace?: readonly [number, number]
  }
  /** the team, at the foot: each member's face and line ("C0 Mitya") */
  team?: { face: string; elementColor: string; label: string }[]
  /** the team and the standard, at the foot */
  footer: string
  /** it shows unreleased content: this name ("7.3 beta v4") over the whole chart; absent: none */
  beta?: string
  labels: {
    unmet: string
    siteName: string
    /** juanlab: the language's decimal separator in the percentages ("," in Italian); absent: "." */
    decimal?: string
    /** the two bars' names when rows have a `personal` value: "Team DPS", "Mitya's DPS" */
    team?: string
    personal?: string
  }
}

/** A member's art beside a chart: its splash art, else (unreleased) its official art */
export const compareChartArt = (ck: CharacterKey, gender: GenderKey) => {
  const splash = charSplash(ck, gender)
  return splash
    ? { splash, splashFace: charSplashFace(ck, gender) }
    : { splash: charIllustration(ck) }
}

export const COMPARE_CHART_WIDTH = 1500

const W = COMPARE_CHART_WIDTH
const M = 56
const MAX_ROWS = 20
const ICON = 54
/** A row's sizes (`pair`: each of two icons), and the smallest, of a long list */
const LARGE = {
  rowH: 66,
  icon: ICON,
  pair: 42,
  barH: 50,
  name: 25,
  tag: 21,
  figure: 29,
}
const SMALL: typeof LARGE = {
  rowH: 44,
  icon: 38,
  pair: 30,
  barH: 34,
  name: 20,
  tag: 17,
  figure: 22,
}
const BAR_X = M + ICON + 16
/** The longest bar beside art, and without any */
const BAR_MAX_ART = 700
const BAR_MAX = W - M - 120 - BAR_X
const FACE = 120
const RULE_Y = 168
const GROUP_H = 48
const FOOT_H = 104

const SHADOW = `rgba(${CARD.shade}, 0.7)` // juanlab: per site theme (cardTheme.ts)

/**
 * The sizes of so many rows: past `MAX_ROWS` and the 100% after them they shrink so that together
 * they stay about as tall, down to `SMALL`
 */
function rowSizes(count: number, dual: boolean): typeof LARGE {
  if (dual) return { ...LARGE, rowH: 92, barH: 44, figure: 26 }
  const least = SMALL.rowH / LARGE.rowH
  const share = Math.min(1, Math.max(least, (MAX_ROWS + 1) / count))
  const small = (1 - share) / (1 - least)
  const between = (key: keyof typeof LARGE) =>
    Math.round(LARGE[key] + (SMALL[key] - LARGE[key]) * small)
  return {
    rowH: between('rowH'),
    icon: between('icon'),
    pair: between('pair'),
    barH: between('barH'),
    name: between('name'),
    tag: between('tag'),
    figure: between('figure'),
  }
}

/** The rows a chart shows (the 100% always, last if it did not make the list) and where */
function chartLayout(all: CompareRow[], showsAll?: boolean) {
  const rows = showsAll ? [...all] : all.slice(0, MAX_ROWS)
  const base = all.find((r) => r.base)
  if (base && !rows.includes(base)) rows[rows.length - 1] = base
  const dual = rows.some((r) => r.personal !== undefined)
  const firstUnmet = rows.findIndex((r) => r.unmet)
  // one heading over the options that miss a requirement, when they are all at the end
  const unmetFrom =
    !dual && firstUnmet >= 0 && rows.slice(firstUnmet).every((r) => r.unmet)
      ? firstUnmet
      : rows.length
  const size = rowSizes(rows.length, dual)
  const { rowH } = size
  const top = RULE_Y + (dual ? 66 : 18)
  const rowTop = (i: number) =>
    top + i * rowH + (i >= unmetFrom && unmetFrom < rows.length ? GROUP_H : 0)
  const bottom = rowTop(rows.length - 1) + rowH
  return { rows, base, dual, size, unmetFrom, rowH, rowTop, bottom }
}

/** A chart's height at scale 1 (for placeholders); 20 rows while its data is not ready */
export const compareChartHeight = (rows?: CompareRow[], showsAll?: boolean) =>
  (rows?.length
    ? chartLayout(rows, showsAll).bottom
    : RULE_Y + 18 + MAX_ROWS * 66) + FOOT_H

/**
 * Where the character is in a transparent splash, as fractions of it: the columns and rows that
 * hold most of its opaque pixels (a few stray sparkles and effects at the edges left out) and the
 * middle of its weight across; and whether the art is cut off at its top and foot. Opaque art (no transparency to go by), or nothing drawn: undefined.
 */
function subjectOf(img: HTMLImageElement) {
  const w = 160
  const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth))
  const c = offscreen(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return undefined
  g.drawImage(img, 0, 0, w, h)
  let data: Uint8ClampedArray
  try {
    data = g.getImageData(0, 0, w, h).data
  } catch {
    return undefined
  }
  const cols = new Float64Array(w)
  const lines = new Float64Array(h)
  let total = 0
  let sumX = 0
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const alpha = data[(j * w + i) * 4 + 3] / 255
      cols[i] += alpha
      lines[j] += alpha
      sumX += alpha * i
      total += alpha
    }
  // (nothing, or opaque all over)
  if (total < 1 || total > w * h * 0.9) return undefined
  const range = (sums: Float64Array, low: number, high: number) => {
    let acc = 0
    let from = 0
    while (from < sums.length - 1 && acc + sums[from] < total * low)
      acc += sums[from++]
    acc = 0
    let to = sums.length - 1
    while (to > from && acc + sums[to] < total * high) acc += sums[to--]
    return [from / sums.length, (to + 1) / sums.length] as const
  }
  const [x0, x1] = range(cols, 0.1, 0.1)
  const [y0, y1] = range(lines, 0.02, 0.06)
  return {
    x0,
    x1,
    y0,
    y1,
    cx: sumX / total / w,
    cutTop: lines[0] > w * 0.01,
    cutFoot: lines[h - 1] > w * 0.01,
  }
}

/** A member's art, its edges faded: `left` is where the figures end */
function drawArt(
  ctx: CanvasRenderingContext2D,
  splash: HTMLImageElement,
  faceAt: readonly [number, number] | undefined,
  left: number,
  H: number,
  scale: number
) {
  const art = offscreen(Math.round(W * scale), Math.round(H * scale))
  const a = art.getContext('2d')
  if (!a) return
  a.scale(scale, scale)
  a.imageSmoothingQuality = 'high'
  const width = W - left
  const ratio = splash.naturalWidth / splash.naturalHeight
  // (at most 1.3 times its own pixels: sharp)
  const sharp = (splash.naturalHeight * 1.3) / scale
  const subject = subjectOf(splash)
  const box = subject ?? { x0: 0, x1: 1, y0: 0, y1: 1, cx: 0.5 }
  // (very wide art would be a small band beside a long list: it leaves on the right instead)
  const dh = Math.min(
    sharp,
    Math.max(
      (width * (subject ? 1.75 : 1.25)) / ((box.x1 - box.x0) * ratio),
      subject ? H * 0.62 : 0
    ),
    (H * 0.98) / (box.y1 - box.y0)
  )
  const dw = dh * ratio
  const x = left + width * 0.54 - (faceAt?.[0] ?? box.cx) * dw
  const faceY = faceAt?.[1] ?? 0.3
  // (room over the head, on a short list too)
  const y = Math.max(
    H * 0.5 - ((box.y0 + box.y1) / 2) * dh,
    H * 0.22 - faceY * dh
  )
  a.drawImage(splash, x, y, dw, dh)

  // (destination-in clears what a fill does not cover: each paints the whole picture)
  a.globalCompositeOperation = 'destination-in'
  const fade = (x0: number, y0: number, x1: number, y1: number) => {
    const g = a.createLinearGradient(x0, y0, x1, y1)
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      g.addColorStop(t, `rgba(0, 0, 0, ${t * t * (3 - 2 * t)})`)
    a.fillStyle = g
    a.fillRect(0, 0, W, H)
  }
  fade(left - 70, 0, left + 190, 0)
  // (where the art is cut off inside the picture; done above the head)
  if (y > 1 && subject?.cutTop !== false)
    fade(0, y, 0, y + dh * Math.min(0.2, Math.max(0.05, faceY - 0.1)))
  if (y + dh < H - 1 && subject?.cutFoot !== false)
    fade(0, y + dh, 0, y + dh * 0.7)
  const oval = (cx: number, cy: number, rx: number, ry: number) => {
    a.save()
    a.translate(cx, cy)
    a.scale(1, ry / rx)
    const g = a.createRadialGradient(0, 0, 0, 0, 0, rx)
    g.addColorStop(0.5, 'rgba(0, 0, 0, 1)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    a.fillStyle = g
    a.fillRect(-W * 4, -H * 4, W * 8, H * 8)
    a.restore()
  }
  // (opaque art: tighter, so that no box shows whatever its background)
  if (subject)
    oval(
      x + ((box.x0 + box.x1) / 2) * dw,
      y + ((box.y0 + box.y1) / 2) * dh,
      (box.x1 - box.x0) * dw,
      (box.y1 - box.y0) * dh * 0.82
    )
  else oval(x + dw * 0.54, y + dh * 0.45, dw * 0.5, dh * 0.47)
  ctx.drawImage(art, 0, 0, W, H)
}

/**
 * A comparison to share: options as bars of the team's damage relative to a base one (100%), best
 * first. The 100% is in the member's element colour, and so is what a better option adds past it.
 * The member's splash art stands on the right, clear of the bars and their figures.
 */
export async function renderCompareChart(
  data: CompareChartData,
  /** 1: 1500 px across, the splash art at about its own size (sharp); larger only enlarges it */
  scale = 1
): Promise<HTMLCanvasElement> {
  const { rows, base, dual, size, unmetFrom, rowH, rowTop, bottom } =
    chartLayout(data.rows, data.showsAll)
  const font = loadShareFont()
  const team = data.team ?? []
  const [[faceImg, splash, ...icons], teamFaces] = await Promise.all([
    Promise.all([
      loadImage(data.member.face),
      loadImage(data.member.splash ?? ''),
      ...rows.flatMap((r) => r.icons.map((i) => loadImage(i.src))),
    ]),
    Promise.all(team.map((m) => loadImage(m.face))),
  ])
  await font
  await document.fonts?.ready

  const H = bottom + FOOT_H
  const { canvas, ctx } = page(W, H, scale)
  const element = data.member.elementColor
  const rgb = hexRgb(element)
  const barMax = splash ? BAR_MAX_ART : BAR_MAX
  const artLeft = BAR_X + barMax + 122

  const ground = ctx.createLinearGradient(0, 0, 0, H)
  ground.addColorStop(0, GROUND_TOP)
  ground.addColorStop(1, GROUND_BOTTOM)
  ctx.fillStyle = ground
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(
    W * 0.82,
    H * 0.45,
    0,
    W * 0.82,
    H * 0.45,
    H * 0.62
  )
  glow.addColorStop(0, `rgba(${rgb}, 0.26)`)
  glow.addColorStop(0.55, `rgba(${rgb}, 0.09)`)
  glow.addColorStop(1, `rgba(${rgb}, 0)`)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  if (splash) drawArt(ctx, splash, data.member.splashFace, artLeft, H, scale)
  const foot = ctx.createLinearGradient(0, H - 180, 0, H)
  foot.addColorStop(0, `rgba(${CARD.neutralFoot}, 0)`)
  foot.addColorStop(1, `rgba(${CARD.neutralFoot}, 0.72)`)
  ctx.fillStyle = foot
  ctx.fillRect(0, H - 180, W, 180)

  // ── the head: the face icon is cut at its foot, so it stands on the rule
  if (faceImg) ctx.drawImage(faceImg, M - 2, RULE_Y - FACE, FACE, FACE)
  ctx.fillStyle = HAIRLINE
  ctx.fillRect(M, RULE_Y, BAR_X + barMax - M, 1)
  const titleX = M + FACE + 18
  const titleW = (splash ? artLeft : W - M) - titleX
  ink(ctx, data.title, titleX, 108, {
    size: 54,
    weight: 800,
    tracking: -1,
    color: TEXT,
    maxWidth: titleW,
    minSize: 30,
  })
  ink(ctx, data.subtitle, titleX, 146, {
    size: 24,
    weight: 550,
    color: MUTED,
    maxWidth: titleW,
    minSize: 16,
  })

  if (dual) {
    let x = BAR_X
    for (const [label, color, h] of [
      [data.labels.team ?? '', BAR, 14],
      [data.labels.personal ?? '', element, 8],
    ] as const) {
      rounded(ctx, x, RULE_Y + 36 - h / 2, 36, h, 3)
      ctx.fillStyle = color
      ctx.fill()
      x += 46
      x +=
        ink(ctx, label, x, RULE_Y + 43, {
          size: 19,
          weight: 600,
          color: TEXT,
        }) + 32
    }
  }

  // ── the rows
  const best = Math.max(...rows.map((r) => r.value), 1)
  const baseValue = base?.value || best
  const baseW = (baseValue / best) * barMax
  const bestOwn = Math.max(...rows.map((r) => r.personal ?? 0), 1)
  const baseOwn = base?.personal || bestOwn

  if (unmetFrom < rows.length) {
    const y = rowTop(unmetFrom) - 15
    const w = ink(ctx, data.labels.unmet, BAR_X, y, {
      size: 19,
      weight: 650,
      color: MUTED,
    })
    ctx.fillStyle = HAIRLINE
    ctx.fillRect(BAR_X + w + 16, y - 7, barMax - w - 16, 1)
  }

  let iconIndex = 0
  rows.forEach((row, i) => {
    const cy = rowTop(i) + rowH / 2
    const two = row.icons.length > 1
    row.icons.forEach((_, k) => {
      const img = icons[iconIndex++]
      if (!img) return
      const side = two ? size.pair : size.icon
      const apart = size.pair / LARGE.pair
      const ix = M + ICON - side + (two ? 6 - (1 - k) * 26 * apart : 0)
      const iy = cy - side / 2 + (two ? (k ? 7 : -7) * apart : 0)
      ctx.drawImage(img, ix, iy, side, side)
    })

    const { barH } = size
    const mid = dual ? cy - 14 : cy
    const w = Math.max(barH * 2, (row.value / best) * barMax)
    const outlined = dual && row.base
    const quiet = (row.unmet && !row.base) || outlined
    rounded(ctx, BAR_X, mid - barH / 2, w, barH, [3, 8, 8, 3])
    if (outlined) {
      ctx.fillStyle = pale(0.14)
      ctx.fill()
      ctx.strokeStyle = pale(0.6)
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else if (quiet) {
      ctx.fillStyle = BAR_UNMET
      ctx.fill()
    }
    const fillBar = () => {
      ctx.fillStyle = row.base && !dual ? element : BAR
      ctx.fillRect(BAR_X, mid - barH / 2, w, barH)
      if (dual || row.unmet || w - baseW < 3) return
      ctx.fillStyle = element
      ctx.fillRect(BAR_X + baseW, mid - barH / 2, w - baseW, barH)
    }

    const tag = [
      row.tag,
      row.unmet && unmetFrom === rows.length ? data.labels.unmet : undefined,
    ]
      .filter(Boolean)
      .join(' · ')
    ctx.font = `600 ${size.tag}px ${FONT}`
    const tagW = tag ? ctx.measureText(tag).width + 10 : 0
    ctx.font = `700 ${Math.round(size.name * 0.76)}px ${FONT}`
    const fits = ctx.measureText(row.label).width + tagW <= w - 36
    const name = (color: string) => {
      const nameW = ink(ctx, row.label, BAR_X + 18, mid + size.name * 0.36, {
        size: size.name,
        weight: 700,
        color,
        maxWidth: (fits ? w : barMax) - 36 - tagW,
        minSize: 15,
      })
      ctx.save()
      ctx.globalAlpha = 0.6
      ink(ctx, tag, BAR_X + 28 + nameW, mid + size.name * 0.36, {
        size: size.tag,
        weight: 600,
        color,
      })
      ctx.restore()
      return nameW + tagW
    }
    // a name longer than its bar runs on past it, light on the ground
    const nameEnd = quiet || !fits ? BAR_X + 18 + name(TEXT) : 0
    if (!quiet) {
      ctx.save()
      rounded(ctx, BAR_X, mid - barH / 2, w, barH, [3, 8, 8, 3])
      ctx.clip()
      fillBar()
      name(BAR_TEXT)
      ctx.restore()
    }
    figure(
      ctx,
      row.value / baseValue,
      dual || row.base ? 0 : 1,
      Math.max(BAR_X + w, fits ? 0 : nameEnd) + 14,
      mid + (dual ? 10 : Math.round(size.figure * 0.345)),
      size.figure,
      row.unmet ? MUTED : TEXT,
      data.labels.decimal
    )

    if (dual && row.personal !== undefined) {
      const ownW = Math.max(24, (row.personal / bestOwn) * barMax)
      const oy = mid + barH / 2 + 5
      rounded(ctx, BAR_X, oy, ownW, 16, [3, 6, 6, 3])
      ctx.fillStyle = element
      ctx.fill()
      figure(
        ctx,
        row.personal / baseOwn,
        0,
        BAR_X + ownW + 14,
        oy + 15,
        19,
        element,
        data.labels.decimal
      )
    }
  })

  // ── the foot: the team, by face and constellation; the site
  const fmid = bottom + 58
  const SMALL = 42
  let fx = M
  ctx.save()
  ctx.shadowColor = SHADOW
  ctx.shadowBlur = 10
  team.forEach((m, k) => {
    face(ctx, teamFaces[k], fx, fmid - SMALL / 2, SMALL, m.elementColor)
    fx += SMALL + 10
    fx +=
      ink(ctx, m.label, fx, fmid + 7, {
        size: 20,
        weight: 650,
        color: TEXT,
        maxWidth: 220,
        minSize: 13,
      }) + 26
  })
  if (!team.length)
    ink(ctx, data.footer, M, fmid + 7, {
      size: 20,
      weight: 650,
      color: TEXT,
      maxWidth: W - 2 * M - 300,
      minSize: 13,
    })
  ink(ctx, data.labels.siteName, W - M, fmid + 6, {
    size: 15,
    weight: 500,
    color: pale(0.7),
    align: 'right',
  })
  ctx.restore()
  if (data.beta) betaMark(ctx, W, H, data.beta, BETA_GRAY)
  return canvas
}
