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
import { drawMode } from './notes'
import { fade } from './palettes'
import { drawFoot, drawRotations } from './parts'

const ART = 520
const FADE = 150
const ROW = 86
const FIGURE = 104
const TOP = 36
const minHeight = (n: number) => 520 + 40 * Math.min(4, n)
const W = 1280

/** The main damage dealer's art down the left, the team and its figures beside it */
function drawSpotlight(k: ShareKit, s: TeamPictureModel, height = 0): number {
  const { p } = k
  const x = ART + 16
  const w = W - 36 - x
  const main = s.members.reduce((a, m) => (m.share > a.share ? m : a))
  if (height) {
    k.fill(0, 0, ART, height, k.tint(main.hue, 'portrait'))
    if (main.splash)
      k.art(main.splash, main.splashFace, 0, 0, ART, height, {
        at: [0.48, 0.27],
        zoom: 1.02,
      })
    else k.face(main.face, 0, height - ART, ART, ART)
    const g = k.ctx.createLinearGradient(ART - FADE, 0, ART, 0)
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      g.addColorStop(t, fade(p.page, t * t * (3 - 2 * t)))
    k.ctx.fillStyle = g
    k.ctx.fillRect(ART - FADE, 0, FADE + 1, height)
  }

  const figures = (top: number) => {
    let y = top
    const title = { size: 34, min: 22, weight: 780, lines: 2 } as const
    const fitted = k.fit(s.name, w, title)
    const titleH = fitted.lines.length * fitted.size * 1.22
    if (s.name) {
      k.block(s.name, x, y, w, titleH, { ...title, size: fitted.size })
      y += titleH + 4
    }
    const base = y + FIGURE * 0.86
    const fw = k.text(s.figure, x - 4, base, {
      size: FIGURE,
      weight: 820,
      tracking: -FIGURE * 0.035,
    })
    k.text(s.unit, x + fw + 10, base, {
      size: 36,
      weight: 700,
      color: p.muted,
    })
    const under = drawMode(k, s.mode, s.line, x, base + 26, w)
    y = base + 28 + (under && under + 9)
    for (const m of s.members) {
      drawMember(k, s, m, x, y, w)
      y += ROW
    }
    k.rule(x, y, w)
    y += 18
    const rotations = drawRotations(k, s.rotations, s.members, x, y, w, 10)
    y = rotations ? y + rotations : y - 18
    // juanlab: la vista Dettagliata sotto la rotazione
    const details = drawTeamDetails(k, s, x, y + 22, w)
    if (details) y += details + 4
    return y - top
  }

  // (a small team's figures stand in the middle of the art's height)
  const foot = (y: number) => drawFoot(k, s.foot, s.stamp, s.mark, x, y, w, 16)
  if (!height) {
    const used = figures(TOP) + 22 + foot(0) + 26
    return Math.max(minHeight(s.members.length), TOP + used)
  }
  const measure = k.measured(() => [figures(TOP), foot(0)])
  const footY = height - 26 - measure[1]
  figures(TOP + Math.max(0, (footY - 22 - TOP - measure[0]) / 2))
  foot(footY)
  return height
}

const NAME_W = 168
const SHARE_W = 170

function drawMember(
  k: ShareKit,
  s: TeamPictureModel,
  m: TeamPictureModel['members'][number],
  x: number,
  y: number,
  w: number
) {
  const { p } = k
  k.rule(x, y, w)
  const cy = y + ROW / 2
  k.avatar(m.face, m.hue, x, cy - 33, 66, 12)
  const nx = x + 81
  const name = { size: 22, min: 16, weight: 740, lines: 2 } as const
  const f = k.fit(m.name, NAME_W, name)
  const nh = f.lines.length * f.size * 1.18
  const top = cy - (nh + 23) / 2
  k.block(m.name, nx, top, NAME_W, nh, { ...name, size: f.size })
  k.text(consLine(m), nx, k.middle(top + nh + 12, 17), {
    size: 17,
    weight: 650,
    color: p.muted,
  })
  const gearX = nx + NAME_W + 12
  const gearW = x + w - SHARE_W - 20 - gearX
  const item = {
    size: 17,
    min: 13,
    near: 14,
    weight: 600,
    lines: 2,
    icon: 34,
    gap: 8,
  } as const
  k.item(weaponName(m), [m.weapon.icon], gearX, cy - 38, gearW, 37, {
    ...item,
    tail: refinement(m),
  })
  k.item(setsName(m), setIcons(m), gearX, cy + 1, gearW, 37, item)
  const sx = x + w - SHARE_W
  k.text(pct(m.share), sx, cy + 3, {
    size: 25,
    weight: 800,
    tracking: -0.5,
  })
  const er = { size: 17, weight: 650, align: 'right' } as const
  const erW = k.text(m.er, x + w, cy + 3, er)
  k.text(s.labels.er, x + w - erW - 5, cy + 3, {
    ...er,
    weight: 550,
    color: p.muted,
  })
  k.bar(sx, cy + 14, SHARE_W, 8, m.share / largestShare(s), k.ink(m.hue))
}

export const spotlightLayout: ShareLayout<TeamPictureModel> = {
  art: 'main',
  width: () => W,
  draw: drawSpotlight,
}
