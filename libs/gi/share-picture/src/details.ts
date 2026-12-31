// juanlab: la vista Dettagliata nelle immagini di Stellar: sotto il corpo di ogni impaginazione,
// prima del piè di pagina, una fascia con le statistiche principali dei manufatti e le statistiche
// fuori combattimento di ogni membro (una colonna a membro), nei colori dell'immagine. Nelle
// immagini delle varianti una fascia a squadra, con il suo DPS e il danno per rotazione.
import type { ShareKit } from './kit'
import type { VersionPictureTeam, VersionsPictureModel } from './model'
import { noteLines } from './notes'
import type { ShareMember } from './parts'

/**
 * Il blocco di un membro nella vista Dettagliata: le statistiche principali dei manufatti e quelle
 * fuori combattimento, già scritte (nella lingua del sito). Il blocco ha posto per 3 statistiche
 * principali e 8 statistiche: le altre non si disegnano.
 */
export interface KqmCardDetails {
  mainsTitle: string
  statsTitle: string
  /** sabbie, calice, corona: il nome dello slot e la sua statistica principale */
  mains: { slot: string; stat: string }[]
  /** PS … bonus danno elementale; `was`: il valore di A dove è diverso (scritto "prima → ora") */
  stats: { label: string; value: string; was?: string }[]
}

/** Un membro che può avere il suo blocco */
export type DetailedMember = ShareMember & { details?: KqmCardDetails }

// (la testa di una colonna: faccia e nome; poi il blocco: un titolo, 3 righe, una linea, un
// titolo, 8 righe)
const HEAD = 46
const AVATAR = 32
const PAD = 10
const X = 12
const TITLE = 30
const ROW = 21
const RULE = 12
const SIZE = 15
const MIN = 9
const SPACE = 8
const RADIUS = 10
/** l'altezza di un blocco */
const BLOCK = 2 * PAD + 2 * TITLE + 11 * ROW + RULE
/** la fascia di una squadra: le teste e i blocchi */
const BAND = HEAD + BLOCK
/** una colonna non più stretta di così (le fasce delle varianti si affiancano se c'è posto) */
const LEAST_COLUMN = 176
/** sopra la fascia di una variante: il suo posto, il DPS e il danno per rotazione */
const TEAM_LINE = 34
/** tra le fasce e prima del piè di pagina */
const GAP = 18

export const hasDetails = (members: readonly DetailedMember[]) =>
  members.some((m) => m.details)

/** Il blocco di un membro, in alto a `y`, largo `w` */
function drawBlock(
  k: ShareKit,
  d: KqmCardDetails,
  x: number,
  y: number,
  w: number
) {
  const { p } = k
  const left = x + X
  const right = x + w - X
  const room = w - 2 * X
  // (un titolo lungo in una colonna stretta: su due righe)
  const title = (text: string, ty: number) =>
    k.block(text, left, ty, room, TITLE, {
      size: 12,
      weight: 650,
      color: p.muted,
      min: 9,
      lines: 2,
    })
  const rows = [
    ...d.mains
      .slice(0, 3)
      .map((m) => ({ label: m.slot, value: m.stat, figures: false })),
    ...d.stats.slice(0, 8).map((st) => ({
      label: st.label,
      value: st.was !== undefined ? `${st.was} → ${st.value}` : st.value,
      figures: true,
    })),
  ]
  // (etichetta e valore insieme alla misura più grande in cui stanno tutte le righe: una sola
  // misura per il blocco, così le righe restano uguali)
  const fits = (size: number) =>
    rows.every(
      (rw) =>
        k.width(rw.label, { size, weight: 450 }) +
          SPACE +
          k.width(rw.value, { size, weight: 650, tabular: rw.figures }) <=
        room
    )
  let size = SIZE
  while (size > MIN && !fits(size)) size--
  const row = (
    label: string,
    value: string,
    ry: number,
    { figures, changed }: { figures: boolean; changed?: boolean }
  ) => {
    if (changed) k.fill(x + 6, ry, w - 12, ROW, k.tint(p.accent))
    const weight = changed ? 750 : 650
    const valueW = (s: number) =>
      k.width(value, { size: s, weight, tabular: figures })
    const base = k.middle(ry + ROW / 2, size)
    const shown = Math.min(valueW(size), room * 0.7)
    k.text(value, right, base, {
      size,
      weight,
      tabular: figures,
      align: 'right',
      color: changed ? p.accent : p.text,
      max: room * 0.7,
      min: Math.min(size, MIN),
    })
    k.text(label, left, base, {
      size,
      weight: 450,
      max: Math.max(1, room - shown - SPACE),
      min: Math.min(size, 9),
    })
  }
  let ry = y + PAD
  title(d.mainsTitle, ry)
  ry += TITLE
  for (const main of d.mains.slice(0, 3)) {
    row(main.slot, main.stat, ry, { figures: false })
    ry += ROW
  }
  k.fill(left, ry + RULE / 2 - 0.5, room, 1, p.line)
  ry += RULE
  title(d.statsTitle, ry)
  ry += TITLE
  for (const stat of d.stats.slice(0, 8)) {
    const changed = stat.was !== undefined
    row(stat.label, changed ? `${stat.was} → ${stat.value}` : stat.value, ry, {
      figures: true,
      changed,
    })
    ry += ROW
  }
}

