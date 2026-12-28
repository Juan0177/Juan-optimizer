/**
 * Two members trading the 4-piece sets they wear (player report: Team optimize suggested Shadow
 * Odette + ToM Anastasya, and ToM Odette + Shadow Anastasya dealt more). Here Noblesse Oblige's
 * party ATK and Gladiator's Finale, the pieces otherwise alike: from Noblesse on Ayaka, neither
 * member's own step moves. Gladiator's is worth less to Ayaka than the buff she would give up, and
 * Shenhe sees the buff as already there.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  LoadoutDatum,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { precompute } from '@genshin-optimizer/gi/wr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { teamOptArtValues } from '../evaluate'
import * as proof from '../proof'
import { meetsSetRules } from '../setRules'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { TeamOptResult, TeamOptSolver, TeamOptStep } from '../solveTypes'
import { TeamOptCancelled } from '../solveTypes'
import { optimizeAndCheck } from './teamOptCertificate'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'
const noblesse: ArtifactSetKey = 'NoblesseOblige'
const gladiators: ArtifactSetKey = 'GladiatorsFinale'
const mains: Record<ArtifactSlotKey, MainStatKey> = {
  flower: 'hp',
  plume: 'atk',
  sands: 'atk_',
  goblet: 'cryo_dmg_',
  circlet: 'critDMG_',
}
const substats: { key: SubstatKey; value: number }[] = [
  { key: 'critRate_', value: 10.5 },
  { key: 'critDMG_', value: 21 },
  { key: 'atk_', value: 5.8 },
  { key: 'eleMas', value: 23 },
  { key: 'def_', value: 7.3 },
]

function setup(noblesseOn: CharacterKey, gladiatorsOn: CharacterKey) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    [ayaka, 'MistsplitterReforged'],
    [shenhe, 'CalamityQueller'],
  ] as const) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  for (const [setKey, wearer] of [
    [noblesse, noblesseOn],
    [gladiators, gladiatorsOn],
  ] as const)
    for (const slotKey of allArtifactSlotKeys)
      database.arts.new({
        setKey,
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey: mains[slotKey],
        location: charKeyToLocCharKey(wearer),
        lock: false,
        substats: substats.filter((s) => s.key !== mains[slotKey]).slice(0, 4),
      })
  const ayakaId = database.teamChars.new(ayaka, {
    conditional: {
      KamisatoAyaka: { afterBurst: 'on' },
      NoblesseOblige: { set4: 'on' },
    },
  })
  const shenheId = database.teamChars.new(shenhe, {
    conditional: {
      Shenhe: { quill: 'quill', burst: 'burst' },
      NoblesseOblige: { set4: 'on' },
    },
  })
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: ayakaId },
      { teamCharId: shenheId },
    ] as LoadoutDatum[],
  })
  return { database, teamId }
}

const attack = (path: string[], hits: number): TeamOptAttack => ({
  path,
  hits,
  hitMode: 'avgHit',
})

function evalAt(nodes: OptNode[], arts: ICachedArtifact[]): number[] {
  const compute = precompute(nodes, {}, (r) => r.path[1], arts.length)
  return compute(arts.map((a) => ({ values: teamOptArtValues(a, 0) })) as never)
}
// (the set rules too, as the solver keeps to them)
const bruteForce: TeamOptSolver = async ({
  arts,
  objective,
  constraints,
  exclusion,
}) => {
  const bySlot = allArtifactSlotKeys.map((s) =>
    arts.filter((a) => a.slotKey === s)
  )
  const nodes = [objective, ...constraints.map((c) => c.value)]
  let best: { value: number; artifactIds: string[] } | undefined
  const rec = (i: number, picked: ICachedArtifact[]) => {
    if (i === bySlot.length) {
      if (!meetsSetRules(picked, exclusion)) return
      const [value, ...cons] = evalAt(nodes, picked)
      if (constraints.some((c, j) => !(cons[j] >= c.min))) return
      if (!best || value > best.value)
        best = { value, artifactIds: picked.map((a) => a.id) }
      return
    }
    for (const art of bySlot[i]) rec(i + 1, [...picked, art])
  }
  rec(0, [])
  return best
}

const teamOpt: TeamOpt = {
  ...initTeamOpt(),
  attacks: {
    [ayaka]: [attack(['burst', 'cutting'], 19), attack(['normal', '0'], 30)],
    [shenhe]: [attack(['skill', 'press'], 2)],
  },
}

async function run(
  noblesseOn: CharacterKey,
  gladiatorsOn: CharacterKey,
  onStep?: (step: TeamOptStep) => void,
  {
    prepare,
    team: { database, teamId } = setup(noblesseOn, gladiatorsOn),
    ...request
  }: {
    prepare?: (database: ArtCharDatabase) => void
    team?: ReturnType<typeof setup>
    solve?: TeamOptSolver
    isCancelled?: () => boolean
  } = {}
) {
  prepare?.(database)
  const result = (await optimizeAndCheck({
    database,
    teamId,
    gender: 'F',
    teamOpt,
    solve: bruteForce,
    skipRankings: true,
    onStep,
    ...request,
  })) as TeamOptResult
  /** Its pieces of `setKey` */
  const piecesOf = (characterKey: CharacterKey, setKey: ArtifactSetKey) =>
    Object.values(result.builds[characterKey] ?? {}).filter(
      (id) => database.arts.get(id!)?.setKey === setKey
    ).length
  return { result, piecesOf }
}

