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
import { describe, expect, it } from 'vitest'
import { teamOptArtValues } from '../evaluate'
import { meetsSetRules } from '../setRules'
import type { TeamOptResult, TeamOptSolver, TeamOptStep } from '../solveTypes'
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
  fullSearch = true
) {
  const { database, teamId } = setup(noblesseOn, gladiatorsOn)
  const result = (await optimizeAndCheck({
    database,
    teamId,
    gender: 'F',
    teamOpt: { ...teamOpt, fullSearch },
    solve: bruteForce,
    skipRankings: true,
    onStep,
  })) as TeamOptResult
  /** Its pieces of `setKey` */
  const piecesOf = (characterKey: CharacterKey, setKey: ArtifactSetKey) =>
    Object.values(result.builds[characterKey] ?? {}).filter(
      (id) => database.arts.get(id!)?.setKey === setKey
    ).length
  return { result, piecesOf }
}

describe('a set swap between two members', () => {
  it('puts Gladiator’s on Ayaka and Noblesse on Shenhe, whoever wore which, without restarting rounds', async () => {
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
    // Rounds must never restart back to 1 when set swaps run, and symmetric swaps deduplicate.
    expect(steps.length).toBeGreaterThan(0)
    let maxSeen = 0
    for (const step of steps) {
      expect(step.round).toBeGreaterThanOrEqual(maxSeen)
      expect(step.maxRounds).toBeGreaterThanOrEqual(step.round)
      maxSeen = step.round
    }
    expect(swapped.result.rounds).toBe(maxSeen)
    const setSwapRounds = new Set(
      steps.filter((s) => s.setSwap && !s.exchange).map((s) => s.round)
    )
    // Probing runs on the settled round; deduplicated swap settles in 1 extra round (not 2 starts).
    expect(setSwapRounds.size).toBe(2)
  }, 120_000)

  it('hands a team-buff set over in a Quick search too, with one restart', async () => {
    const steps: TeamOptStep[] = []
    const quick = await run(ayaka, shenhe, (step) => steps.push(step), false)
    const full = await run(ayaka, shenhe)
    expect(quick.piecesOf(ayaka, gladiators)).toBeGreaterThanOrEqual(4)
    expect(quick.piecesOf(shenhe, noblesse)).toBeGreaterThanOrEqual(4)
    expect(quick.result.after.total).toBeCloseTo(full.result.after.total, 6)
    // Only Noblesse (Ayaka's) is offered: Gladiator's has no team buff
    const probed = steps.filter((s) => s.setSwap && !s.exchange)
    const settled = Math.min(...probed.map((s) => s.round))
    expect(
      probed.filter((s) => s.round === settled).map((s) => s.characterKey)
    ).toEqual([shenhe])
  }, 120_000)
})
