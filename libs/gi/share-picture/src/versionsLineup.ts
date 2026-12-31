import { drawVersionsDetails, teamSeconds } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import { investment, pct, setIcons, type VersionsPictureModel } from './model'
import { across, cellX, drawFoot, drawPlate, drawTitle } from './parts'

const M = 32
const GAP = 16
const CELL = 600
const ART = 216
const BAND = 70

const columns = (n: number) =>
  across(n, CELL + GAP, ART + BAND + GAP, n <= 1 ? 1 : n <= 6 ? 2 : 3)
const lineupWidth = (n: number) =>
  2 * M + columns(n) * CELL + (columns(n) - 1) * GAP + (n <= 1 ? 200 : 0)

/** The teams' art, a strip each, over its DPS */
function drawVersionsLineup(k: ShareKit, s: VersionsPictureModel): number {
  const { p } = k
  const n = s.teams.length
  const cols = columns(n)
  const w = lineupWidth(n) - 2 * M
  const cw = (w - (cols - 1) * GAP) / cols
  let y = 28
  y += drawTitle(k, s.title, M, y, w)
  s.teams.forEach((team, i) => {
    const x = M + cellX(i, n, cols, cw + GAP)
    const top = y + Math.floor(i / cols) * (ART + BAND + GAP)
    const slice = cw / team.members.length
    k.box(x, top, cw, ART + BAND, 14, p.panel, () => {
      team.members.forEach((m, j) => {
        const sx = x + j * slice
        k.fill(sx, top, slice + 1, ART, k.tint(m.hue, 'portrait'))
        if (m.splash)
          k.art(m.splash, m.splashFace, sx, top, slice, ART, {
            at: [0.5, 0.36],
            zoom: 2.15,
          })
        else k.face(m.face, sx, top, slice, ART * 0.72)
        k.scrim(sx, top, slice, ART, 0.55, 0.88)
        if (j) k.fill(sx - 1, top, 2, ART, p.panel)
      })
    })
    team.members.forEach((m, j) => {
      const sx = x + j * slice
      const foot = top + ART - 10
      drawPlate(k, investment(m), m.constellation, sx + 9, foot - 27, 16)
      k.icons(setIcons(m), sx + slice - 45, foot - 37, 37)
      k.icon(m.weapon.icon, sx + slice - 82, foot - 37, 37)
    })
    const cy = top + ART + BAND / 2
    let cx = x + 18
    if (s.ranked)
      cx +=
        k.text(`${i + 1}`, cx, k.middle(cy, 25), {
          size: 25,
          weight: 800,
          color: i ? p.muted : p.text,
        }) + 18
    const fw = k.text(team.dps, cx, k.middle(cy, 36), {
      size: 36,
      weight: 800,
      tracking: -1,
    })
    k.text(s.labels.dps, cx + fw + 7, k.middle(cy, 36), {
      size: 17,
      weight: 700,
      color: p.muted,
    })
    const right = x + cw - 18
    const pw = k.text(pct(team.ratio), right, k.middle(cy, 24), {
      size: 22,
      weight: 750,
      align: 'right',
    })
    // juanlab: con il danno per rotazione
    if (teamSeconds(s, team))
      k.text(teamSeconds(s, team) ?? '', right - pw - 16, k.middle(cy, 24), {
        size: 17,
        weight: 550,
        align: 'right',
        color: p.muted,
      })
  })
  y += Math.ceil(n / cols) * (ART + BAND + GAP) + 4
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 24
}

export const versionsLineupLayout: ShareLayout<VersionsPictureModel> = {
  art: 'all',
  // (the smaller the art, the more a pixel of it weighs)
  pixels: (s) => (s.teams.length > 16 ? 3e6 : 3.8e6),
  width: (s) => lineupWidth(s.teams.length),
  draw: drawVersionsLineup,
}
