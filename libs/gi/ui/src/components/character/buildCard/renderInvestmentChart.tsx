import { hexRgb } from './renderBuildCard'
import {
  BAR,
  BAR_TEXT,
  BAR_UNMET,
  BETA_GRAY,
  betaMark,
  FONT,
  face,
  figure,
  GROUND_BOTTOM,
  GROUND_TOP,
  ink,
  loadImage,
  loadShareFont,
  MUTED,
  page,
  pale,
  rounded,
  TEXT,
} from './shareStyle'

/** A cost's best constellations (and signature weapon refinements) for the team, and the team's DPS with them */
export type InvestmentRow = {
  cost: number
  /** each member's constellation (in `members`' order) */
  cons: number[]
  /** each member's signature weapon refinement, 0 without it (in `members`' order) */
  sig?: number[]
  /** the team's DPS (any unit: percentages are of the first row's) */
  value: number
  /** in the bar: the DPS itself, formatted ("61.2K") */
  detail?: string
  /** Diagnostic row when no evaluated option meets every requirement. */
  unmet?: boolean
}

/** Everything the constellation investment chart shows */
export type InvestmentChartData = {
  title: string
  subtitle: string
  members: { face: string; elementColor: string; name: string }[]
  /** from cost 0 (the run's constellations: the 100%) up */
  rows: InvestmentRow[]
  /** it shows unreleased content: this name over the whole chart; absent: none */
  beta?: string
  labels: {
    cost: string
    dps: string
    /** at the foot, on the left: what a cost is */
    note: string
    siteName: string
  }
}

export const INVESTMENT_CHART_WIDTH = 1500

const M = 56
const COST_W = 76
const COL_W = 118
const ROW_H = 60
const BAR_H = 40
const FACE = 84

/**
 * The team's constellations, as an investment: for each cost (one constellation of any member),
 * the team's best constellations and its DPS with them. Read across a row: the cost, each
 * member's constellation (the raised ones in a pill of its element), the team's DPS bar and its
 * percentage of the run's. Each member's element glows over its column.
 */
