import { drawVersionsDetails, teamSeconds } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import { investment, pct, setIcons, type VersionsPictureModel } from './model'
import { across, drawFoot, drawPlate, drawTitle } from './parts'

const M = 36
const ROW = 96
const GAP = 8
const FACE = 72
const MEMBER = 132
/** A column of rows, and between two of them */
const COLUMN = 1208
const GUTTER = 20

const columns = (n: number) => across(n, COLUMN + GUTTER, ROW + GAP, 1)
const rankingWidth = (n: number) =>
  2 * M + columns(n) * (COLUMN + GUTTER) - GUTTER

/**
 * A row a team, its bar as long as its DPS: who is in it with what, at a glance. Many go on in the
 * next column.
 */
function drawVersionsRanking(k: ShareKit, s: VersionsPictureModel): number {
  const { p } = k
  const n = s.teams.length
  const w = rankingWidth(n) - 2 * M
  const rows = Math.ceil(n / columns(n))
  let top = 30
  top += drawTitle(k, s.title, M, top, w)
  const most = Math.max(...s.teams.map((t) => t.members.length))
  const rankW = s.ranked ? 56 : 14
  const barW = COLUMN - 22 - rankW - most * MEMBER - 18
  s.teams.forEach((team, i) => {
    const left = M + Math.floor(i / rows) * (COLUMN + GUTTER)
    const barX = left + rankW + most * MEMBER + 18
    const y = top + (i % rows) * (ROW + GAP)
    const cy = y + ROW / 2
    k.box(left, y, COLUMN, ROW, 12, p.panel)
    if (s.ranked)
      k.text(`${i + 1}`, left + rankW / 2 + 2, k.middle(cy, 28), {
        size: 28,
        min: 20,
        max: 46,
        weight: 800,
        align: 'center',
        color: i ? p.muted : p.text,
      })
    team.members.forEach((m, j) => {
      const x = left + rankW + j * MEMBER
      k.avatar(m.face, m.hue, x, cy - FACE / 2, FACE, 12)
      drawPlate(
        k,
        investment(m),
        m.constellation,
        x + 3,
        cy + FACE / 2 - 23,
        14
      )
      k.icon(m.weapon.icon, x + FACE + 5, cy - 37, 37)
      k.icons(setIcons(m), x + FACE + 5, cy + 1, 37)
    })
    const base = cy + 4
    const fw = k.text(team.dps, barX, base, {
      size: 32,
      weight: 800,
      tracking: -0.8,
    })
    k.text(s.labels.dps, barX + fw + 7, base, {
      size: 16,
      weight: 700,
      color: p.muted,
    })
    const share = { size: 21, weight: 700, align: 'right' } as const
    const rw = k.text(pct(team.ratio), barX + barW, base, {
      ...share,
      color: team.ratio >= 0.9995 ? p.text : p.muted,
    })
    // juanlab: con il danno per rotazione
    if (teamSeconds(s, team))
      k.text(teamSeconds(s, team) ?? '', barX + barW - rw - 18, base, {
        size: 17,
        weight: 550,
        align: 'right',
        color: p.muted,
      })
    k.bar(barX, cy + 18, barW, 12, team.ratio, p.accent)
  })
  let y = top + rows * (ROW + GAP) + 12
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 24
}

export const versionsRankingLayout: ShareLayout<VersionsPictureModel> = {
  width: (s) => rankingWidth(s.teams.length),
  draw: drawVersionsRanking,
}
