import { drawVersionsDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import { investment, pct, type VersionsPictureModel } from './model'
import { across, drawFoot, drawPlate, drawTitle } from './parts'

const M = 28
const GAP = 10
/** A row's sizes: up to three teams have a column of large ones, more stand side by side */
const LARGE = {
  w: 760,
  h: 112,
  face: 88,
  plate: 16,
  dps: 40,
  unit: 19,
  pct: 21,
}
const SMALL = { w: 540, h: 84, face: 64, plate: 13, dps: 29, unit: 15, pct: 17 }

const columns = (n: number) =>
  across(n, SMALL.w + GAP, SMALL.h + GAP, n <= 3 ? 1 : 2)
const sizes = (n: number) => (columns(n) === 1 ? LARGE : SMALL)
const compactWidth = (n: number) =>
  2 * M + columns(n) * (sizes(n).w + GAP) - GAP

/** Many teams in little room: faces with their constellations, and each team's DPS */
function drawVersionsCompact(k: ShareKit, s: VersionsPictureModel): number {
  const { p } = k
  const n = s.teams.length
  const cols = columns(n)
  const R = sizes(n)
  const w = compactWidth(n) - 2 * M
  let y = 22
  y += drawTitle(k, s.title, M, y, w, { size: 30, gap: 12 })
  s.teams.forEach((team, i) => {
    const x = M + (i % cols) * (R.w + GAP)
    const top = y + Math.floor(i / cols) * (R.h + GAP)
    const cy = top + R.h / 2
    k.box(x, top, R.w, R.h, 12, p.panel)
    let cx = x + (R.h - R.face) / 2 + 2
    if (s.ranked) {
      k.text(`${i + 1}`, x + 26, k.middle(cy, 23), {
        size: 23,
        weight: 800,
        min: 17,
        max: 40,
        align: 'center',
        color: i ? p.muted : p.text,
      })
      cx = x + 48
    }
    for (const m of team.members) {
      k.avatar(m.face, m.hue, cx, cy - R.face / 2, R.face, 10)
      drawPlate(
        k,
        investment(m),
        m.constellation,
        cx + 3,
        cy + R.face / 2 - Math.round(R.plate * 1.5) - 2,
        R.plate
      )
      cx += R.face + 7
    }
    const right = x + R.w - 18
    const unit = { size: R.unit, weight: 700, color: p.muted } as const
    const uw = k.text(s.labels.dps, right, cy + 2, { ...unit, align: 'right' })
    k.text(team.dps, right - uw - 6, cy + 2, {
      size: R.dps,
      weight: 800,
      tracking: -0.7,
      align: 'right',
    })
    k.text(pct(team.ratio), right, cy + 6 + R.pct * 1.12, {
      size: R.pct,
      weight: 650,
      align: 'right',
      color: p.muted,
    })
  })
  y += Math.ceil(n / cols) * (R.h + GAP) + 6
  y += drawVersionsDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w, 16)
  return y + 18
}

export const versionsCompactLayout: ShareLayout<VersionsPictureModel> = {
  width: (s) => compactWidth(s.teams.length),
  draw: drawVersionsCompact,
}
