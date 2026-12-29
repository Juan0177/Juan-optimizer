import type { BuildCardData } from './buildCardData'
import {
  elementIconUrl,
  FAINT,
  GOLD,
  HAIRLINE,
  loadImage,
  MUTED,
  NIGHT,
  offscreen,
  PERCENT_KEYS,
  percentIcon,
  RARITY,
  rarityGlow,
  roundRect,
  SERIF,
  seeded,
  statIconUrl,
  TEXT,
  text,
} from './renderBuildCard'
import { artPlace } from './share/kit'
import { betaMark } from './shareStyle'

/** Everything the team builds picture shows: the members' build cards, as plain text and URLs */
export type TeamBuildsData = {
  /** none: '' */
  name: string
  members: BuildCardData[]
  labels: {
    title: string
    siteName: string
    /** for a member whose build is a theorycraft (no artifacts of its own) */
    theorycraft: string
  }
  /** it shows unreleased content: this name ("7.3 beta v5") over the whole picture; absent: none */
  beta?: string
}

export const TEAM_BUILDS_WIDTH = 1600

const MARGIN = 40
const HEADER_H = 92
const ROW_H = 300
const ROW_GAP = 16
const FOOTER_H = 40
const PAD = 20
const ART_W = 250
/** the art fades out over this much of the row past its window */
const ART_FADE = 70
const TEXT_W = 330
const STATS_W = 228
/** between the name's column and the stats' */
const COLUMN_GAP = 24
const TILE_GAP = 10

/** The picture's height for `members` rows (its usual one, for placeholders: four) */
export const teamBuildsHeight = (members = 4) =>
  MARGIN +
  HEADER_H +
  members * ROW_H +
  Math.max(0, members - 1) * ROW_GAP +
  FOOTER_H

/** Where the splash art goes in a row: the face in the window's upper half, the body down from it */
export const teamBuildsArt = (
  splash: { naturalWidth: number; naturalHeight: number },
  face: readonly [number, number] | undefined
) => artPlace(splash, face, ART_W, ROW_H, { at: [0.5, 0.36], zoom: 2.2 })

/**
 * The art in a row's window: the splash art, or the official art filling it, fading out to the
 * right. Drawn off-screen at the picture's scale.
 */
