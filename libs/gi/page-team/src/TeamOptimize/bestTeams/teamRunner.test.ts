// juanlab: find the best teams, one team's run under more than one setting
import type { compareTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchSetting } from './candidateTeam'
import { searchSnapshot } from './candidateTeam'
import { bossEnemy, seasonShown } from './stygian/season'
import type { Candidate, RunOutcome } from './teamRunner'
import { createTeamRunner } from './teamRunner'
import { mocked, resultOf, searchCase, text } from './testRuns'

const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const lance = { key: 'FavoniusLance', refinement: 3 } as const

let lanceId: string
let base: SearchSetting
let candidate: Candidate

beforeEach(() => {
  const { database, args } = searchCase()
  // (Zhongli has no real build, and may hold the user's lances)
  database.chars.getWithInitWeapon('Zhongli')
  const spare = { level: 90, ascension: 6, location: '', lock: false } as const
  lanceId = database.weapons.new({ ...spare, ...lance })
  database.weapons.new({ ...spare, key: 'BlackTassel', refinement: 1 })
  const snapshot = searchSnapshot(database, '', false)
  base = {
    snapshot,
    work: snapshot.clone() as ArtCharDatabase,
    openTeamId: '',
    kqmTab: false,
    standard: args.standard,
    gender: args.gender,
    i18n: args.i18n,
  }
  candidate = {
    members,
    score: 1,
    rotation: {
      kind: 'library',
      text: text('HuTao', members.slice(1)),
      opener: '',
    },
  }
})

/** A runner without a clock; every run of its gives Zhongli a build with the lance */
function runnerCase() {
  const run = mocked(async (a) => {
    const result = resultOf(a, 100)
    result.builds.Zhongli!.weapon = { ...lance }
    return result
  })
  const runner = createTeamRunner({
    run,
    isCancelled: () => false,
    isOpen: () => false,
  })
  /** The builds the last run was started from */
  const from = () => run.mock.lastCall![0].from
  return { run, runner, from }
}

function rowOf(outcome: RunOutcome) {
  if (outcome.kind !== 'row') throw new Error(`No row: ${outcome.kind}`)
  return outcome
}

describe('a team run under several settings', () => {
  it('two enemies: a team of its own for each, against its own enemy', async () => {
    const { run, runner } = runnerCase()
    const enemies = seasonShown('2026-12-24')!
      .bosses.slice(0, 2)
      .map((boss) => bossEnemy(boss, 'dire'))
    expect(enemies[0]!.enemyPreset).not.toBe(enemies[1]!.enemyPreset)
    const ids: string[] = []
    for (const enemy of enemies) {
      const { team } = rowOf(
        await runner.calculate({ ...base, enemy }, candidate, 'estimate')
      )
      ids.push(team.teamId)
      const [ran] = run.mock.lastCall!
      expect(ran.teamId).toBe(team.teamId)
      expect(ran.teamOpt.kqm!.enemy).toMatchObject(enemy)
    }
    expect(ids[0]).not.toBe(ids[1])
    // (both still there at the end: the second did not touch the first)
    enemies.forEach((enemy, i) => {
      expect(base.work.teams.get(ids[i]!)).toMatchObject(enemy)
      expect(
        teamOptMembers(base.work, ids[i]!).map((m) => m.characterKey)
      ).toEqual(members)
    })
  })

  it('a build found starts the runs of another setting, unless its weapon is taken there', async () => {
    const { runner, from } = runnerCase()
    rowOf(await runner.calculate(base, candidate, 'estimate'))
    expect(from()).toEqual({})
    rowOf(await runner.calculate({ ...base }, candidate, 'estimate'))
    expect(from()!.Zhongli!.weapon).toEqual(lance)
    const taken = new Set([lanceId])
    rowOf(await runner.calculate({ ...base, taken }, candidate, 'estimate'))
    expect(from()).toEqual({})
  })

  it('two standards share no build', async () => {
    const { runner, from } = runnerCase()
    rowOf(await runner.calculate(base, candidate, 'estimate'))
    const great: SearchSetting = { ...base, standard: kqmStandardOf('great') }
    rowOf(await runner.calculate(great, candidate, 'estimate'))
    expect(from()).toEqual({})
    // (each finds its own again)
    rowOf(await runner.calculate({ ...base }, candidate, 'estimate'))
    expect(from()!.Zhongli!.standard).toEqual(base.standard)
    rowOf(await runner.calculate({ ...great }, candidate, 'estimate'))
    expect(from()!.Zhongli!.standard).toEqual(great.standard)
  })

  it('the same setting and candidate: set up once for the estimate and the full run', async () => {
    const { run, runner } = runnerCase()
    const before = base.work.teams.keys.length
    const estimate = rowOf(await runner.calculate(base, candidate, 'estimate'))
    const full = rowOf(await runner.calculate(base, candidate, 'full'))
    expect([estimate.row.stage, full.row.stage]).toEqual(['estimate', 'full'])
    expect(full.team).toBe(estimate.team)
    expect(run.mock.calls.map(([a]) => a.teamId)).toEqual(
      Array(2).fill(estimate.team.teamId)
    )
    expect(base.work.teams.keys).toHaveLength(before + 1)
  })
})

