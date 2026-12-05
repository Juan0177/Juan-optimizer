import { detailsBandHeight, drawDetailsBand } from './kqmSheetDetails' // juanlab
import {
  drawFooter,
  footerHeight,
  GAP,
  M,
  SHEET_W,
  type SheetImages,
  type SheetKit,
  sheetPct,
  TITLE_H,
} from './kqmSheetKit'
import type { KqmCardData, KqmCardMember } from './renderKqmCard'

/** A member with its element's hue (its tints, bars, accents) */
export type SheetMember = KqmCardMember & { hue: string }

/** What a layout draws: the card's data, its members with their hues */
export type SheetModel = {
  data: KqmCardData
  members: SheetMember[]
  /** whether any member has a field time (the Field column) */
  field: boolean
  /** the largest share (the bars' scale) */
  largest: number
}

/** A layout: its picture's height (before drawing), then its drawing */
export type SheetLayout = {
  height: (k: SheetKit, s: SheetModel) => number
  draw: (k: SheetKit, s: SheetModel, img: SheetImages) => void
}

export const TOP = M + TITLE_H
const W = SHEET_W
const CW = W - 2 * M

/** The footer of a model (the members' faces and tints for its chips) */
export function footerOf(k: SheetKit, s: SheetModel, img?: SheetImages) {
  const { data } = s
  return {
    rotation: data.rotation,
    enemy: data.enemy,
    notes: data.notes,
    labels: {
      rotation: data.labels.rotation,
      enemy: data.labels.enemy,
      notes: data.labels.notes,
    },
    members: s.members.map((m, i) => ({
      name: m.name,
      face: img?.faces[i],
      tint: k.tone(m.hue, 'portrait'),
    })),
  }
}
const withFooter = (k: SheetKit, s: SheetModel, bodyBottom: number) =>
  bodyBottom +
  GAP +
  detailsBandHeight(s) +
  footerHeight(k, footerOf(k, s), CW) +
  M

export const pct = (share: number) => sheetPct(share)
const memberLabel = (m: KqmCardMember) =>
  `${m.level !== undefined ? `Lv. ${m.level} · ` : ''}C${m.constellation} ${m.name}`
const setsLabel = (m: KqmCardMember) =>
  m.sets.map((set) => set.name).join(' / ')
const weaponLabel = (m: KqmCardMember) =>
  `${m.weapon.name} R${m.weapon.refinement}`
export const label = (s: SheetModel) => ({
  ...s.data.labels,
  member: s.data.labels.member ?? 'Member',
  weapon: s.data.labels.weapon ?? 'Weapon',
  sets: s.data.labels.sets ?? 'Artifacts',
})

/** Header text: the theme's header color and type */
const headText = (k: SheetKit, size = 20) => ({
  size,
  weight: 700,
  title: true,
  color: k.theme.headText,
})

/** Text pieces on one line, centred in the box (the large figure first), shrunk to fit */
export function pieces(
  k: SheetKit,
  parts: { text: string; size: number; weight: number; muted?: boolean }[],
  x: number,
  y: number,
  w: number,
  h: number
) {
  const { ctx, theme } = k
  const measure = (scale: number) =>
    parts.reduce((sum, p) => {
      k.setFont(p.size * scale, p.weight)
      return sum + ctx.measureText(p.text).width
    }, 0)
  let scale = 1
  while (scale > 0.55 && measure(scale) > w - 32) scale -= 0.05
  let cx = x + (w - measure(scale)) / 2
  const base = y + h / 2 + Math.max(...parts.map((p) => p.size)) * scale * 0.35
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const p of parts) {
    k.setFont(p.size * scale, p.weight)
    ctx.fillStyle = p.muted ? theme.muted : theme.text
    ctx.fillText(p.text, cx, base)
    cx += ctx.measureText(p.text).width
  }
}

/* ───────────── columns: faces across, the table beside them ───────────── */

const COL = 230
const PORTRAIT = 190
const ITEM_ROW = 60

