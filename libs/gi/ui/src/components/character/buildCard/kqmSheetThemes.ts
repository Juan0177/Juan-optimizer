/**
 * The theorycrafting sheet's themes (the KQM team card, the Team optimize sheet picture): a palette
 * and one of the sheet layouts each, light to dark
 */
export type KqmSheetLayout =
  | 'columns'
  | 'roster'
  | 'matrix'
  | 'scoreboard'
  | 'hero'
  | 'bento'
  | 'banner'

export type KqmSheetTheme = {
  layout: KqmSheetLayout
  dark: boolean
  /** the picture's ground */
  page: string
  /** header and label cells */
  head: string
  /** plain value cells (the rotation, the notes) */
  cell: string
  /** every other member row */
  zebra?: string
  grid: string
  gridWidth: number
  text: string
  /** the site's stamp, small labels */
  muted: string
  /** a share bar's track */
  track: string
  /** a member's cells: its element's hue mixed into `toneBase`, strong (portrait) or faint (rows) */
  toneBase: string
  tones: [portrait: number, row: number]
  /** the title's and labels' type (a serif), else the sheet's sans */
  titleFont?: string
  /** every text's type (a monospace), else the sheet's sans */
  font?: string
  /** the header and label cells' text, else `text` */
  headText?: string
  /** a canvas filter on the faces and splash art */
  faceFilter?: string
  /** a bar of the member's element along its portrait's or row's edge */
  accentBar?: boolean
  /** spreadsheet margins: column letters above, row numbers beside */
  ledger?: boolean
  /** a share's bar beside its number */
  shareBars?: boolean
  /** the bars' color, else each member's element */
  barColor?: string
  /** the rotation as the members' chips (their faces), else as one line of text */
  chips?: boolean
  /** the tables' corners */
  radius?: number
  /** soft lights over the page: where (0…1 of the picture), how wide, and their color */
  glows?: { x: number; y: number; r: number; color: string }[]
  /** a faint dot grain over the page (paper) */
  grain?: boolean
  /** a glow on the scoreboard's figures */
  figureGlow?: string
}

/** `hex` mixed into `base` by `amount` (0: base, 1: hex) */
export function mix(hex: string, base: string, amount: number) {
  const parse = (c: string) => {
    const v = Number.parseInt(c.replace('#', '').slice(0, 6), 16)
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
  }
  const a = parse(hex)
  const b = parse(base)
  const m = a.map((c, i) => Math.round(b[i] + (c - b[i]) * amount))
  return `rgb(${m[0]}, ${m[1]}, ${m[2]})`
}

const MONO =
  'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace'
const SERIF =
  '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif'

