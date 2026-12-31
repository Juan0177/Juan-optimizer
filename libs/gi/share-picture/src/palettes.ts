/** The share pictures' colors: any of them goes with any layout */
export type SharePalette = {
  dark: boolean
  /** the picture's ground */
  page: string
  /** cards, rows and cells on it */
  panel: string
  /** header and label cells, chips without a member */
  head: string
  /** cell borders and hairlines */
  line: string
  text: string
  /** labels and secondary figures */
  muted: string
  /** the one color that is not a member's: a ranking's bars, the first place */
  accent: string
  /** how much of a member's element color is mixed into `panel`: its portrait, its cells */
  tints: readonly [portrait: number, cell: number]
}

const LIGHT = { dark: false, tints: [0.4, 0.13] } as const
const DARK = { dark: true, tints: [0.36, 0.1] } as const

const FIXED = {
  paper: {
    ...LIGHT,
    page: '#e6ebf4',
    panel: '#fafbfe',
    head: '#d5deec',
    line: '#aebbd0',
    text: '#1a2233',
    muted: '#566176',
    accent: '#3564c4',
  },
  snow: {
    ...LIGHT,
    page: '#f3f4f6',
    panel: '#ffffff',
    head: '#e8eaee',
    line: '#cfd3da',
    text: '#15171c',
    muted: '#5c626e',
    accent: '#3a404c',
  },
  parchment: {
    ...LIGHT,
    page: '#efe3cc',
    panel: '#fcf7ea',
    head: '#e3d2ae',
    line: '#c9b083',
    text: '#35271a',
    muted: '#725b38',
    accent: '#9a5a1b',
  },
  sakura: {
    ...LIGHT,
    page: '#fce6ec',
    panel: '#fffafb',
    head: '#f8d0dc',
    line: '#e6acbd',
    text: '#43202d',
    muted: '#8a5366',
    accent: '#c9406d',
  },
  breeze: {
    ...LIGHT,
    page: '#dcf1ed',
    panel: '#f8fefc',
    head: '#bfe5de',
    line: '#92c8bf',
    text: '#0f3636',
    muted: '#43706d',
    accent: '#138275',
  },
  lavender: {
    ...LIGHT,
    page: '#e8e4f7',
    panel: '#fbfaff',
    head: '#d6cff0',
    line: '#b8aedf',
    text: '#251f42',
    muted: '#625a85',
    accent: '#6446cc',
  },
  graphite: {
    ...DARK,
    page: '#0f1013',
    panel: '#1a1b20',
    head: '#26282f',
    line: '#363942',
    text: '#f3efe6',
    muted: '#a5a29b',
    accent: '#e9e1d2',
  },
  midnight: {
    ...DARK,
    page: '#0a1222',
    panel: '#131f36',
    head: '#1d2e4d',
    line: '#2d4166',
    text: '#eaf1fc',
    muted: '#98aac9',
    accent: '#6fa8ff',
  },
  abyss: {
    ...DARK,
    page: '#100c1d',
    panel: '#1b1531',
    head: '#292047',
    line: '#3d3165',
    text: '#f0eaff',
    muted: '#ab9fcd',
    accent: '#ab8dff',
  },
  forest: {
    ...DARK,
    page: '#07110b',
    panel: '#0f1e15',
    head: '#183222',
    line: '#274c34',
    text: '#e4f8ea',
    muted: '#8cba9c',
    accent: '#5fdc89',
  },
  ember: {
    ...DARK,
    page: '#160f0b',
    panel: '#241812',
    head: '#36241a',
    line: '#4f3627',
    text: '#fdefe5',
    muted: '#c4a18c',
    accent: '#ff9850',
  },
  lantern: {
    ...DARK,
    page: '#220a0c',
    panel: '#341215',
    head: '#4a1a1d',
    line: '#6d2e2b',
    text: '#fcead0',
    muted: '#d2a789',
    accent: '#f2be62',
  },
} satisfies Record<string, SharePalette>

/** The palettes in the picker's order: light ones, then dark; last of each, the element's own */
export const SHARE_COLOR_IDS = [
  'paper',
  'snow',
  'parchment',
  'sakura',
  'breeze',
  'lavender',
  'elementLight',
  'graphite',
  'midnight',
  'abyss',
  'forest',
  'ember',
  'lantern',
  'elementDark',
] as const
export type ShareColorId = (typeof SHARE_COLOR_IDS)[number]
export const isShareColor = (id: unknown): id is ShareColorId =>
  (SHARE_COLOR_IDS as readonly unknown[]).includes(id)

const channels = (hex: string) => {
  const v = Number.parseInt(hex.slice(1, 7), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

/** `hex` mixed into `base` by `amount` (0: base, 1: hex) */
export function mix(hex: string, base: string, amount: number) {
  const a = channels(hex)
  const b = channels(base)
  return `#${a
    .map((c, i) =>
      Math.round(b[i] + (c - b[i]) * amount)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

/** `color` with an alpha */
export const fade = (color: string, alpha: number) =>
  `rgba(${channels(color).join(', ')}, ${alpha})`

/**
 * The picture's colors. The two "element" ones are made from the main damage dealer's element
 * color (`hue`).
 */
export function sharePalette(id: ShareColorId, hue: string): SharePalette {
  if (id === 'elementLight')
    return {
      ...LIGHT,
      page: mix(hue, '#ffffff', 0.24),
      panel: mix(hue, '#ffffff', 0.04),
      head: mix(hue, '#ffffff', 0.4),
      line: mix(hue, '#8c93a0', 0.5),
      text: mix(hue, '#14161c', 0.1),
      muted: mix(hue, '#3a3f4b', 0.14),
      accent: mix(hue, '#1b1d24', 0.62),
    }
  if (id === 'elementDark')
    return {
      ...DARK,
      page: mix(hue, '#0b0c0f', 0.08),
      panel: mix(hue, '#14151a', 0.13),
      head: mix(hue, '#191b21', 0.24),
      line: mix(hue, '#22242b', 0.36),
      text: mix(hue, '#ffffff', 0.08),
      muted: mix(hue, '#b9bdc7', 0.3),
      accent: mix(hue, '#ffffff', 0.86),
    }
  return FIXED[id]
}
