import {
  useDataEntryBase,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { versionsOf } from './kqmVersions'
import { memberName } from './ui'
import { savedRunSummary } from './useKqmRun'
import type { VersionSort } from './VersionsFilters'
import type { VersionRow } from './versionRows'
import { rowOf } from './versionRows'

const byDps = (a: VersionRow, b: VersionRow) =>
  (b.value ?? -1) - (a.value ?? -1)

/** The original and its variants, as rows (made again when any team or result changes) */
export function useVersionRows(rootId: string) {
  const database = useDatabase()
  const teamsDirty = useDataManagerValues(database.teams)
  const results = useDataEntryBase(database.teamKqmResults)
  const rows = useMemo(() => {
    const rootName = database.teams.get(rootId)?.name ?? ''
    const versions = versionsOf(database, rootId)
      .map((id) => rowOf(database, id, rootName))
      .sort(byDps)
    return { root: rowOf(database, rootId, rootName), versions }
  }, [database, rootId, teamsDirty, results])
  const all = useMemo(() => [rows.root, ...rows.versions], [rows])

  // (a result found before runs were kept in brief: briefed once, after the panel shows)
  const unsummed = all
    .filter((r) => !r.summary)
    .map((r) => r.id)
    .join()
  useEffect(() => {
    if (!unsummed) return undefined
    const timer = setTimeout(() => {
      for (const id of unsummed.split(',')) {
        const summary = savedRunSummary(database, id)
        if (summary) database.teamKqmResults.setSummary(id, summary)
      }
    }, 50)
    return () => clearTimeout(timer)
  }, [database, unsummed])
  return { ...rows, all }
}

/** Each team's place in the family by DPS, and the best one's DPS */
export function useVersionRanks(all: readonly VersionRow[]) {
  return useMemo(() => {
    const scored = all.filter((r) => r.value !== undefined).sort(byDps)
    return {
      rankOf: new Map(scored.map((r, i) => [r.id, i + 1])),
      maxDps: scored[0]?.value,
    }
  }, [all])
}

/** What the list is narrowed to and its order, and the rows left */
export function useVersionFilters(all: readonly VersionRow[]) {
  const { t } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const [query, setQuery] = useState('')
  const [picks, setPicks] = useState<CharacterKey[]>([])
  const [sort, setSort] = useState<VersionSort>('dps')

  const characters = useMemo(() => {
    if (all.length < 3) return []
    const counts = new Map<CharacterKey, number>()
    for (const { members } of all)
      for (const k of members) counts.set(k, (counts.get(k) ?? 0) + 1)
    const inRoot = (k: CharacterKey) => Number(all[0].members.includes(k))
    return [...counts]
      .filter(([, count]) => count < all.length)
      .sort(
        ([a, n], [b, m]) => m - n || inRoot(a) - inRoot(b) || a.localeCompare(b)
      )
      .map(([key, count]) => ({ key, count }))
  }, [all])
  const picked = useMemo(
    () => picks.filter((k) => characters.some((c) => c.key === k)),
    [picks, characters]
  )

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase()
    const isLike = (text: string) => text.toLowerCase().includes(words)
    const left = all.filter(
      (r) =>
        picked.every((k) => r.members.includes(k)) &&
        (!words ||
          isLike(r.name) ||
          r.members.some((k) => isLike(k) || isLike(memberName(t, k, gender))))
    )
    // (`all` has the original first, then the best: those without a run stay in that order)
    return sort === 'dps' ? [...left].sort(byDps) : left
  }, [all, picked, query, sort, t, gender])

  return {
    query,
    setQuery,
    sort,
    setSort,
    characters,
    picked,
    togglePick: (key: CharacterKey) =>
      setPicks((now) =>
        now.includes(key) ? now.filter((k) => k !== key) : [...now, key]
      ),
    clear: () => {
      setQuery('')
      setPicks([])
    },
    isNarrowed: !!query.trim() || picked.length > 0,
    shown,
  }
}
