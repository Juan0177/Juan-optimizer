import { detailsBandHeight, drawDetailsBand } from './kqmSheetDetails' // juanlab
import {
  chipsHeight,
  drawChips,
  drawFooter,
  footerHeight,
  GAP,
  M,
  SHEET_W,
  type SheetKit,
} from './kqmSheetKit'
import {
  footerOf,
  label,
  pct,
  pieces,
  type SheetLayout,
  type SheetModel,
  TOP,
} from './kqmSheetLayouts'

const W = SHEET_W
const CW = W - 2 * M
const withFooter = (k: SheetKit, s: SheetModel, bodyBottom: number) =>
  bodyBottom +
  GAP +
  detailsBandHeight(s) +
  footerHeight(k, footerOf(k, s), CW) +
  M
const memberLabel = (m: SheetModel['members'][number]) =>
  `${m.level !== undefined ? `Lv. ${m.level} · ` : ''}C${m.constellation} ${m.name}`
const weaponLabel = (m: SheetModel['members'][number]) =>
  `${m.weapon.name} R${m.weapon.refinement}`
const setsLabel = (m: SheetModel['members'][number]) =>
  m.sets.map((set) => set.name).join(' / ')
const head = (k: SheetKit, size = 19) => ({
  size,
  weight: 700,
  title: true,
  color: k.theme.headText,
})

/** White text over art, its shadow keeping it readable on any picture */
function overArt(
  k: SheetKit,
  value: string,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { size: number; weight?: number; opacity?: number }
) {
  const { ctx } = k
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)'
  ctx.shadowBlur = 12
  k.write(value, x, y, w, h, {
    size: o.size,
    minSize: Math.round(o.size * 0.65),
    weight: o.weight ?? 700,
    align: 'left',
    color: `rgba(255, 255, 255, ${o.opacity ?? 1})`,
    pad: 22,
  })
  ctx.restore()
}

/** A darkening at the art's foot, under its caption */
function shade(
  k: SheetKit,
  x: number,
  y: number,
  w: number,
  h: number,
  from: number
) {
  const { ctx } = k
  const g = ctx.createLinearGradient(0, y + h * from, 0, y + h)
  g.addColorStop(0, 'rgba(0, 0, 0, 0)')
  g.addColorStop(1, 'rgba(0, 0, 0, 0.78)')
  ctx.fillStyle = g
  ctx.fillRect(x, y + h * from, w, h * (1 - from))
}

/* ───────────── hero: the main DPS large, the sheet beside it ───────────── */

const ART_W = 520
const HERO = { head: 52, row: 104, total: 60 }

const heroTableH = (s: SheetModel) =>
  HERO.head + s.members.length * HERO.row + HERO.total

