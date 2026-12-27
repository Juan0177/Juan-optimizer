import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmMemberStats } from '@genshin-optimizer/gi/ui'
import {
  BETA_KEYS,
  currentRelease,
  kqmOutOfCombatStats,
  statName,
} from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'

/*
 * The KQM sheet's data (KQM Theorycrafting's Share → Team card), shared with KQM Compare's card:
 * both draw the same sheet from the same figures
 */

/**
 * What made the picture and when, small in its corner (to check a shared picture against later):
 * "Stellar Optimizer v1.11.2 · 16 Nov 2026"
 */
export const shareStamp = (locale?: string) =>
  `Juan-optimizer (Stellar v${currentRelease.version}) · ${new Date().toLocaleDateString(
    // (English: the browser's, as ever; another language: that language's)
    locale && !locale.toLowerCase().startsWith('en') ? locale : undefined,
    { day: 'numeric', month: 'short', year: 'numeric' }
  )}`

/** The unreleased content (keys) among `keys`, each once */
export const betaOf = (keys: Iterable<string>) =>
  [...new Set(keys)].filter((k) => BETA_KEYS.has(k)).sort()

/** The unreleased content a team's builds rest on: a member, a build's weapon or sets */
export const betaOfBuilds = (
  members: { key: CharacterKey; build?: KqmBuild }[]
) =>
  betaOf(
    members.flatMap(({ key, build }) => [
      key,
      ...(build ? [build.weapon.key, ...Object.keys(build.sets)] : []),
    ])
  )

/**
 * The sheet's notes: KQM's standards, the talents and the artifacts' rolls the builds used.
 * `standard`: their name (KQM Standard, Good, Great, Mixed…); absent: not said
 */
export const kqmStandardNote = (
  t: TFunction,
  talents: number,
  standard?: string
) =>
  standard
    ? t('juanlab:card.standardRolls', {
        defaultValue:
          'KQM Standards · Talents {{talents}} · Artifacts: {{standard}}',
        standard,
        talents: `${talents}/${talents}/${talents}`,
      })
    : t('page_team:teamOpt.kqm.share.standard', {
        defaultValue: 'KQM Standards · Talents {{talents}}',
        talents: `${talents}/${talents}/${talents}`,
      })

/**
 * A member's block on the detailed sheet, under its weapon and sets: its artifacts' main stats and
 * its stats out of combat, as written (the site's language)
 */
export interface KqmCardDetails {
  mainsTitle: string
  statsTitle: string
  /** sands, goblet, circlet: the slot's name and its main stat */
  mains: { slot: string; stat: string }[]
  /** HP … the element's DMG Bonus; `was`: A's value where it differs (drawn "was → value") */
  stats: { label: string; value: string; was?: string }[]
}

/** Which sheet the KQM cards draw: the usual one, or with each member's stats */
export type KqmCardView = 'normal' | 'detailed'

/** The KQM cards' last view, in this browser (a per-viewer convenience) */
export const KQM_CARD_VIEW_KEY = 'juanlab-kqmCardView'

/** The KQM cards' view last picked in this browser; none (or no storage): the usual one */
export function readKqmCardView(): KqmCardView {
  try {
    return globalThis.localStorage?.getItem(KQM_CARD_VIEW_KEY) === 'detailed'
      ? 'detailed'
      : 'normal'
  } catch {
    return 'normal'
  }
}

/** Remembers the KQM cards' view in this browser (nothing when storage is off) */
export function writeKqmCardView(view: KqmCardView) {
  try {
    globalThis.localStorage?.setItem(KQM_CARD_VIEW_KEY, view)
  } catch {
    // (private window, blocked storage: the view is simply not remembered)
  }
}

/**
 * A KQM card's download name in a view: the usual one for Normal; Detailed adds "-detailed" (the
 * same in every language), so both views can be downloaded side by side
 */
export const kqmCardFileName = (name: string, view: KqmCardView) =>
  view === 'detailed' ? `${name}-detailed` : name