export const columns: SheetLayout = {
  height: (k, s) => withFooter(k, s, TOP + PORTRAIT + 2 * ITEM_ROW),
  draw: (k, s, img) => {
    const { theme } = k
    const { data, members, field } = s
    const n = members.length
    const blockH = PORTRAIT + 2 * ITEM_ROW
    members.forEach((m, i) => {
      const x = M + i * COL
      k.cell(x, TOP, COL, PORTRAIT, k.tone(m.hue, 'portrait'))
      k.portrait(img.faces[i], x, TOP, COL, PORTRAIT)
      k.accent(x, TOP, COL, 5, m.hue)
      k.frame(x, TOP, COL, PORTRAIT)
      const pale = k.tone(m.hue, 'row')
      k.cell(x, TOP + PORTRAIT, COL, ITEM_ROW, pale)
      k.item(weaponLabel(m), [img.weapons[i]], x, TOP + PORTRAIT, COL, ITEM_ROW)
      k.cell(x, TOP + PORTRAIT + ITEM_ROW, COL, ITEM_ROW, pale)
      k.item(
        setsLabel(m),
        img.sets[i],
        x,
        TOP + PORTRAIT + ITEM_ROW,
        COL,
        ITEM_ROW
      )
    })
    const tableX = M + n * COL + GAP
    const tableW = W - M - tableX
    const weights = field
      ? [0.33, 0.25, 0.14, 0.13, 0.15]
      : [0.38, 0.28, 0.17, 0.17]
    const xs = weights.reduce<number[]>(
      (acc, f, i) => [...acc, acc[i] + f * tableW],
      [tableX]
    )
    const end = xs[xs.length - 1]
    const rows = n + (data.dps ? 3 : 2)
    const rowH = blockH / rows
    const L = label(s)
    const headers = [
      L.team,
      L.damage,
      L.dist,
      ...(field ? [L.field] : []),
      L.er,
    ]
    headers.forEach((h, c) => {
      k.cell(xs[c], TOP, xs[c + 1] - xs[c], rowH, theme.head)
      k.write(h, xs[c], TOP, xs[c + 1] - xs[c], rowH, headText(k))
    })
    members.forEach((m, r) => {
      const y = TOP + (r + 1) * rowH
      const values = [
        memberLabel(m),
        m.damage,
        pct(m.share),
        ...(field ? [m.field ?? '–'] : []),
        m.er,
      ]
      values.forEach((v, c) => {
        const w = xs[c + 1] - xs[c]
        k.cell(xs[c], y, w, rowH, k.tone(m.hue, 'row'))
        k.write(v, xs[c], y, w, rowH, {
          size: 20,
          align: c ? 'right' : 'left',
          weight: c ? 500 : 600,
        })
      })
    })
    const totals = (y: number, name: string, value: string, unit: string) => {
      k.cell(xs[0], y, xs[1] - xs[0], rowH, theme.head)
      k.cell(xs[1], y, xs[2] - xs[1], rowH, theme.head)
      k.cell(xs[2], y, end - xs[2], rowH, theme.head)
      k.write(name, xs[0], y, xs[1] - xs[0], rowH, {
        ...headText(k),
        align: 'left',
      })
      k.write(value, xs[1], y, xs[2] - xs[1], rowH, {
        size: 20,
        weight: 650,
        align: 'right',
      })
      k.write(unit, xs[2], y, end - xs[2], rowH, headText(k))
    }
    const totalY = TOP + (n + 1) * rowH
    totals(totalY, L.total, data.total, L.dpr)
    if (data.dps) totals(totalY + rowH, data.seconds ?? '', data.dps, L.dps)
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, TOP + blockH + GAP),
      CW
    )
  },
}

/* ───────────── roster: one row per member ───────────── */

const RH = 96
const HH = 52
const TOTAL_H = 58
const LETTERS = 30
const GUTTER = 46

type RosterOptions = {
  /** the Field column (else the field time under the member's name) */
  fieldColumn: boolean
  /** the team's rows under the members' (the scoreboard shows them above) */
  totals: boolean
}