export async function renderInvestmentChart(
  data: InvestmentChartData,
  scale = 1
): Promise<HTMLCanvasElement> {
  const font = loadShareFont()
  const faces = await Promise.all(data.members.map((m) => loadImage(m.face)))
  await font
  await document.fonts?.ready

  const W = INVESTMENT_CHART_WIDTH
  const n = data.members.length
  const colX = (j: number) => M + COST_W + j * COL_W + COL_W / 2
  const BAR_X = M + COST_W + n * COL_W + 34
  const BAR_MAX = W - M - 118 - BAR_X
  const top = 352
  const FOOT_H = 64
  const H = top + data.rows.length * ROW_H + 26 + FOOT_H + 20
  const { canvas, ctx } = page(W, H, scale)
  const ground = ctx.createLinearGradient(0, 0, 0, H)
  ground.addColorStop(0, GROUND_TOP)
  ground.addColorStop(1, GROUND_BOTTOM)
  ctx.fillStyle = ground
  ctx.fillRect(0, 0, W, H)
  data.members.forEach((m, j) => {
    const rgb = hexRgb(m.elementColor)
    const glow = ctx.createRadialGradient(colX(j), 238, 0, colX(j), 238, 120)
    glow.addColorStop(0, `rgba(${rgb}, 0.24)`)
    glow.addColorStop(0.55, `rgba(${rgb}, 0.09)`)
    glow.addColorStop(1, `rgba(${rgb}, 0)`)
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)
  })

  // ── the title, what it measures
  ink(ctx, data.title, W / 2, 98, {
    size: 54,
    weight: 800,
    tracking: -1,
    color: TEXT,
    align: 'center',
    maxWidth: W - 2 * M,
    minSize: 30,
  })
  ink(ctx, data.subtitle, W / 2, 138, {
    size: 24,
    weight: 550,
    color: MUTED,
    align: 'center',
    maxWidth: W - 2 * M,
    minSize: 16,
  })

  // ── the columns' heads: each member's face and name; the cost's, the DPS's
  data.members.forEach((m, j) => {
    face(ctx, faces[j], colX(j) - FACE / 2, 196, FACE, m.elementColor)
    ctx.font = `700 18px ${FONT}`
    const space = m.name.lastIndexOf(' ')
    const lines =
      space > 0 && ctx.measureText(m.name).width > COL_W - 10
        ? [m.name.slice(0, space), m.name.slice(space + 1)]
        : [m.name]
    lines.forEach((line, k) =>
      ink(ctx, line, colX(j), lines.length > 1 ? 304 + k * 20 : 312, {
        size: 18,
        weight: 700,
        color: TEXT,
        align: 'center',
        maxWidth: COL_W - 10,
        minSize: 12,
      })
    )
  })
  const head = (text: string, x: number, align: CanvasTextAlign) =>
    ink(ctx, text, x, 312, {
      size: 16,
      weight: 650,
      color: MUTED,
      align,
      tracking: 0.3,
    })
  head(data.labels.cost, M + COST_W / 2 - 6, 'center')
  head(data.labels.dps, BAR_X, 'left')

  // ── the rows: banded, so a row reads across
  const best = Math.max(...data.rows.map((r) => r.value), 1)
  const baseValue = data.rows[0]?.value || best
  const baseCons = data.rows[0]?.cons ?? []
  const baseSig = data.rows[0]?.sig ?? []
  data.rows.forEach((row, i) => {
    const y = top + i * ROW_H
    const cy = y + ROW_H / 2
    if (i % 2 === 0) {
      rounded(ctx, M - 16, y + 3, W - 2 * M + 32, ROW_H - 6, 14)
      ctx.fillStyle = pale(0.035)
      ctx.fill()
    }
    // the cost
    ink(ctx, `${row.cost}`, M + COST_W / 2 - 6, cy + 10, {
      size: 28,
      weight: 750,
      color: i ? TEXT : MUTED,
      align: 'center',
    })
    // each member's constellation (and signature refinement): upgraded ones in an element pill
    row.cons.forEach((c, j) => {
      const ref = row.sig?.[j] ?? 0
      const raised = c > (baseCons[j] ?? 0) || ref > (baseSig[j] ?? 0)
      const x = colX(j)
      const pillW = ref ? 88 : 68
      if (raised) {
        const rgb = hexRgb(data.members[j]?.elementColor ?? BAR)
        rounded(ctx, x - pillW / 2, cy - 18, pillW, 36, 18)
        ctx.fillStyle = `rgba(${rgb}, 0.2)`
        ctx.fill()
        ctx.strokeStyle = `rgba(${rgb}, 0.7)`
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
      ink(ctx, ref ? `C${c}R${ref}` : `C${c}`, x, cy + (ref ? 8 : 9), {
        size: ref ? 21 : raised ? 25 : 22,
        weight: raised ? 800 : 650,
        color: raised ? TEXT : pale(0.45),
        align: 'center',
      })
    })
    // the team's DPS: a bar (the run's an outline), its figure in it, its percentage after
    const w = Math.max(BAR_H * 2.5, (row.value / best) * BAR_MAX)
    const outline = !i && !row.unmet
    rounded(ctx, BAR_X, cy - BAR_H / 2, w, BAR_H, [3, 8, 8, 3])
    ctx.fillStyle = row.unmet ? BAR_UNMET : outline ? pale(0.14) : BAR
    ctx.fill()
    if (outline) {
      ctx.strokeStyle = pale(0.6)
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    if (row.detail)
      ink(ctx, row.detail, BAR_X + 16, cy + 8, {
        size: 21,
        weight: 700,
        color: outline || row.unmet ? TEXT : BAR_TEXT,
        maxWidth: w - 28,
        minSize: 13,
      })
    figure(
      ctx,
      row.value / baseValue,
      0,
      BAR_X + w + 14,
      cy + 10,
      28,
      row.unmet ? MUTED : TEXT
    )
  })

  // ── the foot: what a cost is; the site
  const fmid = top + data.rows.length * ROW_H + 26 + FOOT_H / 2
  ink(ctx, data.labels.note, M, fmid + 7, {
    size: 19,
    weight: 600,
    color: pale(0.82),
    maxWidth: W - 2 * M - 360,
    minSize: 13,
  })
  ink(ctx, data.labels.siteName, W - M, fmid + 6, {
    size: 15,
    weight: 500,
    color: pale(0.7),
    align: 'right',
  })
  if (data.beta) betaMark(ctx, W, H, data.beta, BETA_GRAY)
  return canvas
}