export const KQM_SHEET_THEMES = {
  paper: {
    layout: 'columns',
    dark: false,
    page: '#e8ecf3',
    head: '#d7deea',
    cell: '#f8f9fc',
    grid: 'rgba(78, 96, 128, 0.55)',
    gridWidth: 1.5,
    text: '#1c2331',
    muted: 'rgba(28, 35, 49, 0.5)',
    track: 'rgba(78, 96, 128, 0.16)',
    toneBase: '#ffffff',
    tones: [0.34, 0.16],
  },
  graphite: {
    layout: 'columns',
    dark: true,
    page: '#0e0f12',
    head: '#22242a',
    cell: '#15161a',
    grid: 'rgba(236, 229, 216, 0.16)',
    gridWidth: 1.5,
    text: '#ece5d8',
    muted: 'rgba(236, 229, 216, 0.5)',
    track: 'rgba(236, 229, 216, 0.1)',
    toneBase: '#15161a',
    tones: [0.3, 0.12],
    accentBar: true,
  },
  ledger: {
    layout: 'roster',
    dark: false,
    page: '#ffffff',
    head: '#e6f2ea',
    cell: '#ffffff',
    zebra: '#f8f9fa',
    grid: '#c9ced4',
    gridWidth: 1,
    text: '#202124',
    muted: '#80868b',
    track: 'rgba(32, 33, 36, 0.1)',
    toneBase: '#ffffff',
    tones: [0.22, 0.08],
    ledger: true,
    shareBars: true,
  },
  midnight: {
    layout: 'roster',
    dark: true,
    page: '#0a1120',
    head: '#16223b',
    cell: '#0f1829',
    zebra: '#121c31',
    grid: 'rgba(148, 170, 210, 0.2)',
    gridWidth: 1.25,
    text: '#e6edf7',
    muted: 'rgba(230, 237, 247, 0.55)',
    track: 'rgba(148, 170, 210, 0.15)',
    toneBase: '#0f1829',
    tones: [0.32, 0.1],
    accentBar: true,
    shareBars: true,
  },
  sakura: {
    layout: 'roster',
    dark: false,
    page: '#fff3f6',
    head: '#fde1e9',
    cell: '#ffffff',
    zebra: '#fff8fa',
    grid: '#f3c6d3',
    gridWidth: 1,
    text: '#4a2533',
    muted: 'rgba(74, 37, 51, 0.5)',
    track: 'rgba(74, 37, 51, 0.1)',
    toneBase: '#ffffff',
    tones: [0.26, 0.1],
    shareBars: true,
    radius: 18,
  },
  parchment: {
    layout: 'matrix',
    dark: false,
    page: '#f2e8d5',
    head: '#e4d3b0',
    cell: '#fbf6ea',
    grid: 'rgba(110, 80, 40, 0.42)',
    gridWidth: 1.5,
    text: '#3a2a17',
    muted: 'rgba(58, 42, 23, 0.55)',
    track: 'rgba(110, 80, 40, 0.14)',
    toneBase: '#fbf6ea',
    tones: [0.3, 0.12],
    titleFont: SERIF,
    shareBars: true,
    grain: true,
  },
  abyss: {
    layout: 'matrix',
    dark: true,
    page: '#0c0a15',
    head: '#1d1733',
    cell: '#130f22',
    grid: 'rgba(190, 160, 255, 0.18)',
    gridWidth: 1.25,
    text: '#ece6ff',
    muted: 'rgba(236, 230, 255, 0.55)',
    track: 'rgba(190, 160, 255, 0.14)',
    toneBase: '#130f22',
    tones: [0.34, 0.12],
    accentBar: true,
    shareBars: true,
  },
  ember: {
    layout: 'scoreboard',
    dark: true,
    page: '#141010',
    head: '#221a16',
    cell: '#181312',
    grid: 'rgba(255, 150, 90, 0.25)',
    gridWidth: 1,
    text: '#fbeee6',
    muted: 'rgba(251, 238, 230, 0.55)',
    track: 'rgba(255, 150, 90, 0.15)',
    toneBase: '#181312',
    tones: [0.3, 0.1],
    accentBar: true,
    shareBars: true,
    chips: true,
    glows: [{ x: 1, y: 0, r: 760, color: 'rgba(255, 120, 40, 0.2)' }],
  },
  glass: {
    layout: 'hero',
    dark: true,
    page: '#0d0f18',
    head: 'rgba(255, 255, 255, 0.07)',
    cell: 'rgba(255, 255, 255, 0.03)',
    grid: 'rgba(255, 255, 255, 0.12)',
    gridWidth: 1,
    text: '#f1f3ff',
    muted: 'rgba(241, 243, 255, 0.55)',
    track: 'rgba(255, 255, 255, 0.1)',
    toneBase: '#0d0f18',
    tones: [0.24, 0.07],
    shareBars: true,
    chips: true,
    radius: 16,
    glows: [
      { x: 0, y: 0, r: 900, color: 'rgba(160, 120, 255, 0.25)' },
      { x: 1, y: 1, r: 760, color: 'rgba(80, 200, 255, 0.18)' },
    ],
  },
  bento: {
    layout: 'bento',
    dark: false,
    page: '#f4f1fb',
    head: '#ebe6f7',
    cell: '#ffffff',
    grid: '#ddd6ef',
    gridWidth: 1,
    text: '#2a2340',
    muted: 'rgba(42, 35, 64, 0.55)',
    track: 'rgba(42, 35, 64, 0.1)',
    toneBase: '#ffffff',
    tones: [0.3, 0.12],
    shareBars: true,
    chips: true,
    radius: 18,
  },
  terminal: {
    layout: 'roster',
    dark: true,
    page: '#050a06',
    head: '#0d2112',
    cell: '#070d08',
    zebra: '#0a150c',
    grid: 'rgba(110, 255, 150, 0.32)',
    gridWidth: 1,
    text: '#dcffe6',
    headText: '#8dffa8',
    muted: '#74e892',
    track: 'rgba(110, 255, 150, 0.16)',
    toneBase: '#070d08',
    tones: [0.14, 0.04],
    font: MONO,
    titleFont: MONO,
    shareBars: true,
    barColor: '#5dff86',
    faceFilter: 'grayscale(0.45) sepia(0.3) hue-rotate(65deg) saturate(1.25)',
  },
  neon: {
    layout: 'scoreboard',
    dark: true,
    page: '#07060d',
    head: '#13101f',
    cell: '#0b0915',
    grid: 'rgba(0, 230, 255, 0.28)',
    gridWidth: 1,
    text: '#f2f0ff',
    muted: 'rgba(0, 230, 255, 0.75)',
    track: 'rgba(255, 60, 180, 0.15)',
    toneBase: '#0b0915',
    tones: [0.3, 0.1],
    accentBar: true,
    shareBars: true,
    barColor: '#ff3cb4',
    chips: true,
    glows: [
      { x: 0.85, y: -0.1, r: 760, color: 'rgba(255, 60, 180, 0.22)' },
      { x: 0, y: 1.1, r: 760, color: 'rgba(0, 230, 255, 0.18)' },
    ],
    figureGlow: 'rgba(0, 230, 255, 0.55)',
  },
  lantern: {
    layout: 'banner',
    dark: true,
    page: '#2a0c0c',
    head: '#3d1414',
    cell: '#311010',
    grid: 'rgba(240, 190, 100, 0.4)',
    gridWidth: 1,
    text: '#f6e3c2',
    headText: '#f0be64',
    muted: 'rgba(246, 227, 194, 0.6)',
    track: 'rgba(240, 190, 100, 0.15)',
    toneBase: '#311010',
    tones: [0.22, 0.06],
    titleFont: SERIF,
    shareBars: true,
    barColor: '#f0be64',
    chips: true,
    glows: [{ x: 0.5, y: 0, r: 900, color: 'rgba(255, 190, 90, 0.16)' }],
  },
  breeze: {
    layout: 'banner',
    dark: false,
    page: '#eaf7f6',
    head: '#cfeeea',
    cell: '#ffffff',
    grid: 'rgba(40, 130, 125, 0.4)',
    gridWidth: 1,
    text: '#123b39',
    muted: 'rgba(18, 59, 57, 0.55)',
    track: 'rgba(18, 59, 57, 0.1)',
    toneBase: '#ffffff',
    tones: [0.26, 0.1],
    shareBars: true,
    barColor: '#2a9d8f',
    chips: true,
    radius: 12,
  },
} satisfies Record<string, KqmSheetTheme>

export type KqmSheetThemeId = keyof typeof KQM_SHEET_THEMES
export const KQM_SHEET_THEME_IDS = Object.keys(
  KQM_SHEET_THEMES
) as KqmSheetThemeId[]
export const isKqmSheetTheme = (id: unknown): id is KqmSheetThemeId =>
  typeof id === 'string' && id in KQM_SHEET_THEMES
export const kqmSheetTheme = (id: KqmSheetThemeId): KqmSheetTheme =>
  KQM_SHEET_THEMES[id]