export const hero: SheetLayout = {
  height: (k, s) => withFooter(k, s, TOP + Math.max(420, heroTableH(s))),
  draw: (k, s, img) => {
    const { theme } = k
    const { data, members, largest } = s
    const L = label(s)
    const bodyH = Math.max(420, heroTableH(s))
    const main = members.reduce(
      (a, m) => (m.share > a.share ? m : a),
      members[0]
    )
    const mi = members.indexOf(main)
    // the art: the largest damage dealer's splash, its name and gear over it
    k.table(M, TOP, ART_W, bodyH, () => {
      k.fill(M, TOP, ART_W, bodyH, k.tone(main.hue, 'portrait'))
      k.cover(img.splashes[mi], M, TOP, ART_W, bodyH)
      shade(k, M, TOP, ART_W, bodyH, 0.5)
    })
    overArt(
      k,
      `${pct(main.share)} · ${main.damage}`,
      M,
      TOP + bodyH - 146,
      ART_W,
      30,
      {
        size: 18,
        weight: 600,
        opacity: 0.85,
      }
    )
    overArt(k, memberLabel(main), M, TOP + bodyH - 116, ART_W, 52, {
      size: 38,
      weight: 750,
    })
    overArt(k, weaponLabel(main), M, TOP + bodyH - 64, ART_W, 26, {
      size: 18,
      weight: 600,
      opacity: 0.88,
    })
    overArt(k, setsLabel(main), M, TOP + bodyH - 38, ART_W, 26, {
      size: 18,
      weight: 600,
      opacity: 0.88,
    })

    // the sheet: one row per member, weapon and sets on a line each
    const x0 = M + ART_W + GAP
    const tw = W - M - x0
    const face = 96
    const spec = [
      { key: 'member', label: L.member, f: 0.22, align: 'left' as const },
      {
        key: 'gear',
        label: `${L.weapon} · ${L.sets}`,
        f: 0.38,
        align: 'left' as const,
      },
      { key: 'damage', label: L.damage, f: 0.15, align: 'right' as const },
      { key: 'share', label: L.dist, f: 0.17, align: 'center' as const },
      { key: 'er', label: L.er, f: 0.08, align: 'right' as const },
    ]
    let cx = x0 + face
    const cols = spec.map((c) => {
      const w = c.f * (tw - face)
      const col = { ...c, x: cx, w }
      cx += w
      return col
    })
    const tableH = heroTableH(s)
    const ty = TOP + (bodyH - tableH) / 2
    k.table(x0, ty, tw, tableH, () => {
      let y = ty
      k.cell(x0, y, face, HERO.head, theme.head)
      for (const c of cols) {
        k.cell(c.x, y, c.w, HERO.head, theme.head)
        k.write(c.label, c.x, y, c.w, HERO.head, { ...head(k), align: c.align })
      }
      y += HERO.head
      members.forEach((m, i) => {
        const rowH = HERO.row
        k.cell(x0, y, face, rowH, k.tone(m.hue, 'portrait'))
        k.portrait(img.faces[i], x0, y + 6, face, rowH - 6)
        k.accent(x0, y, 6, rowH, m.hue)
        k.frame(x0, y, face, rowH)
        for (const c of cols) {
          k.cell(c.x, y, c.w, rowH, k.tone(m.hue, 'row'))
          if (c.key === 'member') {
            k.write(memberLabel(m), c.x, y - 13, c.w, rowH, {
              size: 22,
              weight: 700,
              align: 'left',
            })
            if (m.field)
              k.write(`${L.field} ${m.field}`, c.x, y + 19, c.w, rowH, {
                size: 15,
                align: 'left',
                color: theme.muted,
              })
          } else if (c.key === 'gear') {
            k.item(
              weaponLabel(m),
              [img.weapons[i]],
              c.x,
              y + 4,
              c.w,
              rowH / 2 - 4,
              {
                size: 18,
                icon: 38,
                lines: 1,
              }
            )
            k.item(
              setsLabel(m),
              img.sets[i],
              c.x,
              y + rowH / 2,
              c.w,
              rowH / 2 - 4,
              {
                size: 16,
                icon: 38,
                lines: 1,
                color: theme.muted,
              }
            )
          } else if (c.key === 'damage')
            k.write(m.damage, c.x, y, c.w, rowH, {
              size: 21,
              weight: 600,
              align: 'right',
            })
          else if (c.key === 'share')
            k.share(m.share, largest, m.hue, c.x, y, c.w, rowH)
          else k.write(m.er, c.x, y, c.w, rowH, { size: 20, align: 'right' })
        }
        y += rowH
      })
      const damage = cols[2]
      k.cell(x0, y, damage.x - x0, HERO.total, theme.head)
      k.cell(damage.x, y, damage.w, HERO.total, theme.head)
      k.cell(
        damage.x + damage.w,
        y,
        x0 + tw - damage.x - damage.w,
        HERO.total,
        theme.head
      )
      k.write(
        data.seconds ? `${L.total} · ${data.seconds}` : L.total,
        x0,
        y,
        damage.x - x0,
        HERO.total,
        { ...head(k, 20), align: 'left' }
      )
      k.write(data.total, damage.x, y, damage.w, HERO.total, {
        size: 21,
        weight: 700,
        align: 'right',
      })
      k.write(
        data.dps ? `${data.dps} ${L.dps}` : L.dpr,
        damage.x + damage.w,
        y,
        x0 + tw - damage.x - damage.w,
        HERO.total,
        { size: 21, weight: 700 }
      )
    })
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, TOP + bodyH + GAP),
      CW
    )
  },
}

