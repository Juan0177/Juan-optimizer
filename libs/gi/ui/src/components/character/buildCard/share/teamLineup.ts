import { drawTeamDetails } from './details' // juanlab: vista Dettagliata
import type { ShareKit, ShareLayout } from './kit'
import {
  consLine,
  largestShare,
  pct,
  refinement,
  setIcons,
  setsName,
  type TeamPictureModel,
  weaponName,
} from './model'
import { drawFoot, drawHead, drawRotations } from './parts'

const M = 36
const GAP = 10
const H = 440
const lineupWidth = (n: number) => (n >= 4 ? 1280 : n === 3 ? 1180 : 1080)

/** The team's art side by side, each member's figures and gear over the foot of its own */
function drawLineup(k: ShareKit, s: TeamPictureModel): number {
  const n = s.members.length
  const W = lineupWidth(n)
  const w = W - 2 * M
  let y = 28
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
      w
    ) + 18
  const largest = largestShare(s)
  const cw = (w - (n - 1) * GAP) / n
  const white = '#ffffff'
  s.members.forEach((m, i) => {
    const x = M + i * (cw + GAP)
    const inner = cw - 36
    const left = x + 18
    k.box(x, y, cw, H, 14, k.tint(m.hue, 'portrait'), () => {
      if (m.splash)
        k.art(m.splash, m.splashFace, x, y, cw, H, {
          at: [0.5, 0.26],
          zoom: 1.5,
        })
      else k.face(m.face, x, y, cw, H * 0.62)
      k.scrim(x, y, cw, H, 0.3, 0.95)
      k.fill(x, y + H - 8, cw, 8, 'rgba(255, 255, 255, 0.22)')
      k.fill(x, y + H - 8, (cw * m.share) / largest, 8, m.hue)
    })
    let foot = y + H - 24
    const item = {
      size: 17,
      min: 13,
      weight: 600,
      lines: 2,
      icon: 40,
      color: white,
    } as const
    foot -= 44
    k.item(setsName(m), setIcons(m), left - 4, foot, inner + 4, 44, item)
    foot -= 48
    k.item(weaponName(m), [m.weapon.icon], left - 4, foot, inner + 4, 44, {
      ...item,
      tail: refinement(m),
      tailColor: 'rgba(255, 255, 255, 0.72)',
    })
    foot -= 14
    const quiet = 'rgba(255, 255, 255, 0.78)'
    k.text(m.damage, left, foot, { size: 17, weight: 600, color: quiet })
    k.text(`${s.labels.er} ${m.er}`, x + cw - 18, foot, {
      size: 17,
      weight: 600,
      color: quiet,
      align: 'right',
    })
    foot -= 28
    k.text(pct(m.share), left, foot, {
      size: 40,
      weight: 800,
      tracking: -1.2,
      color: white,
    })
    if (m.field)
      k.text(`${s.labels.field} ${m.field}`, x + cw - 18, foot, {
        size: 17,
        weight: 600,
        color: quiet,
        align: 'right',
      })
    foot -= 44
    const cons = { size: 20, weight: 700, color: quiet } as const
    const consW = k.width(consLine(m), cons)
    k.text(consLine(m), x + cw - 18, foot, { ...cons, align: 'right' })
    k.text(m.name, left, foot, {
      size: 25,
      min: 17,
      weight: 760,
      color: white,
      max: inner - consW - 12,
    })
  })
  y += H + 20
  const rotations = drawRotations(k, s.rotations, s.members, M, y, w)
  y += rotations ? rotations + 20 : 0
  y += drawTeamDetails(k, s, M, y, w) // juanlab
  y += drawFoot(k, s.foot, s.stamp, s.mark, M, y, w)
  return y + 24
}

export const lineupLayout: ShareLayout<TeamPictureModel> = {
  art: 'all',
  width: (s) => lineupWidth(s.members.length),
  draw: drawLineup,
}