/** La fascia di una squadra in alto a `y`: una colonna a membro (faccia e nome, poi il blocco) */
function drawBand(
  k: ShareKit,
  members: readonly DetailedMember[],
  x: number,
  y: number,
  w: number
) {
  const { p } = k
  const col = w / Math.max(1, members.length)
  k.box(x, y, w, BAND, RADIUS, p.panel, () => {
    members.forEach((m, i) => {
      const cx = x + i * col
      k.fill(cx, y, col, HEAD, k.tint(m.hue, 'portrait'))
      k.fill(cx, y + HEAD, col, BLOCK, k.tint(m.hue))
      if (i) k.fill(cx, y, 1, BAND, p.line)
      const face = m.face ? AVATAR + 8 : 0
      if (m.face)
        k.avatar(m.face, m.hue, cx + 10, y + (HEAD - AVATAR) / 2, AVATAR)
      k.block(
        `C${m.constellation} ${m.name}`,
        cx + 10 + face,
        y + 4,
        col - 20 - face,
        HEAD - 8,
        { size: 17, min: 12, weight: 720, lines: 2 }
      )
      if (m.details) drawBlock(k, m.details, cx, y + HEAD, col)
    })
    k.rule(x, y + HEAD, w)
  })
}

/** La nota sotto le fasce (cosa lasciano fuori le statistiche); ne restituisce l'altezza */
function drawNote(k: ShareKit, note: string, x: number, y: number, w: number) {
  const type = { size: 14, weight: 500, color: k.p.muted }
  const lines = noteLines(k, note, w, type)
  lines.forEach((line, i) =>
    k.text(line, x, k.middle(y + (i + 0.5) * 21, 14), type)
  )
  return lines.length * 21
}

/**
 * La fascia Dettagliata dell'immagine di una squadra, in alto a `y`; restituisce quanto spazio
 * prende con lo stacco dopo (niente senza dettagli: l'immagine resta quella di Stellar)
 */
export function drawTeamDetails(
  k: ShareKit,
  s: { members: readonly DetailedMember[]; detailsNote?: string },
  x: number,
  y: number,
  w: number
): number {
  if (!hasDetails(s.members)) return 0
  drawBand(k, s.members, x, y, w)
  let h = BAND + 10
  if (s.detailsNote) h += drawNote(k, s.detailsNote, x + 4, y + h, w - 8)
  return h + GAP
}

/** Il danno per rotazione di una variante e la durata della rotazione, in una riga */
export const teamSeconds = (
  s: Pick<VersionsPictureModel, 'labels'>,
  team: Pick<VersionPictureTeam, 'seconds' | 'dpr'>
) =>
  [team.dpr && `${team.dpr} ${s.labels.dpr ?? 'DPR'}`, team.seconds]
    .filter(Boolean)
    .join('  ·  ') || undefined

/**
 * Le fasce Dettagliate delle varianti, in alto a `y`: una a squadra (con il suo posto, il DPS e il
 * danno per rotazione), affiancate quanto ci stanno; restituisce lo spazio che prendono
 */
export function drawVersionsDetails(
  k: ShareKit,
  s: VersionsPictureModel,
  x: number,
  y: number,
  w: number
): number {
  const teams = s.teams
    .map((team, place) => ({ team, place }))
    .filter(({ team }) => hasDetails(team.members))
  if (!teams.length) return 0
  const { p } = k
  const most = Math.max(...teams.map(({ team }) => team.members.length), 1)
  const cols = Math.max(
    1,
    Math.min(teams.length, Math.floor((w + GAP) / (most * LEAST_COLUMN + GAP)))
  )
  const bw = (w - (cols - 1) * GAP) / cols
  let top = y
  teams.forEach(({ team, place }, i) => {
    const bx = x + (i % cols) * (bw + GAP)
    if (i && !(i % cols)) top += TEAM_LINE + BAND + GAP
    const cy = top + TEAM_LINE / 2 - 2
    let cx = bx + 4
    if (s.ranked)
      cx +=
        k.text(`${place + 1}`, cx, k.middle(cy, 20), {
          size: 20,
          weight: 800,
          color: p.muted,
        }) + 12
    const fw = k.text(team.dps, cx, k.middle(cy, 22), {
      size: 22,
      weight: 800,
      tracking: -0.5,
    })
    k.text(s.labels.dps, cx + fw + 6, k.middle(cy, 22), {
      size: 14,
      weight: 700,
      color: p.muted,
    })
    const aside = teamSeconds(s, team)
    if (aside)
      k.text(aside, bx + bw - 4, k.middle(cy, 15), {
        size: 15,
        weight: 600,
        color: p.muted,
        align: 'right',
        max: bw / 2,
        min: 11,
      })
    // (una squadra più piccola delle altre: le sue colonne larghe come le loro)
    const own = (bw / most) * team.members.length
    drawBand(k, team.members, bx, top + TEAM_LINE, own)
  })
  let h = top - y + TEAM_LINE + BAND + 10
  if (s.detailsNote) h += drawNote(k, s.detailsNote, x + 4, y + h, w - 8)
  return h + GAP
}