function rosterColumns(s: SheetModel, o: RosterOptions, x0: number) {
  const L = label(s)
  const field = o.fieldColumn && s.field
  const spec: {
    key: string
    label: string
    f: number
    align: CanvasTextAlign
  }[] = [
    { key: 'member', label: L.member, f: 0.17, align: 'left' },
    { key: 'weapon', label: L.weapon, f: 0.21, align: 'left' },
    { key: 'sets', label: L.sets, f: 0.24, align: 'left' },
    { key: 'damage', label: L.damage, f: 0.12, align: 'right' },
    { key: 'share', label: L.dist, f: field ? 0.14 : 0.18, align: 'center' },
    ...(field
      ? [{ key: 'field', label: L.field, f: 0.06, align: 'right' as const }]
      : []),
    { key: 'er', label: L.er, f: field ? 0.06 : 0.08, align: 'right' },
  ]
  const face = 100
  const rest = W - M - x0 - face
  const sum = spec.reduce((a, c) => a + c.f, 0)
  let x = x0 + face
  const cols = spec.map((c) => {
    const w = (c.f / sum) * rest
    const col = { ...c, x, w }
    x += w
    return col
  })
  return { face, cols }
}

export function rosterHeight(s: SheetModel, ledger?: boolean, totals = true) {
  return (
    (ledger ? LETTERS : 0) +
    HH +
    s.members.length * RH +
    (totals ? (s.data.dps ? 2 : 1) * TOTAL_H : 0)
  )
}

/** The members' rows (and their totals) from `top`: returns their bottom */
export function drawRoster(
  k: SheetKit,
  s: SheetModel,
  img: SheetImages,
  top: number,
  o: RosterOptions
) {
  const { theme } = k
  const { data, members, largest } = s
  const ledger = !!theme.ledger
  const x0 = M + (ledger ? GUTTER : 0)
  const { face, cols } = rosterColumns(s, o, x0)
  const H = rosterHeight(s, ledger, o.totals)
  const margin = theme.zebra ?? theme.head
  const ln = (y: number, h: number, n: number | '') => {
    if (!ledger) return
    k.cell(M, y, GUTTER, h, margin)
    k.write(`${n}`, M, y, GUTTER, h, { size: 15, color: theme.muted, pad: 4 })
  }
  k.table(M, top, W - 2 * M, H, () => {
    let y = top
    if (ledger) {
      ln(y, LETTERS, '')
      k.cell(x0, y, face, LETTERS, margin)
      k.write('A', x0, y, face, LETTERS, { size: 14, color: theme.muted })
      cols.forEach((c, i) => {
        k.cell(c.x, y, c.w, LETTERS, margin)
        k.write(String.fromCharCode(66 + i), c.x, y, c.w, LETTERS, {
          size: 14,
          color: theme.muted,
        })
      })
      y += LETTERS
    }
    ln(y, HH, 1)
    k.cell(x0, y, face, HH, theme.head)
    for (const c of cols) {
      k.cell(c.x, y, c.w, HH, theme.head)
      k.write(c.label, c.x, y, c.w, HH, { ...headText(k, 19), align: c.align })
    }
    y += HH
    members.forEach((m, i) => {
      ln(y, RH, i + 2)
      const ground = i % 2 && theme.zebra ? theme.zebra : theme.cell
      k.cell(x0, y, face, RH, k.tone(m.hue, 'portrait'))
      k.portrait(img.faces[i], x0, y + 4, face, RH - 4)
      k.accent(x0, y, 6, RH, m.hue)
      k.frame(x0, y, face, RH)
      for (const c of cols) {
        k.cell(
          c.x,
          y,
          c.w,
          RH,
          c.key === 'member' ? k.tone(m.hue, 'row') : ground
        )
        if (c.key === 'member') {
          const sub =
            !o.fieldColumn && m.field
              ? `${label(s).field} ${m.field}`
              : undefined
          k.write(memberLabel(m), c.x, sub ? y - 12 : y, c.w, RH, {
            size: 22,
            weight: 700,
            align: 'left',
          })
          if (sub)
            k.write(sub, c.x, y + 18, c.w, RH, {
              size: 15,
              align: 'left',
              color: theme.muted,
            })
        } else if (c.key === 'weapon')
          k.item(weaponLabel(m), [img.weapons[i]], c.x, y, c.w, RH, {
            icon: 52,
          })
        else if (c.key === 'sets')
          k.item(setsLabel(m), img.sets[i], c.x, y, c.w, RH, { icon: 52 })
        else if (c.key === 'damage')
          k.write(m.damage, c.x, y, c.w, RH, {
            size: 21,
            weight: 600,
            align: 'right',
          })
        else if (c.key === 'share')
          k.share(m.share, largest, m.hue, c.x, y, c.w, RH)
        else if (c.key === 'field')
          k.write(m.field ?? '–', c.x, y, c.w, RH, { size: 20, align: 'right' })
        else k.write(m.er, c.x, y, c.w, RH, { size: 20, align: 'right' })
      }
      y += RH
    })
    if (!o.totals) return
    const damage = cols.find((c) => c.key === 'damage')!
    const after = damage.x + damage.w
    const totals = (n: number, name: string, value: string, unit: string) => {
      ln(y, TOTAL_H, n)
      k.cell(x0, y, damage.x - x0, TOTAL_H, theme.head)
      k.cell(damage.x, y, damage.w, TOTAL_H, theme.head)
      k.cell(after, y, W - M - after, TOTAL_H, theme.head)
      k.write(name, x0, y, damage.x - x0, TOTAL_H, {
        ...headText(k),
        align: 'left',
      })
      k.write(value, damage.x, y, damage.w, TOTAL_H, {
        size: 21,
        weight: 700,
        align: 'right',
      })
      k.write(unit, after, y, W - M - after, TOTAL_H, headText(k))
      y += TOTAL_H
    }
    const L = label(s)
    totals(members.length + 2, L.total, data.total, L.dpr)
    if (data.dps)
      totals(members.length + 3, data.seconds ?? '', data.dps, L.dps)
  })
  return top + H
}

