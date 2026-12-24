// juanlab: find the best teams, the first screening on the whole library
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { candidateTeams } from './candidates'
import { memberConstellation } from './memberSource'
import { rotationFor } from './rotationFor'
import { loadRotationLibrary } from './rotationLibrary'
import { testDatabase, testNames } from './testTeams'

const mains: CharacterKey[] = [
  'HuTao',
  'Neuvillette',
  'RaidenShogun',
  'Arlecchino',
  'Mavuika',
]

describe('candidateTeams, the best teams of the library', () => {
  it.each(
    mains
  )('%s: none of its ten best is left out for its score', async (main) => {
    const library = await loadRotationLibrary()
    const { database, team } = testDatabase()
    // (with no members: one would be owned, at C0)
    const openTeamId = team([])
    const entries = Object.values(library[main]!).flat()
    const count = new Map<CharacterKey, number>()
    for (const r of entries)
      for (const k of r.members)
        if (charKeyToLocCharKey(k) !== charKeyToLocCharKey(main))
          count.set(k, (count.get(k) ?? 0) + 1)
    const pool = [...count]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 45)
      .map(([k]) => k)
    const cons = (k: CharacterKey) => memberConstellation(database, k)
    const best = new Map<string, { members: CharacterKey[]; dps: number }>()
    for (const { members, constellations, dps } of entries) {
      if (!members.every((k) => k === main || pool.includes(k))) continue
      if (members.some((k) => (constellations[k] ?? 0) > cons(k))) continue
      const id = [...members].sort().join('|')
      if (dps > (best.get(id)?.dps ?? 0)) best.set(id, { members, dps })
    }
    const top = [...best.values()].sort((a, b) => b.dps - a.dps).slice(0, 10)
    const args = {
      database,
      openTeamId,
      main,
      library,
      names: testNames(),
    }
    const out = await candidateTeams({ ...args, pool, locked: [], limit: 40 })
    const rows = top.map(({ members, dps }) => {
      const found = out.candidates.find((c) =>
        members.every((k) => c.members.includes(k))
      )
      const constellations = Object.fromEntries(
        members.map((k) => [k, cons(k)])
      )
      const own = rotationFor({
        ...args,
        members: [main, ...members.filter((k) => k !== main)],
        constellations,
      })
      const plays = own && own.kind !== 'adapted'
      return {
        team: members.join('|'),
        dps: Math.round(dps),
        result: found
          ? found.rotation.kind
          : plays
            ? 'missing: low score'
            : 'missing: refused replay',
      }
    })
    if (process.env['BEST_TEAMS_TABLE'])
      console.log(
        `TABLE ${main} of ${best.size}; ${out.candidates.length} candidates, ${out.ready} ready, ${out.conflicts} conflicts\n${rows.map((r) => `TABLE ${r.team} ${r.dps} ${r.result}`).join('\n')}`
      )
    expect(rows).toHaveLength(10)
    expect(rows.filter((r) => r.result === 'missing: low score')).toEqual([])
  }, 120000)
})
