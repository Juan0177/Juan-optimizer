import type { PageName } from './names'

const TOP: Record<string, PageName> = {
  '': 'home',
  characters: 'characters',
  teams: 'teams',
  artifacts: 'artifacts',
  weapons: 'weapons',
  archive: 'archive',
  scanner: 'scanner',
  tools: 'tools',
  doc: 'doc',
  setting: 'setting',
  mcp: 'mcp',
}
const TEAM: Record<string, PageName> = {
  optimize: 'team-optimize',
  kqm: 'team-kqm',
}
const MEMBER: Record<string, PageName> = {
  talent: 'member-talent',
  optimize: 'member-optimize',
  upopt: 'member-upopt',
}

/** Which page an address of the app is: its kind only, never whose or which team */
export function pageName(pathname: string): PageName {
  const [page = '', id, part, tab] = pathname.split('/').filter(Boolean)
  if (page === 'characters' && id) return 'character'
  if (page === 't') return id?.includes('-') ? 'team-guide' : 'team-short-link'
  if (page !== 'teams' || !id) return TOP[page] ?? 'other'
  if (id === 'import') return 'team-link'
  if (!part) return 'team'
  return TEAM[part] ?? MEMBER[tab ?? ''] ?? 'member'
}