/* ───────────── bento: tiles: the team's figures, one per member, the rotation ───────────── */

const BENTO = { tile: 390, head: 140, pad: 24, face: 108, info: 124 }
const BENTO_COL = (CW - 3 * GAP) / 4

/**
 * Where the tiles go: the team's (two columns), the members', then the rotation's in what is left
 * with the enemy's and the notes' under it
 */
function bentoGrid(k: SheetKit, s: SheetModel) {
  const n = s.members.length
  const teamSpan = n === 1 ? 3 : 2
  const used = teamSpan + n
  const rest = (4 - (used % 4)) % 4
  const rotationSpan = rest >= 2 ? rest : 4
  const rotationSlot = rest >= 2 ? used : Math.ceil(used / 4) * 4
  const span = (cols: number) => cols * BENTO_COL + (cols - 1) * GAP
  const rotationW = span(rotationSpan)
  const rotationH =
    2 * BENTO.pad +
    34 +
    chipsHeight(k, s.data.rotation ?? [], rotationW - 2 * BENTO.pad) +
    GAP +
    BENTO.info
  const rows = Math.floor(rotationSlot / 4) + 1
  const rowH = Array.from({ length: rows }, (_, r) =>
    r === Math.floor(rotationSlot / 4)
      ? Math.max(rotationH, rotationSlot % 4 ? BENTO.tile : 0)
      : BENTO.tile
  )
  const rowY = rowH.reduce<number[]>(
    (ys, h, r) => [...ys, ys[r] + h + GAP],
    [TOP]
  )
  const at = (slot: number, cols: number) => ({
    x: M + (slot % 4) * (BENTO_COL + GAP),
    y: rowY[Math.floor(slot / 4)],
    w: span(cols),
    h: rowH[Math.floor(slot / 4)],
  })
  return {
    team: at(0, teamSpan),
    members: s.members.map((_, i) => at(teamSpan + i, 1)),
    rotation: at(rotationSlot, rotationSpan),
    bottom: rowY[rows] - GAP,
  }
}

/** A tile: rounded, lifted off the page by a soft shadow */
function tile(
  k: SheetKit,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  draw?: () => void
) {
  const { ctx, theme } = k
  const r = theme.radius ?? 18
  ctx.save()
  ctx.shadowColor = theme.dark ? 'rgba(0, 0, 0, 0.4)' : 'rgba(42, 35, 64, 0.08)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 8
  k.round(x, y, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
  if (draw) {
    ctx.save()
    k.round(x, y, w, h, r)
    ctx.clip()
    draw()
    ctx.restore()
  }
  k.round(x, y, w, h, r)
  ctx.strokeStyle = theme.grid
  ctx.lineWidth = theme.gridWidth
  ctx.stroke()
}

/** A small label over a tile's figure */
const caption = (
  k: SheetKit,
  value: string,
  x: number,
  y: number,
  w: number,
  align: CanvasTextAlign = 'left'
) =>
  k.write(value.toUpperCase(), x, y, w, 24, {
    size: 15,
    weight: 700,
    align,
    color: k.theme.muted,
    pad: 0,
  })

/** A hairline across a tile */
function rule(k: SheetKit, x: number, y: number, w: number) {
  const { ctx, theme } = k
  ctx.strokeStyle = theme.grid
  ctx.lineWidth = theme.gridWidth
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w, y)
  ctx.stroke()
}