function rowArt(
  member: BuildCardData,
  splash: HTMLImageElement | undefined,
  art: HTMLImageElement | undefined,
  scale: number
) {
  const w = ART_W + ART_FADE
  const off = offscreen(Math.round(w * scale), Math.round(ROW_H * scale))
  const c = off.getContext('2d')
  if (!c) return off
  c.scale(scale, scale)
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  if (splash) {
    const place = teamBuildsArt(splash, member.splashFace)
    c.drawImage(splash, place.x, place.y, place.w, place.h)
  } else if (art) {
    const left = member.artCrop.left * art.naturalWidth
    const top = member.artCrop.top * art.naturalHeight
    const sw = art.naturalWidth - left
    const sh = art.naturalHeight - top
    const zoom = Math.max(w / sw, ROW_H / sh)
    c.drawImage(art, left, top, sw, sh, 0, 0, sw * zoom, sh * zoom)
  }
  c.globalCompositeOperation = 'destination-in'
  const fade = c.createLinearGradient(0, 0, w, 0)
  fade.addColorStop(0, 'rgba(0,0,0,1)')
  fade.addColorStop(ART_W / w, 'rgba(0,0,0,0.9)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = fade
  c.fillRect(0, 0, w, ROW_H)
  c.globalCompositeOperation = 'source-over'
  return off
}

/**
 * A team's current builds in one compact picture, a row per member: its art, name, level,
 * constellation and talents, weapon and sets; its stats; its five artifacts, their main stats and
 * substats colored by rolls. In the build card's look, drawn at `scale`.
 */
export async function renderTeamBuildsCard(
  team: TeamBuildsData,
  scale = 2
): Promise<HTMLCanvasElement> {
  // the icons are rendered with React (flushSync): not while React commits the caller's effect
  await new Promise((resolve) => setTimeout(resolve, 0))
  const members = team.members
  const images = await Promise.all(
    members.map(async (m) => {
      const [splash, weapon, element, ...rest] = await Promise.all([
        loadImage(m.splash ?? ''),
        loadImage(m.weapon?.icon ?? ''),
        loadImage(elementIconUrl(m.element, m.elementColor)),
        ...m.talents.map((t) => loadImage(t.icon)),
        ...m.artifacts.map((a) => loadImage(a?.icon ?? '')),
        ...m.sets.map((s) => loadImage(s.icon)),
      ])
      return {
        splash,
        art: splash ? undefined : await loadImage(m.art),
        weapon,
        element,
        talents: rest.slice(0, 3),
        artifacts: rest.slice(3, 8),
        sets: rest.slice(8),
      }
    })
  )
  const statKeys = new Set(
    members.flatMap((m) => [
      ...m.stats.map((s) => s.key),
      ...m.artifacts.flatMap((a) =>
        a ? [a.main.key, ...a.subs.map((s) => s.key)] : []
      ),
      ...[m.weapon?.main?.key, m.weapon?.sub?.key].filter(
        (k): k is string => !!k
      ),
    ])
  )
  const icons = new Map<string, CanvasImageSource | undefined>()
  await Promise.all(
    [...statKeys].flatMap((key) =>
      (
        [
          ['', TEXT],
          ['|gold', GOLD],
          ['|muted', MUTED],
        ] as const
      ).map(async ([suffix, color]) => {
        const icon = await loadImage(statIconUrl(key, color))
        icons.set(
          `${key}${suffix}`,
          icon && PERCENT_KEYS.has(key) ? percentIcon(icon, color) : icon
        )
      })
    )
  )
  // the system fonts must be ready, or the first draw (and measuring) falls back to another one
  await document.fonts?.ready

  const W = TEAM_BUILDS_WIDTH
  const H = teamBuildsHeight(members.length)
  const canvas = offscreen(W * scale, H * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // ── the night, a few faint stars
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, W, H)
  const rand = seeded(team.name || 'team')
  for (let i = 0; i < 120; i++) {
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H, 0.4 + rand() * 1.1, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(236, 229, 216, ${0.06 + rand() * 0.22})`
    ctx.fill()
  }

  // ── the team's name (without it, what the picture is)
  text(ctx, team.name || team.labels.title, MARGIN, MARGIN + 40, {
    size: 40,
    minSize: 26,
    weight: 600,
    family: SERIF,
    maxWidth: W - 2 * MARGIN - 260,
  })
  if (team.name)
    text(ctx, team.labels.title, W - MARGIN, MARGIN + 36, {
      size: 16,
      weight: 600,
      color: GOLD,
      align: 'right',
    })
  ctx.fillStyle = HAIRLINE
  ctx.fillRect(MARGIN, MARGIN + HEADER_H - 22, W - 2 * MARGIN, 1)

  const RW = W - 2 * MARGIN
  members.forEach((m, r) => {
    const img = images[r]!
    const x0 = MARGIN
    const y0 = MARGIN + HEADER_H + r * (ROW_H + ROW_GAP)
    // the row: a tile with the element's glow behind the art
    ctx.save()
    roundRect(ctx, x0, y0, RW, ROW_H, 20)
    ctx.fillStyle = 'rgba(14, 16, 32, 0.6)'
    ctx.fill()
    ctx.clip()
    const glow = ctx.createRadialGradient(
      x0 + ART_W / 2,
      y0 + ROW_H / 2,
      10,
      x0 + ART_W / 2,
      y0 + ROW_H / 2,
      360
    )
    glow.addColorStop(0, `${m.elementColor}55`)
    glow.addColorStop(1, `${m.elementColor}00`)
    ctx.fillStyle = glow
    ctx.fillRect(x0, y0, RW, ROW_H)
    ctx.drawImage(
      rowArt(m, img.splash, img.art, scale),
      x0,
      y0,
      ART_W + ART_FADE,
      ROW_H
    )
    ctx.restore()
    roundRect(ctx, x0, y0, RW, ROW_H, 20)
    ctx.lineWidth = 1
    ctx.strokeStyle = HAIRLINE
    ctx.stroke()

    // ── name, level, constellation and talents
    const tx = x0 + ART_W + PAD
    text(ctx, m.name, tx, y0 + 50, {
      size: 34,
      minSize: 22,
      weight: 600,
      family: SERIF,
      maxWidth: TEXT_W - 8,
    })
    let mx = tx
    if (img.element) ctx.drawImage(img.element, mx, y0 + 64, 20, 20)
    mx += 28
    mx +=
      text(ctx, `${m.labels.level} ${m.level}`, mx, y0 + 80, {
        size: 15,
        weight: 500,
        color: MUTED,
      }) + 16
    mx +=
      text(ctx, `C${m.constellation}`, mx, y0 + 80, {
        size: 15,
        weight: 700,
        color: GOLD,
      }) + 18
    m.talents.forEach((talent, i) => {
      const icon = img.talents[i]
      if (icon) ctx.drawImage(icon, mx, y0 + 64, 20, 20)
      mx +=
        24 +
        text(ctx, String(talent.level), mx + 24, y0 + 80, {
          size: 15,
          weight: 700,
          color: talent.boosted ? GOLD : TEXT,
        }) +
        10
    })

    // ── the weapon
    const wy = y0 + 104
    if (m.weapon) {
      const w = m.weapon
      rarityGlow(ctx, tx + 28, wy + 28, 36, RARITY[w.rarity] ?? RARITY[1])
      if (img.weapon) ctx.drawImage(img.weapon, tx, wy, 56, 56)
      const nx = tx + 68
      text(ctx, w.name, nx, wy + 20, {
        size: 18,
        minSize: 13,
        weight: 600,
        family: SERIF,
        maxWidth: TEXT_W - 68,
      })
      let lx = nx
      lx +=
        text(ctx, `${m.labels.level} ${w.level}`, lx, wy + 40, {
          size: 13,
          color: MUTED,
        }) + 12
      if (w.refinement)
        text(ctx, `R${w.refinement}`, lx, wy + 40, {
          size: 13,
          weight: 700,
          color: GOLD,
        })
      let sx = nx
      for (const s of [w.main, w.sub]) {
        if (!s) continue
        const icon = icons.get(`${s.key}|muted`)
        if (icon) ctx.drawImage(icon, sx, wy + 46, 14, 14)
        sx +=
          text(ctx, s.value, sx + 18, wy + 59, { size: 14, weight: 700 }) + 36
      }
    } else
      text(ctx, m.labels.emptySlot, tx, wy + 34, { size: 15, color: MUTED })

    // ── the set bonuses
    const sy = y0 + 184
    m.sets.slice(0, 2).forEach((set, i) => {
      const y = sy + i * 40
      const icon = img.sets[i]
      if (icon) ctx.drawImage(icon, tx, y, 34, 34)
      text(ctx, set.pieces, tx + 44, y + 14, {
        size: 11,
        weight: 600,
        color: GOLD,
      })
      text(ctx, set.name, tx + 44, y + 31, {
        size: 15,
        minSize: 11,
        weight: 600,
        maxWidth: TEXT_W - 44,
      })
    })

    // ── the build's Crit Value and Roll Value, at the column's foot
    if (m.artifacts.some((a) => !!a)) {
      let vx = tx
      const vy = y0 + ROW_H - PAD - 2
      for (const [label, value] of [
        [m.labels.cv, m.cv.toFixed(1)],
        [m.labels.rv, `${Math.round(m.rv)}%`],
      ] as const) {
        vx +=
          text(ctx, label, vx, vy, { size: 13, weight: 600, color: FAINT }) + 6
        vx +=
          text(ctx, value, vx, vy, { size: 17, weight: 700, color: GOLD }) + 20
      }
    }

    // ── the stats, over hairlines
    const statsX = tx + TEXT_W + COLUMN_GAP
    const stats = m.stats.slice(0, 10)
    const statH = (ROW_H - 2 * PAD) / Math.max(8, stats.length)
    stats.forEach((s, i) => {
      const y = y0 + PAD + i * statH
      const icon = icons.get(`${s.key}|muted`)
      if (icon) ctx.drawImage(icon, statsX, y + statH / 2 - 8, 16, 16)
      text(ctx, s.label, statsX + 24, y + statH / 2 + 5, {
        size: 13,
        color: MUTED,
        maxWidth: STATS_W - 104,
        minSize: 10,
      })
      text(ctx, s.value, statsX + STATS_W, y + statH / 2 + 6, {
        size: 16,
        weight: 700,
        align: 'right',
      })
      ctx.fillStyle = 'rgba(236, 229, 216, 0.05)'
      ctx.fillRect(statsX, y + statH - 1, STATS_W, 1)
    })

    // ── the five artifacts
    const ax = statsX + STATS_W + 20
    const aw = x0 + RW - PAD - ax
    const ay = y0 + PAD
    const ah = ROW_H - 2 * PAD
    if (!m.artifacts.some((a) => !!a)) {
      roundRect(ctx, ax, ay, aw, ah, 12)
      ctx.fillStyle = 'rgba(14, 16, 32, 0.5)'
      ctx.fill()
      text(ctx, team.labels.theorycraft, ax + aw / 2, ay + ah / 2 + 5, {
        size: 15,
        color: FAINT,
        align: 'center',
        maxWidth: aw - 40,
      })
      return
    }
    const rvCounts = (key: string) =>
      (m.rvKeys as readonly string[]).includes(key)
    const tileW = (aw - 4 * TILE_GAP) / 5
    m.artifacts.forEach((a, i) => {
      const x = ax + i * (tileW + TILE_GAP)
      roundRect(ctx, x, ay, tileW, ah, 12)
      ctx.fillStyle = 'rgba(14, 16, 32, 0.5)'
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = HAIRLINE
      ctx.stroke()
      const cx = x + tileW / 2
      if (!a) {
        text(ctx, m.labels.emptySlot, cx, ay + ah / 2, {
          size: 12,
          color: FAINT,
          align: 'center',
          maxWidth: tileW - 12,
        })
        return
      }
      rarityGlow(ctx, cx, ay + 36, 32, RARITY[a.rarity] ?? RARITY[1])
      const icon = img.artifacts[i]
      if (icon) ctx.drawImage(icon, cx - 28, ay + 8, 56, 56)
      text(ctx, `+${a.level}`, x + tileW - 8, ay + 18, {
        size: 11,
        weight: 700,
        color: MUTED,
        align: 'right',
      })
      // the main stat, centered
      const mainIcon = icons.get(`${a.main.key}|gold`)
      ctx.font = `700 19px ${SERIF}`
      const mainW = ctx.measureText(a.main.value).width + 20
      if (mainIcon) ctx.drawImage(mainIcon, cx - mainW / 2, ay + 76, 15, 15)
      text(ctx, a.main.value, cx - mainW / 2 + 20, ay + 90, {
        size: 19,
        weight: 700,
        color: GOLD,
      })
      ctx.fillStyle = HAIRLINE
      ctx.fillRect(x + 10, ay + 102, tileW - 20, 1)
      // substats, colored by their rolls; those that don't count toward RV dimmed
      a.subs.slice(0, 4).forEach((s, j) => {
        const y = ay + 128 + j * 28
        const color = s.rolls ? m.rollColors[Math.min(s.rolls, 6) - 1] : TEXT
        ctx.save()
        if (!rvCounts(s.key)) ctx.globalAlpha = 0.38
        const subIcon = icons.get(`${s.key}|muted`)
        if (subIcon) ctx.drawImage(subIcon, x + 10, y - 12, 14, 14)
        text(ctx, s.value, x + 30, y, {
          size: 15,
          weight: 600,
          color,
          maxWidth: tileW - 36,
          minSize: 11,
        })
        ctx.restore()
      })
      // its Crit Value, at the foot
      text(ctx, `${m.labels.cv} ${a.cv.toFixed(1)}`, cx, ay + ah - 10, {
        size: 11,
        weight: 600,
        color: FAINT,
        align: 'center',
      })
    })
  })

  // ── made with: small and faint
  text(ctx, team.labels.siteName, W - MARGIN, H - 16, {
    size: 12,
    weight: 500,
    color: 'rgba(236, 229, 216, 0.24)',
    align: 'right',
  })
  if (team.beta) betaMark(ctx, W, H, team.beta)
  return canvas
}