export const roster: SheetLayout = {
  height: (k, s) => withFooter(k, s, TOP + rosterHeight(s, k.theme.ledger)),
  draw: (k, s, img) => {
    const bottom = drawRoster(k, s, img, TOP, {
      fieldColumn: true,
      totals: true,
    })
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, bottom + GAP),
      CW
    )
  },
}

/* ───────────── scoreboard: the team's figures large, then the rows ───────────── */

const TILE_H = 116

export const scoreboard: SheetLayout = {
  height: (k, s) =>
    withFooter(k, s, TOP + TILE_H + GAP + rosterHeight(s, false, false)),
  draw: (k, s, img) => {
    const { ctx, theme } = k
    const { data } = s
    const L = label(s)
    const tiles = [
      ...(data.dps ? [[L.teamDps ?? `Team ${L.dps}`, data.dps]] : []),
      [L.perRotation ?? L.dpr, data.total],
      ...(data.length ? [[L.rotation, data.length]] : []),
    ]
    const tw = CW / tiles.length
    tiles.forEach(([name, value], i) => {
      const x = M + i * tw
      k.cell(x, TOP, tw, TILE_H, theme.head)
      k.write(name.toUpperCase(), x, TOP + 8, tw, 34, {
        size: 15,
        weight: 650,
        align: 'left',
        color: theme.muted,
        pad: 22,
      })
      ctx.save()
      if (theme.figureGlow) {
        ctx.shadowColor = theme.figureGlow
        ctx.shadowBlur = 26
      }
      k.write(value, x, TOP + 40, tw, 66, {
        size: 52,
        minSize: 30,
        weight: 750,
        align: 'left',
        pad: 22,
      })
      ctx.restore()
    })
    const bottom = drawRoster(k, s, img, TOP + TILE_H + GAP, {
      fieldColumn: false,
      totals: false,
    })
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, bottom + GAP),
      CW
    )
  },
}

/* ───────────── matrix: members as columns, the figures as rows ───────────── */

const LW = 200
const MATRIX_ROWS = { portrait: 236, member: 64, item: 74, value: 60, team: 80 }

