import { isShareColor, type ShareColorId } from './palettes'

/** The arrangements of a team's picture, in the picker's order */
export const TEAM_LAYOUT_IDS = [
  'sheet',
  'rows',
  'cards',
  'board',
  'spotlight',
  'lineup',
  'compact',
] as const
export type TeamLayoutId = (typeof TEAM_LAYOUT_IDS)[number]

/** Those of the picture comparing teams */
export const VERSIONS_LAYOUT_IDS = [
  'cards',
  'simple',
  'sheet',
  'ranking',
  'lineup',
  'compact',
] as const
export type VersionsLayoutId = (typeof VERSIONS_LAYOUT_IDS)[number]

/** How a share picture looks: its arrangement, and its colors (any with any) */
export type ShareStyle<L extends string = TeamLayoutId> = {
  layout: L
  colors: ShareColorId
  /** false: without the team's name */
  name?: boolean
}

/** What is kept on this device: a layout a picture, the rest for both */
export type SavedShareStyle = {
  team: TeamLayoutId
  versions: VersionsLayoutId
  colors: ShareColorId
  name: boolean
}
export const DEFAULT_SHARE_STYLE: SavedShareStyle = {
  team: 'sheet',
  versions: 'cards',
  colors: 'paper',
  name: true,
}

const STYLE_KEY = 'share_style'
/** The one pick for both (a theme) of before v1.120 */
const THEME_KEY = 'share_sheet_theme'
const FROM_THEME: Record<
  string,
  [TeamLayoutId, VersionsLayoutId, ShareColorId]
> = {
  graphite: ['sheet', 'cards', 'graphite'],
  ledger: ['rows', 'cards', 'snow'],
  midnight: ['rows', 'cards', 'midnight'],
  sakura: ['rows', 'cards', 'sakura'],
  terminal: ['rows', 'cards', 'forest'],
  ember: ['rows', 'cards', 'ember'],
  neon: ['rows', 'cards', 'abyss'],
  parchment: ['cards', 'cards', 'parchment'],
  abyss: ['cards', 'cards', 'abyss'],
  glass: ['spotlight', 'lineup', 'graphite'],
  bento: ['board', 'cards', 'lavender'],
  lantern: ['lineup', 'lineup', 'lantern'],
  breeze: ['lineup', 'lineup', 'breeze'],
}

const oneOf = <T extends string>(ids: readonly T[], id: unknown, or: T) =>
  (ids as readonly unknown[]).includes(id) ? (id as T) : or

export function readShareStyle(): SavedShareStyle {
  const base = DEFAULT_SHARE_STYLE
  try {
    const saved = localStorage.getItem(STYLE_KEY)
    if (saved) {
      const { team, versions, colors, name } = JSON.parse(saved)
      return {
        team: oneOf(TEAM_LAYOUT_IDS, team, base.team),
        versions: oneOf(VERSIONS_LAYOUT_IDS, versions, base.versions),
        colors: isShareColor(colors) ? colors : base.colors,
        name: name !== false,
      }
    }
    const old = FROM_THEME[localStorage.getItem(THEME_KEY) ?? '']
    if (old) return { ...base, team: old[0], versions: old[1], colors: old[2] }
  } catch {
    // (no storage, or not what was written)
  }
  return base
}

export function saveShareStyle(style: SavedShareStyle) {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify(style))
    localStorage.removeItem(THEME_KEY)
  } catch {
    // (kept for this visit only)
  }
}