export const bento: SheetLayout = {
  height: (k, s) => bentoGrid(k, s).bottom + M + detailsBandHeight(s),
  draw: (k, s, img) => {
    const { ctx, theme } = k
    const { data, members, largest } = s
    const L = label(s)
    const P = BENTO.pad
    const grid = bentoGrid(k, s)

    // the team: its DPS large, its damage per rotation and length, the share of each member
    {
      const { x, y, w, h } = grid.team
      tile(k, x, y, w, h, theme.head)
      caption(
        k,
        data.dps ? (L.teamDps ?? `Team ${L.dps}`) : (L.perRotation ?? L.dpr),
        x + P,
        y + P,
        w - 2 * P
      )
      ctx.save()
      if (theme.figureGlow) {
        ctx.shadowColor = theme.figureGlow
        ctx.shadowBlur = 26
      }
      k.write(data.dps ?? data.total, x + P, y + P + 26, w - 2 * P, 100, {
        size: 92,
        minSize: 52,
        weight: 800,
        align: 'left',
        pad: 0,
      })
      ctx.restore()
      // (under it: the damage per rotation, the rotation's length)
      const stats = [
        ...(data.dps ? [[L.perRotation ?? L.dpr, data.total]] : []),
        ...(data.length ? [[L.rotation, data.length]] : []),
      ]
      let sx = x + P
      for (const [name, value] of stats) {
        k.setFont(30, 750)
        const vw = k.width(value)
        k.setFont(15, 700)
        const sw = Math.max(vw, k.width(name.toUpperCase()))
        caption(k, name, sx, y + P + 130, sw + 4)
        k.write(value, sx, y + P + 154, sw + 4, 38, {
          size: 30,
          weight: 750,
          align: 'left',
          pad: 0,
        })
        sx += sw + 56
      }
      // (the share: one bar split by member, each part in its color, a key under it)
      const keyY = y + h - P - 52
      const barY = keyY - 22 - 18
      caption(k, L.dist, x + P, barY - 34, w - 2 * P)
      const bw = w - 2 * P
      const sum = members.reduce((a, m) => a + m.share, 0) || 1
      ctx.save()
      k.round(x + P, barY, bw, 18, 9)
      ctx.clip()
      ctx.fillStyle = theme.track
      ctx.fillRect(x + P, barY, bw, 18)
      let bx = x + P
      for (const m of members) {
        const part = (m.share / sum) * bw
        ctx.fillStyle = m.hue
        ctx.fillRect(bx, barY, part, 18)
        bx += part
        ctx.fillStyle = theme.head
        ctx.fillRect(bx - 1.5, barY, 3, 18)
      }
      ctx.restore()
      const kw = bw / members.length
      members.forEach((m, i) => {
        const kx = x + P + i * kw
        const fs = 48
        ctx.save()
        ctx.beginPath()
        ctx.arc(kx + fs / 2, keyY + fs / 2 + 2, fs / 2, 0, Math.PI * 2)
        ctx.fillStyle = k.tone(m.hue, 'portrait')
        ctx.fill()
        ctx.clip()
        k.portrait(img.faces[i], kx, keyY + 2, fs, fs)
        ctx.restore()
        k.write(pct(m.share), kx + fs + 10, keyY - 9, kw - fs - 16, fs, {
          size: 22,
          weight: 750,
          align: 'left',
          pad: 0,
        })
        k.write(m.name, kx + fs + 10, keyY + 15, kw - fs - 16, fs, {
          size: 15,
          minSize: 12,
          align: 'left',
          color: theme.muted,
          pad: 0,
        })
      })
    }

    // the members: face and name on their color, damage and share, weapon, sets
    members.forEach((m, i) => {
      const { x, y, w, h } = grid.members[i]
      tile(k, x, y, w, h, theme.cell, () => {
        k.fill(x, y, w, BENTO.head, k.tone(m.hue, 'portrait'))
        const fs = BENTO.face
        const fy = y + (BENTO.head - fs) / 2
        ctx.save()
        k.round(x + P - 6, fy, fs, fs, 16)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
        ctx.fill()
        ctx.clip()
        k.portrait(img.faces[i], x + P - 6, fy, fs, fs)
        ctx.restore()
        const nx = x + P - 6 + fs + 14
        const nw = x + w - P - nx
        const sub = [m.field && `${L.field} ${m.field}`, `${L.er} ${m.er}`]
          .filter(Boolean)
          .join(' · ')
        const nameO = {
          size: 24,
          minSize: 17,
          weight: 750,
          align: 'left' as const,
          lines: 2 as const,
          pad: 0,
        }
        const fit = k.fitText(memberLabel(m), nw, nameO)
        const nameH = fit.lines.length * fit.size * 1.18
        const top = y + (BENTO.head - nameH - 30) / 2
        k.write(memberLabel(m), nx, top, nw, nameH, nameO)
        k.write(sub, nx, top + nameH + 4, nw, 26, {
          size: 16,
          minSize: 13,
          align: 'left',
          color: theme.muted,
          pad: 0,
        })
        const by = y + BENTO.head + 18
        caption(k, L.damage, x + P, by, w - 2 * P)
        k.write(m.damage, x + P, by + 22, w - 2 * P - 90, 46, {
          size: 36,
          minSize: 24,
          weight: 800,
          align: 'left',
          pad: 0,
        })
        k.write(pct(m.share), x + w - P - 90, by + 22, 90, 46, {
          size: 22,
          weight: 700,
          align: 'right',
          pad: 0,
        })
        const barW = w - 2 * P
        k.round(x + P, by + 76, barW, 10, 5)
        ctx.fillStyle = theme.track
        ctx.fill()
        k.round(
          x + P,
          by + 76,
          Math.max(10, barW * Math.min(1, m.share / largest)),
          10,
          5
        )
        ctx.fillStyle = theme.barColor ?? m.hue
        ctx.fill()
        const iy = by + 102
        rule(k, x + P, iy, w - 2 * P)
        k.item(
          weaponLabel(m),
          [img.weapons[i]],
          x + P - 10,
          iy,
          w - 2 * P + 10,
          56,
          {
            size: 18,
            icon: 42,
          }
        )
        rule(k, x + P, iy + 56, w - 2 * P)
        k.item(
          setsLabel(m),
          img.sets[i],
          x + P - 10,
          iy + 56,
          w - 2 * P + 10,
          56,
          {
            size: 18,
            icon: 42,
          }
        )
      })
    })

    // the rotation: its turns as chips; the enemy and the notes in tiles under it
    {
      const { x, y, w, h } = grid.rotation
      const f = footerOf(k, s, img)
      const turns = data.rotation ?? []
      const rh = h - GAP - BENTO.info
      tile(k, x, y, w, rh, theme.cell)
      caption(k, L.rotation, x + P, y + P, w - 2 * P)
      if (data.length)
        k.write(data.length, x + P, y + P, w - 2 * P, 24, {
          size: 16,
          weight: 700,
          align: 'right',
          color: theme.muted,
          pad: 0,
        })
      const room = rh - 2 * P - 34
      const chipsH = chipsHeight(k, turns, w - 2 * P)
      drawChips(
        k,
        turns,
        f.members,
        x + P,
        y + P + 34 + Math.max(0, (room - chipsH) / 2),
        w - 2 * P,
        false
      )
      const info: [string, string][] = [
        ...(data.enemy
          ? [[L.enemy ?? 'Enemy', data.enemy] as [string, string]]
          : []),
        [L.notes, data.notes],
      ]
      const iw = (w - GAP * (info.length - 1)) / info.length
      const iy = y + rh + GAP
      info.forEach(([name, value], r) => {
        const ix = x + r * (iw + GAP)
        tile(k, ix, iy, iw, BENTO.info, theme.head)
        caption(k, name, ix + P, iy + P - 2, iw - 2 * P)
        k.write(
          value,
          ix + P,
          iy + P + 26,
          iw - 2 * P,
          BENTO.info - 2 * P - 26,
          {
            size: 22,
            minSize: 15,
            weight: 650,
            align: 'left',
            lines: 2,
            pad: 0,
          }
        )
      })
    }
    // juanlab: the detailed view's band under the tiles
    drawDetailsBand(k, s, img, grid.bottom + GAP)
  },
}

