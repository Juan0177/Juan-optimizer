// juanlab: find the best teams, the picture to share: the teams, then what they were chosen from
import type { KqmSheetThemeId } from './kqmSheetThemes'
import type { TeamsCardFoot, TeamsCardMember } from './teamsCardKit'
import {
  loadTeamsCard,
  TEAMS_CARD_M as M,
  memberUrls,
  teamsCardKit,
  teamsCardLook,
  TEAMS_CARD_W as W,
} from './teamsCardKit'

export type BestTeamsCardTeam = {
  dps: string
  /** its DPS over the first's: how far the line under its row goes */
  share: number
  /** its gap to the first ("−2,7%") */
  gap?: string
  /** its rotation, or what it falls short of */
  note: string
  warning: boolean
  members: TeamsCardMember[]
}

/** Everything the picture shows, as plain text and URLs */
export type BestTeamsCardData = TeamsCardFoot & {
  title: string
  subtitle: string
  /** the best first */
  teams: BestTeamsCardTeam[]
  labels: { dps: string }
}

export const BEST_TEAMS_CARD_WIDTH = W
/** The usual proportions, for the placeholder */
export const BEST_TEAMS_CARD_HEIGHT = 1640

const INNER = W - 2 * M
const HERO_Y = M + 116
const HERO_H = 440
const HERO_FIGURES = 326
const PANEL_GAP = 14
const ROW_H = 124
const ROW_GAP = 12
const ROW_FIGURES = 236

/**
 * The best teams in one picture: the first large, with its members' art; the others in rows, a line
 * under each as long as its DPS; at the foot the filters and every character considered, those of
 * the teams shown ringed.
 */
export async function renderBestTeamsCard(
  data: BestTeamsCardData,
  theme: KqmSheetThemeId = 'paper',
  scale = 2
): Promise<HTMLCanvasElement> {
  const [best, ...others] = data.teams
  const members = data.teams.flatMap((team) => team.members)
  const images = await loadTeamsCard(
    [...members, ...data.considered],
    [...(best?.members ?? []).map((m) => m.splash), ...memberUrls(members)]
  )
  const look = teamsCardLook(theme)
  const rowsY = HERO_Y + HERO_H + 20
  const kit = teamsCardKit(
    look,
    images,
    data,
    rowsY + others.length * (ROW_H + ROW_GAP) + 26,
    scale
  )
  const { ctx, write } = kit
  kit.title(data.title, data.subtitle)

  // ── the first team
  if (best) {
    const maxWidth = HERO_FIGURES - 24
    write('1', M, HERO_Y + 118, {
      title: true,
      size: 150,
      weight: 700,
      color: look.accent,
    })
    write(best.dps, M, HERO_Y + 226, {
      size: 74,
      minSize: 44,
      weight: 800,
      maxWidth,
    })
    write(data.labels.dps, M + 2, HERO_Y + 260, {
      size: 22,
      weight: 700,
      color: look.accent,
    })
    write(best.note, M + 2, HERO_Y + 300, {
      size: 18,
      minSize: 13,
      color: best.warning ? look.accent : look.muted,
      maxWidth,
    })
    const n = Math.max(1, best.members.length)
    const w = (INNER - HERO_FIGURES - (n - 1) * PANEL_GAP) / n
    best.members.forEach((m, i) =>
      kit.memberPanel(
        m,
        M + HERO_FIGURES + i * (w + PANEL_GAP),
        HERO_Y,
        w,
        HERO_H
      )
    )
  }

  // ── the others
  others.forEach((team, i) => {
    const y = rowsY + i * (ROW_H + ROW_GAP)
    kit.panel(M, y, INNER, ROW_H, () => {
      // (the line goes as far as its DPS does against the first's)
      ctx.fillStyle = look.track
      ctx.fillRect(M, y + ROW_H - 4, INNER, 4)
      ctx.fillStyle = look.accent
      const share = Math.min(1, Math.max(0, team.share))
      ctx.fillRect(M, y + ROW_H - 4, INNER * share, 4)
    })
    write(`${i + 2}`, M + 36, y + 78, {
      title: true,
      size: 48,
      weight: 650,
      color: look.muted,
      align: 'center',
    })
    const from = M + 76
    const cell = (INNER - 76 - ROW_FIGURES) / Math.max(1, team.members.length)
    team.members.forEach((m, k) => {
      const x = from + k * cell
      kit.portrait(m, x, y + 20, 80, m.elementColor, 2.5)
      if (m.constellation !== undefined)
        kit.constellationTag(
          m.constellation,
          x + 88,
          y + 82,
          15,
          look.accent,
          'right'
        )
      const tx = x + 96
      write(m.name, tx, y + 38, {
        size: 20,
        minSize: 14,
        weight: 700,
        maxWidth: cell - 106,
      })
      write(m.build, tx, y + 57, {
        size: 13,
        weight: 600,
        color: m.own ? look.text : look.muted,
        maxWidth: cell - 106,
      })
      kit.gear(m, tx - 2, y + 66, 38)
    })
    const right = M + INNER - 22
    const maxWidth = ROW_FIGURES - 30
    write(team.dps, right, y + 52, {
      size: 36,
      minSize: 24,
      weight: 800,
      align: 'right',
      maxWidth,
    })
    write(
      [data.labels.dps, team.gap].filter(Boolean).join('  '),
      right,
      y + 77,
      {
        size: 16,
        weight: 700,
        color: look.accent,
        align: 'right',
      }
    )
    write(team.note, right, y + 101, {
      size: 14,
      minSize: 11,
      color: team.warning ? look.accent : look.muted,
      align: 'right',
      maxWidth,
    })
  })

  kit.drawFoot()
  return kit.canvas
}
