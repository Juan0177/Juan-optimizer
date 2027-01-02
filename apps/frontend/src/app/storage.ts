import { openAppStorage } from '@genshin-optimizer/common/database'
import { currentBuild } from './updateCheck'

/**
 * localStorage keys that stay there when the data move to IndexedDB: this device's settings and
 * drafts, which the app reads straight from localStorage. Everything else is the database's
 * (artifacts, characters, teams, results, the other database slots...) and moves.
 * A new setting kept in localStorage belongs in this list.
 */
const KEEP_LOCAL_KEYS = new Set([
  'GONewTabDetection',
  'i18nextLng',
  'stellar-notrack',
  'stellar-usage',
  'stellar-guides',
  'stellar-usage-url',
  'GOGettingStartedHidden',
  'GOEnkaUid',
  'artifactSetOrder',
  'go_opt_gpu',
  'go_tab_died',
  'snow_effect_enabled',
  'snow_intensity',
  'share_style',
  // (its key before v1.120: read once more)
  'share_sheet_theme',
  'timeline_energy',
  'timeline_groups',
  'timeline_open_learned',
  'kqm_talents_last',
  'kqm_share_tip_seen',
  'kqmVersionSearchSeconds',
  'notice_timed_er',
  'num_opt_workers',
  // (i18next's check that localStorage works: written and removed at once)
  'i18next.translate.boo',
])
const KEEP_LOCAL_PREFIXES = [
  'infoShown_',
  'go_tcFrom_',
  'gi.characterPicker.',
  'kqmRunning:',
  'teamOptRotation',
  'teamOpt.',
]
const KEEP_LOCAL_SUFFIXES = ['_filtersOpen', '_moreFilters']

export function keepLocal(key: string) {
  return (
    KEEP_LOCAL_KEYS.has(key) ||
    KEEP_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
    KEEP_LOCAL_SUFFIXES.some((suffix) => key.endsWith(suffix))
  )
}

/** Runs' results: the app opens without one that can't be read */
export const isSpare = (key: string) =>
  key.startsWith('teamOptRun_') || key.startsWith('teamKqmRun_')

/** Opens the app's data (moving them out of localStorage the first time) */
export function openStorage(onSlow: (error: Error) => void) {
  return openAppStorage({
    name: 'juan-optimizer', // juanlab
    keepLocal,
    newTabKey: 'GONewTabDetection',
    build: currentBuild,
    onSlow,
    isSpare,
  })
}