/* ───────────── banner: the splash art across the top, the table under it ───────────── */

const STRIP_H = 270
const BANNER = { head: 52, row: 84, total: 60 }

const bannerTableH = (s: SheetModel) =>
  STRIP_H + BANNER.head + s.members.length * BANNER.row + BANNER.total

export const banner: SheetLayout = {
  height: (k, s) => withFooter(k, s, TOP + bannerTableH(s)),
  draw: (k, s, img) => {
    const { theme } = k
    const { data, members, largest, field } = s
    const L = label(s)
    const n = members.length
    const sw = CW / n
    const spec = [
      { key: 'weapon', label: L.weapon, f: 0.25, align: 'left' as const },
      { key: 'sets', label: L.sets, f: 0.27, align: 'left' as const },
      { key: 'damage', label: L.damage, f: 0.16, align: 'right' as const },
      {
        key: 'share',
        label: L.dist,
        f: field ? 0.18 : 0.24,
        align: 'center' as const,
      },
      ...(field
        ? [{ key: 'field', label: L.field, f: 0.07, align: 'right' as const }]
        : []),
      {
        key: 'er',
        label: L.er,
        f: field ? 0.07 : 0.08,
        align: 'right' as const,
      },
    ]
    const face = BANNER.row
    let cx = M + face
    const cols = spec.map((c) => {
      const w = c.f * (CW - face)
      const col = { ...c, x: cx, w }
      cx += w
      return col
    })
    k.table(M, TOP, CW, bannerTableH(s), () => {
      members.forEach((m, i) => {
        const x = M + i * sw
        k.fill(x, TOP, sw, STRIP_H, k.tone(m.hue, 'portrait'))
        k.cover(img.splashes[i], x, TOP, sw, STRIP_H)
        shade(k, x, TOP, sw, STRIP_H, 0.55)
        k.frame(x, TOP, sw, STRIP_H)
        overArt(k, memberLabel(m), x, TOP + STRIP_H - 74, sw, 40, { size: 28 })
        overArt(k, `${L.dist} ${pct(m.share)}`, x, TOP + STRIP_H - 40, sw, 26, {
          size: 16,
          weight: 600,
          opacity: 0.85,
        })
      })
      let y = TOP + STRIP_H
      k.cell(M, y, face, BANNER.head, theme.head)
      for (const c of cols) {
        k.cell(c.x, y, c.w, BANNER.head, theme.head)
        k.write(c.label, c.x, y, c.w, BANNER.head, {
          ...head(k),
          align: c.align,
        })
      }
      y += BANNER.head
      members.forEach((m, i) => {
        k.cell(M, y, face, BANNER.row, k.tone(m.hue, 'portrait'))
        k.portrait(img.faces[i], M, y + 4, face, BANNER.row - 4)
        k.frame(M, y, face, BANNER.row)
        for (const c of cols) {
          k.cell(c.x, y, c.w, BANNER.row, k.tone(m.hue, 'row'))
          if (c.key === 'weapon')
            k.item(weaponLabel(m), [img.weapons[i]], c.x, y, c.w, BANNER.row)
          else if (c.key === 'sets')
            k.item(setsLabel(m), img.sets[i], c.x, y, c.w, BANNER.row)
          else if (c.key === 'damage')
            k.write(m.damage, c.x, y, c.w, BANNER.row, {
              size: 21,
              weight: 600,
              align: 'right',
            })
          else if (c.key === 'share')
            k.share(m.share, largest, m.hue, c.x, y, c.w, BANNER.row)
          else if (c.key === 'field')
            k.write(m.field ?? '–', c.x, y, c.w, BANNER.row, {
              size: 20,
              align: 'right',
            })
          else
            k.write(m.er, c.x, y, c.w, BANNER.row, { size: 20, align: 'right' })
        }
        y += BANNER.row
      })
      const damage = cols[2]
      const after = damage.x + damage.w
      k.cell(M, y, damage.x - M, BANNER.total, theme.head)
      k.cell(damage.x, y, damage.w, BANNER.total, theme.head)
      k.cell(after, y, W - M - after, BANNER.total, theme.head)
      k.write(
        data.seconds ? `${L.total} · ${data.seconds}` : L.total,
        M,
        y,
        damage.x - M,
        BANNER.total,
        { ...head(k, 20), align: 'left' }
      )
      k.write(data.total, damage.x, y, damage.w, BANNER.total, {
        size: 21,
        weight: 700,
        align: 'right',
      })
      pieces(
        k,
        data.dps
          ? [
              { text: data.dps, size: 24, weight: 750 },
              { text: ` ${L.dps}`, size: 18, weight: 600, muted: true },
            ]
          : [{ text: L.dpr, size: 20, weight: 700 }],
        after,
        y,
        W - M - after,
        BANNER.total
      )
    })
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, TOP + bannerTableH(s) + GAP),
      CW
    )
  },
}