describe('two members trading the sets they wear', () => {
  beforeEach(() => {
    clearTeamOptSolveMemo()
    vi.spyOn(proof, 'provenBest')
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('puts Gladiator’s on Ayaka and Noblesse on Shenhe, whoever wore which', async () => {
    const steps: TeamOptStep[] = []
    const swapped = await run(ayaka, shenhe, (step) => steps.push(step))
    const direct = await run(shenhe, ayaka)
    // (the flowers are alike: either one with the 4 other pieces of a set)
    for (const { piecesOf } of [swapped, direct]) {
      expect(piecesOf(ayaka, gladiators)).toBeGreaterThanOrEqual(4)
      expect(piecesOf(shenhe, noblesse)).toBeGreaterThanOrEqual(4)
    }
    expect(swapped.result.after.total).toBeCloseTo(direct.result.after.total, 6)
    expect(swapped.result.after.total).toBeGreaterThan(
      swapped.result.before.total * 1.01
    )

    // Everyone's gear comes first, then the rounds that check it, counted from 1
    const rounds = steps.filter((s) => !s.together)
    expect(steps.findLastIndex((s) => s.together)).toBeLessThan(
      steps.indexOf(rounds[0])
    )
    expect(rounds[0].round).toBe(1)
    expect(swapped.result.rounds).toBe(Math.max(...rounds.map((s) => s.round)))
    // The stages only move on, and the best team so far only gets better, up to the result
    const stages = [...new Set(steps.map((s) => s.stage))]
    expect(stages[0]).toBe('find')
    expect(stages.at(-1)).toBe('check')
    const progress = steps.map((s) => s.progress)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    const found = steps.map((s) => s.best!.total)
    expect(found).toEqual([...found].sort((a, b) => a - b))
    expect(found[0]).toBeCloseTo(swapped.result.before.total, 6)
    expect(found.at(-1)).toBeCloseTo(swapped.result.after.total, 6)
    expect(steps.at(-1)?.best?.gain).toBeCloseTo(
      swapped.result.after.total / swapped.result.before.total - 1,
      6
    )
    expect(steps.at(-1)?.done).toEqual(expect.arrayContaining([ayaka, shenhe]))
  }, 120_000)

  it('only confirms what it found: each member proven once, nothing left to sweep', async () => {
    let searches = 0
    await run(ayaka, shenhe, undefined, {
      solve: (input) => {
        searches++
        return bruteForce(input)
      },
    })
    expect(searches).toBe(0)
    expect(vi.mocked(proof.provenBest).mock.calls.length).toBe(2)
  }, 120_000)

  it('takes a better piece nobody wears', async () => {
    let better = ''
    const { result } = await run(shenhe, ayaka, undefined, {
      prepare: (database) => {
        better = database.arts.new({
          setKey: gladiators,
          slotKey: 'circlet',
          level: 20,
          rarity: 5,
          mainStatKey: 'critDMG_',
          location: '',
          lock: false,
          substats: [
            { key: 'critRate_', value: 14 },
            { key: 'atk_', value: 11.7 },
            { key: 'atk', value: 35 },
            { key: 'hp', value: 299 },
          ],
        })
      },
    })
    expect(result.builds[ayaka]?.circlet).toBe(better)
  }, 120_000)

  it('proves nothing again in a second run of the same team, until a piece changes', async () => {
    const team = setup(ayaka, shenhe)
    const proofsOf = async (prepare?: (database: ArtCharDatabase) => void) => {
      vi.mocked(proof.provenBest).mockClear()
      const { result } = await run(ayaka, shenhe, undefined, { prepare, team })
      return { result, proofs: vi.mocked(proof.provenBest).mock.calls.length }
    }
    const first = await proofsOf()
    expect(first.proofs).toBeGreaterThan(0)
    const again = await proofsOf()
    expect(again.proofs).toBe(0)
    expect(again.result.builds).toEqual(first.result.builds)
    expect(again.result.after.total).toBe(first.result.after.total)
    const changed = await proofsOf((database) =>
      database.arts.set(database.arts.keys[0], { substats: [substats[0]] })
    )
    expect(changed.proofs).toBeGreaterThan(0)
  }, 120_000)

  it('stops at once when the run is cancelled', async () => {
    let steps = 0
    await expect(
      run(ayaka, shenhe, () => void steps++, {
        isCancelled: () => steps > 1,
      })
    ).rejects.toBeInstanceOf(TeamOptCancelled)
    expect(steps).toBe(2)
  })
})
