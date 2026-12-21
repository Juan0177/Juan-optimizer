/**
 * The character solver on a member's rotation target, on a real export: its best build against
 * the current one, and against brute force on a small pool. MT_DB=<db json> MT_TEAM=<team id>
 * MT_MEMBER=<character key>
 */
import { readFileSync } from 'node:fs'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
  type MainStatKey,
  type SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import { describe, expect, it } from 'vitest'
import { evaluateNodes } from '../evaluate'
import { memberRotationTarget } from '../memberTarget'
import { optimizeTeam } from '../solve'
import { clearTeamOptSolveMemo } from '../solveMemo'

const file = process.env['MT_DB']
describe.skipIf(!file)('solver on a member rotation target', () => {
  it('finds a build at least as good as the current one', () => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.importGOOD(JSON.parse(readFileSync(file!, 'utf8')), false, false, false)
    const teamId = process.env['MT_TEAM']!
    const ck = process.env['MT_MEMBER'] as CharacterKey
    const teamOpt = db.teams.get(teamId)!.teamOpt!
    const target = memberRotationTarget(db, teamId, 'F', ck, teamOpt)!
    const member = teamOptMembers(db, teamId).find(
      (m) => m.characterKey === ck
    )!
    const current = Object.values(member.artifactIds)
      .map((id) => (id ? db.arts.get(id) : undefined))
      .filter((a): a is ICachedArtifact => !!a)
    const [currentValue] = evaluateNodes([target.team], current, 0)
    console.log(
      `current: ${currentValue.toFixed(0)} (${current.map((a) => `${a.slotKey}:${a.setKey}:${a.mainStatKey}:+${a.level}`).join(' ')})`
    )
    const solve = (pool: ICachedArtifact[]) => {
      const setup = preprocess({
        arts: compactArtifacts(pool, 0, false),
        optimizationTarget: target.team,
        constraints: [],
        exclusion: {},
        topN: 3,
        plotBase: undefined,
      } as never)
      return solveLocal(setup, {})
    }
    const all = db.arts.values.filter(
      (a) => a.level === 20
    ) as ICachedArtifact[]
    let t = performance.now()
    const best = solve(all)
    console.log(
      `solver, ${all.length} pieces: ${best.builds.map((b) => b.value.toFixed(0)).join(', ')} in ${(performance.now() - t).toFixed(0)} ms`
    )
    const [bestEval] = evaluateNodes(
      [target.team],
      best.builds[0].artifactIds.map(
        (id) => db.arts.get(id)!
      ) as ICachedArtifact[],
      0
    )
    console.log(`its build evaluated: ${bestEval.toFixed(0)}`)
    // a small pool: the current pieces and three more per slot, every build tried
    const small = allArtifactSlotKeys.flatMap((slot) => [
      ...current.filter((a) => a.slotKey === slot),
      ...all
        .filter((a) => a.slotKey === slot && !current.includes(a))
        .slice(0, 3),
    ])
    t = performance.now()
    const smallBest = solve(small)
    let brute = Number.NEGATIVE_INFINITY
    const bySlot = allArtifactSlotKeys.map((s) =>
      small.filter((a) => a.slotKey === s)
    )
    const rec = (i: number, picked: ICachedArtifact[]) => {
      if (i === bySlot.length) {
        const [v] = evaluateNodes([target.team], picked, 0)
        if (v > brute) brute = v
        return
      }
      for (const a of bySlot[i]) rec(i + 1, [...picked, a])
    }
    rec(0, [])
    console.log(
      `small pool: solver ${smallBest.builds[0]?.value.toFixed(0)}, brute force ${brute.toFixed(0)}`
    )
  })
})

it.skipIf(!process.env['TEAM_BENCH'])(
  'Ayaka and Shenhe inventory search',
  async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const loadoutData = []
    for (const [key, weapon] of [
      ['KamisatoAyaka', 'MistsplitterReforged'],
      ['Shenhe', 'CalamityQueller'],
    ] as const) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      })
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: charKeyToLocCharKey(key),
        lock: false,
      })
      loadoutData.push({ teamCharId: database.teamChars.new(key) })
    }
    const teamId = database.teams.new({
      loadoutData: loadoutData as LoadoutDatum[],
    })
    const sets = [
      'GladiatorsFinale',
      'BlizzardStrayer',
      'NoblesseOblige',
      'EmblemOfSeveredFate',
      'ShimenawasReminiscence',
      'WanderersTroupe',
    ] as const
    const mains: Record<string, MainStatKey[]> = {
      flower: ['hp'],
      plume: ['atk'],
      sands: ['atk_', 'enerRech_'],
      goblet: ['atk_', 'cryo_dmg_'],
      circlet: ['critRate_', 'critDMG_', 'atk_'],
    }
    const rolls: [SubstatKey, number[]][] = [
      ['atk_', [5.8, 11.7, 17.5]],
      ['critRate_', [3.9, 7.8, 11.7]],
      ['critDMG_', [7.8, 15.5, 23.3]],
      ['enerRech_', [6.5, 13, 19.4]],
      ['atk', [19, 39, 58]],
      ['eleMas', [23, 47, 70]],
    ]
    let seed = 47
    const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n
    for (const slotKey of allArtifactSlotKeys)
      for (let i = 0; i < 60; i++) {
        const mainStatKey = mains[slotKey][next(mains[slotKey].length)]
        const choices = rolls.filter(([key]) => key !== mainStatKey)
        const substats = Array.from({ length: 4 }, () => {
          const [key, values] = choices.splice(next(choices.length), 1)[0]
          return { key, value: values[next(values.length)] }
        })
        database.arts.new({
          setKey: sets[next(sets.length)],
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey,
          substats,
          location: '',
          lock: false,
        })
      }
    expect(database.arts.values).toHaveLength(300)
    const times: number[][] = [[], []]
    for (let round = 0; round < 6; round++)
      for (const fullSearch of round % 2 ? [true, false] : [false, true]) {
        clearTeamOptSolveMemo()
        let solves = 0,
          tested = 0
        const start = performance.now()
        const result = await optimizeTeam({
          database,
          teamId,
          gender: 'F',
          teamOpt: {
            ...initTeamOpt(),
            fullSearch,
            optimizeWeapons: false,
            attacks: {
              KamisatoAyaka: [
                { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
                { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
              ],
              Shenhe: [
                { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
              ],
            },
          },
          solve: async ({
            arts,
            objective,
            constraints,
            exclusion,
            mainStatAssumptionLevel,
            topN = 1,
          }) => {
            const setup = preprocess({
              arts: compactArtifacts(arts, mainStatAssumptionLevel, false),
              optimizationTarget: objective,
              constraints,
              exclusion,
              topN,
            })
            const found = solveLocal(setup, exclusion)
            solves++
            tested += found.tested
            return found.builds[0]
          },
        })
        const elapsed = performance.now() - start
        if (round) times[Number(fullSearch)].push(Math.round(elapsed))
        expect(result?.after.unmet).toEqual({})
        expect(result!.after.total).toBeCloseTo(320151.25556456647, 6)
        expect(
          new Set(
            Object.values(result!.builds).flatMap((b) => Object.values(b!))
          ).size
        ).toBe(10)
        console.log(
          JSON.stringify({
            round,
            fullSearch,
            solves,
            tested,
            total: result!.after.total,
            elapsed,
          })
        )
      }
    clearTeamOptSolveMemo()
    console.log(
      'Quick / Full medians (ms)',
      times.map((t) => t.sort((a, b) => a - b)[2])
    )
  }
)