/** A member whose stats a detailed card shows: its build (none: no stats) and constellation */
export type KqmStatsMember = {
  key: CharacterKey
  build?: KqmBuild
  constellation: number
}

/**
 * The members' stats out of combat (`kqmOutOfCombatStats`), at the run's KQM talents, on the
 * database their result was computed on. A member whose calculation throws gets none (a warning in
 * the console): the card still opens, that member without its details
 */
export function kqmMembersStats(
  database: ArtCharDatabase,
  members: KqmStatsMember[],
  talent: number
): Partial<Record<CharacterKey, KqmMemberStats>> {
  const stats: Partial<Record<CharacterKey, KqmMemberStats>> = {}
  for (const { key, build, constellation } of members) {
    if (!build) continue
    try {
      const own = kqmOutOfCombatStats(database, key, build, {
        constellation,
        talent,
      })
      if (own) stats[key] = own
    } catch (error) {
      console.warn(`KQM card: no stats for ${key}`, error)
    }
  }
  return stats
}

/** A stat's official name in `t`'s language (the `keymap` namespace; else `statName`'s) */
const statLabel = (t: TFunction, key: string) =>
  t(`keymap:${key}`, { defaultValue: statName(key) })

/** A main stat's name; HP%, ATK% and DEF% keep their % (their names alone read as flat) */
const mainLabel = (t: TFunction, key: string) => {
  const name = statLabel(t, key)
  return ['hp_', 'atk_', 'def_'].includes(key) && !name.includes('%')
    ? `${name}%`
    : name
}

const statFormats = new Map<string, Intl.NumberFormat>()
/** A stat's value as written: % (fractions) with one decimal, flat values whole; grouped */
function statValue(key: string, value: number, locale = 'en') {
  const percent = key.endsWith('_')
  const id = `${locale}|${percent}`
  let format = statFormats.get(id)
  if (!format) {
    format = new Intl.NumberFormat(locale, {
      minimumFractionDigits: percent ? 1 : 0,
      maximumFractionDigits: percent ? 1 : 0,
      // (Italian groups 4 digits too: "2.315", as the game writes it; Intl.NumberFormat v3,
      // not in TypeScript's lib yet; an older browser reads it as `true`: "2315")
      useGrouping: 'always' as unknown as boolean,
    })
    statFormats.set(id, format)
  }
  return `${format.format(percent ? value * 100 : value)}${percent ? '%' : ''}`
}

/**
 * A member's block on the detailed sheet, from its stats out of combat: the three main stats and
 * the eight stats, named and written in `locale`'s language. `was`: the stats before a change
 * (KQM Compare's A); a row whose written value differs carries the one before.
 */
export function kqmCardDetails(
  t: TFunction,
  stats: KqmMemberStats,
  locale: string | undefined,
  was?: KqmMemberStats
): KqmCardDetails {
  const before = new Map(
    was?.stats.map(({ key, value }) => [key, statValue(key, value, locale)])
  )
  return {
    mainsTitle: t('page_team:teamOpt.card.mains', 'Main stats'),
    statsTitle: t(
      'page_team:teamOpt.card.outOfCombat',
      'Stats (out of combat)'
    ),
    mains: (['sands', 'goblet', 'circlet'] as const).map((slot) => ({
      slot: t(`page_team:teamOpt.kqm.${slot}`, {
        defaultValue: { sands: 'Sands', goblet: 'Goblet', circlet: 'Circlet' }[
          slot
        ],
      }),
      stat: mainLabel(t, stats.mains[slot]),
    })),
    stats: stats.stats.map(({ key, value }) => {
      const written = statValue(key, value, locale)
      const old = before.get(key)
      return {
        label: statLabel(t, key),
        value: written,
        ...(old !== undefined && old !== written ? { was: old } : {}),
      }
    }),
  }
}

export const ER_NOTE =
  "Out-of-combat stats: no conditional effects or teammates. The ER in the table is the rotation's."
