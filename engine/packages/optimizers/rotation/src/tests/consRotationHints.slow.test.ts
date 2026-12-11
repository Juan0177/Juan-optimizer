import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  optimizeTeamKqm,
  runInvestmentJob,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  playedAttackStates,
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { suggestConstellationRotations } from '../consRotationHints'

function buildKqmDb(
  membersSpec: readonly [CharacterKey, WeaponKey][],
  rotationText: string,
  names: { characterKey: CharacterKey; name: string }[],
  kqmOverrides?: Partial<NonNullable<TeamOpt['kqm']>>
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData: LoadoutDatum[] = []
  for (const [key, weapon] of membersSpec) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    const tcId = database.teamChars.new(key)
    loadoutData.push({ teamCharId: tcId } as LoadoutDatum)
  }
  const teamId = database.teams.new({
    name: 'Cons Rotation Hint Test',
    loadoutData,
  })
  const keys = membersSpec.map(([k]) => k)
  const members = teamOptMembers(database, teamId)
  const rotation = {
    names,
    text: rotationText,
    opener: '',
    timing: { edits: {} },
    frameData: {},
  }
  const baseCalc = defaultEnergyCalculator(
    keys,
    20,
    keys[0],
    Object.fromEntries(keys.map((k) => [k, 0]))
  )
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      constellations: Object.fromEntries(keys.map((k) => [k, 0])),
      energySource: 'calculator',
      energyCalculator: baseCalc,
      ...kqmOverrides,
    },
  }
  const replay = writtenKqmReplay({
    database,
    teamId,
    members,
    gender: 'F',
    names,
    teamOpt,
    text: rotationText,
    opener: '',
    timing: { edits: {} },
    frameData: {},
  })!
  const initPlayed = replay({
    constellations: teamOpt.kqm!.constellations!,
    gear: {},
    overrides: {},
  })
  teamOpt.kqm!.energyCalculator = {
    ...withRotationEnergy(baseCalc, keys, initPlayed.energy),
    rotationTime: initPlayed.rotationTime ?? 20,
  }
  return { database, teamId, teamOpt, members, rotation, replay }
}

describe('constellation rotation hints & auto-adaptation (slow)', () => {
  it('auto-adapts Vesna C1 in KQM investment evaluation and beats the C0-rotation C1 DPS', async () => {
    const names = [
      { characterKey: 'Vesna' as CharacterKey, name: 'Vesna' },
      { characterKey: 'Bennett' as CharacterKey, name: 'Bennett' },
    ]
    const baseRot = 'Bennett E Q -> Vesna E E E Q E N6 E N6 E'
    const { database, teamId, teamOpt, rotation, replay } = buildKqmDb(
      [
        ['Vesna', 'FavoniusSword'],
        ['Bennett', 'SapwoodBlade'],
      ],
      baseRot,
      names,
      {
        constellations: { Vesna: 0, Bennett: 6 },
      }
    )

    const baseResult = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
    })
    expect(baseResult).toBeTruthy()
    const baseEr = Object.fromEntries(
      Object.entries(baseResult!.energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    )

    const suggs = suggestConstellationRotations(baseRot, names, 'Vesna', 1, {
      members: ['Vesna', 'Bennett'],
      constellations: { Vesna: 0, Bennett: 6 },
    })
    expect(suggs.length).toBeGreaterThan(0)

    // Evaluate Vesna C1 with C0 rotation (no autoCandidates)
    const c1Fixed = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: baseResult!.builds,
      played: baseResult!.played,
      attackStates: playedAttackStates(baseResult!.played),
      cons: { Vesna: 1 },
      rotation,
      baseEr,
      summaryOnly: true,
    })
    // Evaluate Vesna C1 with autoCandidates enabled
    const c1Auto = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: baseResult!.builds,
      played: baseResult!.played,
      attackStates: playedAttackStates(baseResult!.played),
      cons: { Vesna: 1 },
      rotation,
      autoCandidates: suggs.map((s) => s.text),
      baseEr,
      summaryOnly: true,
    })

    expect(c1Fixed).toBeTruthy()
    expect(c1Auto).toBeTruthy()
    const fixedDps = c1Fixed!.team / (c1Fixed!.seconds || 1)
    const autoDps = c1Auto!.team / (c1Auto!.seconds || 1)
    expect(c1Auto!.autoRotation).toBeTruthy()
    // (one of the candidates with a 4th Lv. 3 Windborne Blade: where it goes depends on the ER)
    expect(suggs.map((s) => s.text)).toContain(c1Auto!.autoRotation)
    // Extra 4th Lv. 3 Windborne Blade delivers a large real DPS gain over C0-rotation C1!
    expect(autoDps).toBeGreaterThan(fixedDps * 1.1)
  }, 60_000)
})
