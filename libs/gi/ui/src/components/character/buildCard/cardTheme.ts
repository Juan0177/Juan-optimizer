import { getThemeChoice } from '@genshin-optimizer/gi/theme'

/**
 * juanlab: the dark share pictures' colours (team card, weapon/set/constellation charts,
 * investments), per site theme. The theme is read once: changing it reloads the page. The Stellar
 * theme keeps Stellar's own picture colours exactly; JuanLab Night and Genshin Optimizer use theirs
 * (the light KQM and versions cards are neutral and stay as they are).
 *
 * plain*: the investments picture's ground, without the accent's glow (Stellar's graphite; our
 * themes' night). raisedHex: its raised constellations' figures.
 *
 * Colours as "r, g, b" (for `rgba(${…}, a)`) or as hex.
 */
const PALETTES = {
  stellar: {
    night: '14, 16, 32',
    text: '236, 229, 216',
    bright: '245, 238, 222',
    pale: '246, 241, 232',
    shade: '6, 6, 10',
    shadeSoft: '10, 10, 14',
    shadeTile: '14, 14, 20',
    shadeLine: '12, 12, 16',
    ink: '27, 25, 20',
    accent: '211, 188, 142',
    accentLight: '230, 213, 177',
    nightHex: '#0e1020',
    textHex: '#ece5d8',
    titleHex: '#f5f0e6',
    accentHex: '#d3bc8e',
    accentLightHex: '#e6d5b1',
    accentPaleHex: '#f4e3bc',
    barTextHex: '#1b1914',
    groundTopHex: '#15161d',
    groundBottomHex: '#1f2029',
    plainTopHex: '#0e0e11',
    plainBottomHex: '#1a1a1d',
    raisedHex: '#fbf8f2',
  },
  juanlab: {
    night: '11, 16, 27',
    text: '237, 245, 255',
    bright: '243, 248, 255',
    pale: '246, 250, 255',
    shade: '4, 6, 12',
    shadeSoft: '6, 8, 16',
    shadeTile: '11, 16, 27',
    shadeLine: '6, 8, 16',
    ink: '11, 16, 27',
    accent: '245, 215, 135',
    accentLight: '249, 228, 168',
    nightHex: '#0b101b',
    textHex: '#edf5ff',
    titleHex: '#f4f8ff',
    accentHex: '#f5d787',
    accentLightHex: '#f9e4a8',
    accentPaleHex: '#fcefc9',
    barTextHex: '#0b101b',
    groundTopHex: '#0f1626',
    groundBottomHex: '#151e31',
    plainTopHex: '#0b101b',
    plainBottomHex: '#151e31',
    raisedHex: '#f6faff',
  },
  go: {
    night: '12, 16, 32',
    text: '255, 255, 255',
    bright: '246, 249, 255',
    pale: '248, 250, 255',
    shade: '8, 11, 23',
    shadeSoft: '10, 14, 28',
    shadeTile: '12, 16, 32',
    shadeLine: '8, 11, 23',
    ink: '12, 16, 32',
    accent: '90, 170, 240',
    accentLight: '134, 193, 245',
    nightHex: '#0c1020',
    textHex: '#ffffff',
    titleHex: '#ffffff',
    accentHex: '#5aaaf0',
    accentLightHex: '#86c1f5',
    accentPaleHex: '#cfe6fb',
    barTextHex: '#0c1020',
    groundTopHex: '#172032',
    groundBottomHex: '#1b263b',
    plainTopHex: '#0c1020',
    plainBottomHex: '#1b263b',
    raisedHex: '#f8faff',
  },
} as const

export type CardPalette = (typeof PALETTES)[keyof typeof PALETTES]

/** The current theme's picture colours */
export const CARD: CardPalette = PALETTES[getThemeChoice()] ?? PALETTES.stellar
