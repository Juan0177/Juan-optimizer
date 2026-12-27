import { drawTeamDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  consLine,
  largestShare,
  pct,
  setIcons,
  type TeamPictureModel,
} from './model'
import { drawFoot, drawHead, drawRotations } from './parts'

const M = 30
const GAP = 12
const H = 104
const COL = 250
const compactWidth = (n: number) =>
  2 * M + Math.max(n, 3) * COL + (Math.max(n, 3) - 1) * GAP

/** A slim strip: the team's DPS, a face with its gear's icons a member, the rotation */
function drawCompact(k: ShareKit, s: TeamPictureModel): number {
  const { p } = k
  const n = s.members.length
  const W = compactWidth(n)
  const w = W - 2 * M
  let y = 20
  y +=
    drawHead(
      k,
      {
        title: s.name,
        mode: s.mode,
        line: s.line,
        figure: s.figure,
        unit: s.unit,
      },
      M,
      y,
      w,
      { size: 64, title: 30 }
    ) + 14
  const cw = (w - (n - 1) * GAP) / n
  const largest = largestShare(s)
  s.members.forEach((m, i) => {
    const x = M + i * (cw + GAP)
    k.box(x, y, cw, H, 12, p.panel, () => {
      k.fill(x, y, H, H, k.tint(m.hue, 'portrait'))
      k.face(m.face, x, y, H, H)
      k.fill(x + H, y + H - 7, cw - H, 7, fade0(k))
      k.fill(x + H, y + H - 7, ((cw - H) * m.share) / largest, 7, k.ink(m.hue))
    })
    const tx = x + H + 13
    k.text(pct(m.share), tx, y + 34, { size: 25, weight: 800, tracking: -0.5 })
    k.text(consLine(m), x + cw - 12, y + 34, {
      size: 17,
      weight: 700,
      color: p.muted,
      align: 'right',
    })
    const used = k.icons([m.weapon.icon], tx - 4, y + 45, 46)
    k.icons(setIcons(m), tx + used + 6, y + 45, 46)
    k.text(`R${m.weapon.refinement}`, x + cw - 12, y + 76, {
      size: 16,
      weight: 600,
      color: p.muted,
      align: 'right',
    })
  })
  y += H + 16
  const rotations = drawRotations(k, s.rotations, s.members, M, y, w, 10)
  y += rotations ? rotations + 16 : 0
  y += drawTeamDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w, 16)
  return y + 18
}
const fade0 = (k: ShareKit) =>
  k.p.dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(20, 24, 34, 0.1)'

export const compactLayout: ShareLayout<TeamPictureModel> = {
  width: (s) => compactWidth(s.members.length),
  draw: drawCompact,
}