function matrixRows(s: SheetModel) {
  const L = label(s)
  return [
    { key: 'member', label: L.member, h: MATRIX_ROWS.member },
    { key: 'weapon', label: L.weapon, h: MATRIX_ROWS.item },
    { key: 'sets', label: L.sets, h: MATRIX_ROWS.item },
    { key: 'damage', label: L.damage, h: MATRIX_ROWS.value },
    { key: 'share', label: L.dist, h: MATRIX_ROWS.value },
    ...(s.field
      ? [{ key: 'field', label: L.field, h: MATRIX_ROWS.value }]
      : []),
    { key: 'er', label: L.er, h: MATRIX_ROWS.value },
  ]
}

export const matrix: SheetLayout = {
  height: (k, s) =>
    withFooter(
      k,
      s,
      TOP +
        MATRIX_ROWS.portrait +
        matrixRows(s).reduce((a, r) => a + r.h, 0) +
        MATRIX_ROWS.team
    ),
  draw: (k, s, img) => {
    const { theme } = k
    const { data, members, largest } = s
    const L = label(s)
    const rows = matrixRows(s)
    const colW = (CW - LW) / members.length
    const tableH =
      MATRIX_ROWS.portrait +
      rows.reduce((a, r) => a + r.h, 0) +
      MATRIX_ROWS.team
    k.table(M, TOP, CW, tableH, () => {
      k.cell(M, TOP, LW, MATRIX_ROWS.portrait, theme.head)
      members.forEach((m, i) => {
        const x = M + LW + i * colW
        k.cell(x, TOP, colW, MATRIX_ROWS.portrait, k.tone(m.hue, 'portrait'))
        k.portrait(img.faces[i], x, TOP + 6, colW, MATRIX_ROWS.portrait - 6)
        k.accent(x, TOP, colW, 6, m.hue)
        k.frame(x, TOP, colW, MATRIX_ROWS.portrait)
      })
      let y = TOP + MATRIX_ROWS.portrait
      for (const r of rows) {
        k.cell(M, y, LW, r.h, theme.head)
        k.write(r.label, M, y, LW, r.h, headText(k))
        members.forEach((m, i) => {
          const x = M + LW + i * colW
          k.cell(x, y, colW, r.h, k.tone(m.hue, 'row'))
          if (r.key === 'member')
            k.write(memberLabel(m), x, y, colW, r.h, { size: 22, weight: 700 })
          else if (r.key === 'weapon')
            k.item(weaponLabel(m), [img.weapons[i]], x, y, colW, r.h)
          else if (r.key === 'sets')
            k.item(setsLabel(m), img.sets[i], x, y, colW, r.h)
          else if (r.key === 'damage')
            k.write(m.damage, x, y, colW, r.h, {
              size: 21,
              weight: 600,
              align: 'right',
            })
          else if (r.key === 'share')
            k.share(m.share, largest, m.hue, x, y, colW, r.h)
          else if (r.key === 'field')
            k.write(m.field ?? '–', x, y, colW, r.h, {
              size: 20,
              align: 'right',
            })
          else k.write(m.er, x, y, colW, r.h, { size: 20, align: 'right' })
        })
        y += r.h
      }
      k.cell(M, y, LW, MATRIX_ROWS.team, theme.head)
      k.write(L.team, M, y, LW, MATRIX_ROWS.team, headText(k))
      k.cell(M + LW, y, CW - LW, MATRIX_ROWS.team, theme.head)
      pieces(
        k,
        [
          ...(data.dps
            ? [
                { text: data.dps, size: 34, weight: 750 },
                {
                  text: ` ${L.dps}   ·   `,
                  size: 21,
                  weight: 600,
                  muted: true,
                },
              ]
            : []),
          { text: data.total, size: data.dps ? 24 : 34, weight: 700 },
          { text: ` ${L.dpr}`, size: 21, weight: 600, muted: true },
          ...(data.seconds
            ? [
                {
                  text: `   ·   ${data.seconds}`,
                  size: 21,
                  weight: 600,
                  muted: true,
                },
              ]
            : []),
        ],
        M + LW,
        y,
        CW - LW,
        MATRIX_ROWS.team
      )
    })
    drawFooter(
      k,
      footerOf(k, s, img),
      M,
      drawDetailsBand(k, s, img, TOP + tableH + GAP),
      CW
    )
  },
}
