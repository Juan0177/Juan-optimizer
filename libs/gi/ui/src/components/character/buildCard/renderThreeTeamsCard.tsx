// juanlab: three teams for Stygian Onslaught, the picture to share: a boss with its team and its time
// in each row, then what they were chosen from
import type { KqmSheetThemeId } from './kqmSheetThemes'
import { roundRect } from './renderBuildCard'
import type { TeamsCardFoot, TeamsCardMember } from './teamsCardKit'
import {
  loadTeamsCard,
  TEAMS_CARD_M as M,
  memberUrls,
  teamsCardKit,
  teamsCardLook,
  TEAMS_CARD_W as W,
} from './teamsCardKit'

export type ThreeTeamsCardRow = {
  boss: { name: string; stage: string; icon?: string }
  /** `m:ss`; absent: no team for it */
  time?: string
  /** whether it is soon enough */
  verdict?: string
  late: boolean
  /** its time is only HP ÷ DPS: the label that says so */
  signal?: string
  /** what else to know of the team, or why there is none */
  note: string
  /** who bursts less often, for want of Energy */
  skipped?: string
  warning?: string
  members: TeamsCardMember[]
}

/** Everything the picture shows, as plain text and URLs */
export type ThreeTeamsCardData = TeamsCardFoot & {
  title: string
  subtitle: string
  /** the sum of the times, when every boss has one */
  total?: { label: string; time: string }
  /** in the season's order */
  rows: ThreeTeamsCardRow[]
}

export const THREE_TEAMS_CARD_WIDTH = W
/** The usual proportions, for the placeholder */
export const THREE_TEAMS_CARD_HEIGHT = 1560

const INNER = W - 2 * M
const ROWS_Y = M + 116
const ROW_H = 312
const EMPTY_H = 116
const ROW_GAP = 16
const PAD = 16
const FIGURES = 330
const PANEL_GAP = 12

/** A boss's name on one line where it fits, else on the two most even ones */
function nameLines(
  ctx: CanvasRenderingContext2D,
  name: string,
  font: string,
  maxWidth: number
): string[] {
  ctx.font = `700 21px ${font}`
  const width = (value: string) => ctx.measureText(value).width
  const words = name.split(' ')
  if (width(name) <= maxWidth || words.length < 2) return [name]
  const pairs = words
    .slice(1)
    .map((_, i) => [
      words.slice(0, i + 1).join(' '),
      words.slice(i + 1).join(' '),
    ])
  const widest = (pair: string[]) => Math.max(...pair.map(width))
  return pairs.reduce((a, b) => (widest(b) < widest(a) ? b : a))
}

export async function renderThreeTeamsCard(
  data: ThreeTeamsCardData,
  theme: KqmSheetThemeId = 'paper',
  scale = 2
): Promise<HTMLCanvasElement> {
  const members = data.rows.flatMap((row) => row.members)
  const images = await loadTeamsCard(
    [...members, ...data.considered],
    [
      ...data.rows.map((row) => row.boss.icon),
      ...members.map((m) => m.splash),
      ...memberUrls(members),
    ]
  )
  const look = teamsCardLook(theme)
  const heights = data.rows.map((r) => (r.members.length ? ROW_H : EMPTY_H))
  const above = heights.reduce((y, h) => y + h + ROW_GAP, ROWS_Y) + 22
  const kit = teamsCardKit(look, images, data, above, scale)
  const { ctx, write } = kit
  kit.title(data.title, data.subtitle)
  if (data.total) {
    const right = M + INNER
    const w = write(data.total.time, right, M + 44, {
      size: 50,
      weight: 800,
      align: 'right',
    })
    write(data.total.label, right - w - 14, M + 44, {
      size: 20,
      weight: 600,
      color: look.muted,
      align: 'right',
    })
  }

  let y = ROWS_Y
  data.rows.forEach((row, i) => {
    const h = heights[i]!
    const empty = !row.members.length
    kit.panel(M, y, INNER, h)
    // ── the boss
    const x = M + 22
    const icon = images.of(row.boss.icon)
    const size = 76
    const top = y + 20
    ctx.save()
    roundRect(ctx, x, top, size, size, look.radius(14))
    ctx.clip()
    ctx.fillStyle = look.head
    ctx.fillRect(x, top, size, size)
    if (icon) ctx.drawImage(icon, x, top, size, size)
    ctx.restore()
    const nameX = x + size + 14
    // (without a team the name has the whole line)
    const nameW = (empty ? INNER - 44 : FIGURES - 16) - size - 14
    const lines = nameLines(ctx, row.boss.name, look.titleFont, nameW)
    // (the name and its stage in the middle of the icon's height)
    let line =
      top + (size - lines.length * 25 - (row.boss.stage ? 20 : 0)) / 2 + 20
    for (const name of lines) {
      write(name, nameX, line, {
        title: true,
        size: 21,
        minSize: 15,
        weight: 700,
        maxWidth: nameW,
      })
      line += 25
    }
    if (row.boss.stage)
      write(row.boss.stage, nameX, line - 3, {
        size: 15,
        minSize: 12,
        color: look.muted,
        maxWidth: nameW,
      })
    if (empty) {
      write(row.note, M + INNER - 22, top + 46, {
        size: 18,
        minSize: 13,
        color: look.muted,
        align: 'right',
        maxWidth: INNER / 2,
      })
      y += h + ROW_GAP
      return
    }
    // ── its time
    const maxWidth = FIGURES - 16
    const timeW = write(row.time ?? '—', x, y + 172, { size: 68, weight: 800 })
    if (row.signal) {
      const signal = row.signal
      ctx.font = `700 15px ${look.font}`
      const w = ctx.measureText(signal).width + 20
      roundRect(ctx, x + timeW + 14, y + 134, w, 30, look.radius(8))
      ctx.lineWidth = 1.5
      ctx.strokeStyle = look.accent
      ctx.stroke()
      write(signal, x + timeW + 24, y + 154, {
        size: 15,
        weight: 700,
        color: look.accent,
      })
    }
    if (row.verdict)
      write(row.verdict, x, y + 206, {
        size: 19,
        weight: 700,
        color: row.late ? look.accent : look.text,
        maxWidth,
      })
    write(row.note, x, y + 236, {
      size: 16,
      minSize: 12,
      color: look.muted,
      maxWidth,
    })
    if (row.skipped)
      write(row.skipped, x, y + 264, {
        size: 15,
        minSize: 11,
        color: look.muted,
        maxWidth,
      })
    if (row.warning)
      write(row.warning, x, y + (row.skipped ? 290 : 264), {
        size: 15,
        minSize: 11,
        color: look.accent,
        maxWidth,
      })
    // ── its team
    const n = row.members.length
    const from = x + FIGURES
    const w = (M + INNER - PAD - from - (n - 1) * PANEL_GAP) / n
    row.members.forEach((m, k) =>
      kit.memberPanel(
        m,
        from + k * (w + PANEL_GAP),
        y + PAD,
        w,
        h - 2 * PAD,
        true
      )
    )
    y += h + ROW_GAP
  })

  kit.drawFoot()
  return kit.canvas
}
