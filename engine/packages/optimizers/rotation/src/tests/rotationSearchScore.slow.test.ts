import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  type KqmBuild,
  planInvestments,
  runInvestmentJob,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationCalculation } from '@genshin-optimizer/engine/sim'
import {
  type KqmReplayInput,
  parseFrameData,
  parseTiming,
  rotationCalculation,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
  type TeamOpt,
} from '@genshin-optimizer/gi/db'
import { afterAll, expect, it, vi } from 'vitest'
import { kqmRotationSearchSetup } from '../rotationSearchPool'
import { rotationScorer } from '../rotationSearchScore'

// Isolate every complete buff context, so no stat can be reused across different states.
function fullStateReplay(args: Parameters<typeof writtenKqmReplay>[0]) {
  const play = writtenKqmReplay(args)
  if (!play) return undefined
  return (input: KqmReplayInput) => {
    const byState = new Map<string, RotationCalculation>()
    const calculate: RotationCalculation = (member, path, states, active) => {
      const key = JSON.stringify([active, states])
      let read = byState.get(key)
      if (!read) {
        read = rotationCalculation(
          args.database,
          args.teamId,
          args.gender,
          input.overrides
        )
        if (byState.size >= 16) byState.delete(byState.keys().next().value!)
        byState.set(key, read)
      }
      return read(member, path, states, active)
    }
    return play({ ...input, calculate })
  }
}

async function reference() {
  vi.resetModules()
  const replay = vi.fn(fullStateReplay)
  vi.doMock('@genshin-optimizer/engine/team', async (original) => ({
    ...(await original<typeof import('@genshin-optimizer/engine/team')>()),
    writtenKqmReplay: replay,
  }))
  try {
    const { rotationScorer } = await import('../rotationSearchScore.js')
    const { runInvestmentJob } = await import(
      '@genshin-optimizer/engine/optimizers/kqm'
    )
    return { rotationScorer, runInvestmentJob, replay }
  } finally {
    vi.doUnmock('@genshin-optimizer/engine/team')
  }
}

afterAll(() => vi.resetModules())

const teams: { members: [CharacterKey, WeaponKey][]; text: string }[] = [
  {
    members: [
      ['Neuvillette', 'PrototypeAmber'],
      ['Furina', 'WolfFang'],
      ['Baizhu', 'PrototypeAmber'],
    ],
    text: 'Neuvillette E -> Furina E Q -> Baizhu E Q -> Neuvillette CA E CA Q CA CA',
  },
  {
    members: [
      ['HuTao', 'DragonsBane'],
      ['Yelan', 'FavoniusWarbow'],
      ['Bennett', 'SapwoodBlade'],
    ],
    text: 'Yelan E Q -> Bennett E Q -> HuTao E 5[N2 CA J] Q',
  },
]

it('matches full-state scores, jitter profiles, builds and pull ladders', async () => {
  const original = await reference()
  for (const { members, text } of teams) {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const keys = members.map(([key]) => key)
    const [lead] = keys
    const builds: Partial<Record<CharacterKey, KqmBuild>> = {}
    for (const [key, weapon] of members) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 10, skill: 10, burst: 10 },
        constellation: 0,
      })
      builds[key] = {
        weapon: { key: weapon, refinement: 1 },
        sets: {},
        mains: { sands: 'hp_', goblet: 'hp_', circlet: 'critRate_' },
        rolls: { critRate_: 6, critDMG_: 6, hp_: 4, enerRech_: 4 },
      }
    }
    const teamId = database.teams.new({
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        talents: 10,
        refinement4: 5,
        refinement5: 1,
        energySource: 'calculator',
        energyCalculator: defaultEnergyCalculator(keys, 20),
        lockedWeapons: Object.fromEntries(
          members.map(([k, key]) => [k, [{ key }]])
        ),
      },
    }
    const names = keys.map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    const saved = {
      opener: '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
    }
    const setup = kqmRotationSearchSetup(
      database,
      teamId,
      'F',
      names,
      teamOpt,
      { builds, constellations: {} },
      saved
    )
    const score = rotationScorer(database, setup)
    const expected = original.rotationScorer(database, setup)
    original.replay.mockClear()
    const base = expected(text)!
    expect(original.replay).toHaveBeenCalled()
    expect(base.profile).toBeDefined()
    expect(score(text)).toStrictEqual(base)
    expect(score(text, { swapOffset: 4 })).toStrictEqual(
      expected(text, { swapOffset: 4 })
    )

    const plan = (run: typeof runInvestmentJob) =>
      planInvestments({
        baseCons: [0],
        maxCons: [1],
        maxSig: [1],
        maxBudget: 2,
        baseDps: base.dps,
        evaluate: async ({ cons, sig }) => {
          const point = await run(database, {
            mode: 'kqm',
            teamId,
            gender: 'F',
            setup: teamOpt,
            from: builds,
            rotation: { names, text, ...saved },
            cons: cons[0] ? { [lead]: cons[0] } : {},
            signatures: sig[0] ? { [lead]: sig[0] } : undefined,
          })
          if (!point) throw new Error('Missing investment result')
          return {
            point,
            dps: point.team / point.seconds!,
            seconds: point.seconds,
            unmet: point.unmet,
          }
        },
      })
    original.replay.mockClear()
    const ladder = await plan(original.runInvestmentJob)
    expect(original.replay).toHaveBeenCalled()
    expect(ladder?.bestByCost).toHaveLength(3)
    expect(await plan(runInvestmentJob)).toStrictEqual(ladder)
  }
})