describe('another set for one member', () => {
  const sets = { NoblesseOblige: 4 } as const

  /** A full run of the team, and a runner whose comparisons do this */
  async function pickCase(compare: typeof compareTeamKqm) {
    const compared = vi.fn(compare)
    const run = mocked(async (a) => resultOf(a, 100))
    let isStopped = false
    const runner = createTeamRunner({
      run,
      compare: compared,
      isCancelled: () => isStopped,
      isOpen: () => true,
    })
    const made = rowOf(await runner.calculate(base, candidate, 'full'))
    return {
      run,
      runner,
      compared,
      made,
      stop: () => {
        isStopped = true
      },
      pick: () => runner.pick(base, made, 'Zhongli', sets),
    }
  }
  const withSets: typeof compareTeamKqm = async ({ result }) => ({
    ...result,
    after: { ...result.after, total: result.after.total * 0.9 },
    builds: { Zhongli: { ...result.builds.Zhongli!, sets } },
  })

  it('compared in the run it was found in, and its row is that comparison’s', async () => {
    const { run, compared, made, pick } = await pickCase(withSets)
    const picked = rowOf(await pick())
    const [asked] = compared.mock.lastCall!
    const [ran] = run.mock.lastCall!
    expect(asked).toMatchObject({
      characterKey: 'Zhongli',
      sets,
      weapon: made.row.result.builds.Zhongli!.weapon,
      own: made.team.own,
      teamId: made.team.teamId,
      // (its own rankings are of no use)
      skipRankings: true,
    })
    expect(asked.result).toBe(made.row.result)
    expect([asked.database, asked.teamOpt]).toEqual([ran.database, ran.teamOpt])
    expect(asked.replay).toBeTypeOf('function')
    expect(picked.team).toBe(made.team)
    expect(picked.row.result).toBe(await compared.mock.results[0]!.value)
    expect(picked.row.dps).toBeCloseTo(made.row.dps * 0.9)
    expect(picked.row).toMatchObject({
      members,
      stage: 'full',
      current: true,
      rotation: candidate.rotation,
      standard: base.standard,
    })
    // (the build it had is left as it was)
    expect(made.row.result.builds.Zhongli!.sets).not.toEqual(sets)
  })

  it('is not what the next short runs start from', async () => {
    const { run, runner, made, pick } = await pickCase(withSets)
    rowOf(await pick())
    await runner.calculate(base, candidate, 'estimate')
    expect(run.mock.lastCall![0].from).toEqual(made.row.result.builds)
  })

  it('stopped, or one that cannot be made', async () => {
    const stopped = await pickCase(async () => {
      throw new TeamOptCancelled()
    })
    expect(await stopped.pick()).toEqual({ kind: 'cancelled' })
    const late = await pickCase(async () => undefined)
    late.stop()
    expect(await late.pick()).toEqual({ kind: 'cancelled' })
    expect(late.compared).not.toHaveBeenCalled()
    const none = await pickCase(async () => undefined)
    expect(await none.pick()).toEqual({ kind: 'dropped', why: 'failed' })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failing = await pickCase(async () => {
      throw new Error('This artifact set is not allowed by the run settings.')
    })
    expect(await failing.pick()).toEqual({ kind: 'dropped', why: 'failed' })
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })
})
