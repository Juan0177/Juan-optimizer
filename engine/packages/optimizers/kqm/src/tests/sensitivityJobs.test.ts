import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initCharTC,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { sensitivityArgs, sensitivitySnapshot } from '../sensitivityClient'
import type { SensitivityArgs, SensitivityJob } from '../sensitivityJobs'
import { sensitivityJobs } from '../sensitivityJobs'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'
const keqing: CharacterKey = 'Keqing'

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const weapons: Partial<Record<CharacterKey, string>> = {}
  for (const [key, weapon] of [
    [ayaka, 'AmenomaKageuchi'],
    [shenhe, 'CalamityQueller'],
    // (not in the team: its sword can still be the result's)
    [keqing, 'MistsplitterReforged'],
  ] as const) {
    database.chars.set(key, {
      key,
      level: 80,
      ascension: 6,
      talent: { auto: 8, skill: 8, burst: 8 },
      constellation: 0,
    })
    weapons[key] = database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  // pieces nobody wears, for the result's builds
  const loose = (critRate_: number, atk_: number) =>
    Object.fromEntries(
      allArtifactSlotKeys.map((slotKey) => [
        slotKey,
        database.arts.new({
          setKey: 'BlizzardStrayer',
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey: (
            {
              flower: 'hp',
              plume: 'atk',
              sands: 'atk_',
              goblet: 'cryo_dmg_',
              circlet: 'critDMG_',
            } as const
          )[slotKey],
          location: '',
          lock: false,
          substats: [
            { key: 'critRate_' as SubstatKey, value: critRate_ },
            { key: 'atk_' as SubstatKey, value: atk_ },
            { key: 'eleMas' as SubstatKey, value: 23 },
            { key: 'def' as SubstatKey, value: 23 },
          ],
        }),
      ])
    ) as Record<ArtifactSlotKey, string>
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: database.teamChars.new(ayaka) },
      {
        teamCharId: database.teamChars.new(shenhe, {
          conditional: { Shenhe: { quill: 'quill', burst: 'burst' } },
        }),
      },
    ] as LoadoutDatum[],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 9,
      energyRecharge: { [ayaka]: 100, [shenhe]: 100 },
    },
    attacks: {
      [ayaka]: [
        { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
        { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
      ],
      [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
    },
  }
  return { database, teamId, teamOpt, weapons, loose }
}

const jobs = [ayaka, shenhe].flatMap((member): SensitivityJob[] => [
  { member, substats: ['critRate_', 'critDMG_', 'atk_', 'eleMas'] },
  { member, talent: 'burst' },
  { member, talent: 'skill' },
  { member, level: 80 },
  { member, level: 100 },
])

/** Energy needs their artifacts can meet: a Burst every fourth rotation */
function reachable() {
  const calculator = defaultEnergyCalculator([ayaka, shenhe], 20)
  return {
    ...calculator,
    members: Object.fromEntries(
      Object.entries(calculator.members).map(([key, member]) => [
        key,
        { ...member!, burstEvery: 4 },
      ])
    ),
  }
}

const standards: SensitivityJob[] = [
  { members: [ayaka], standard: 'good' },
  { members: [ayaka, shenhe], standard: 'great' },
]

/** Every job's totals, on the page and with what the worker is sent */
async function bothWays(
  database: ArtCharDatabase,
  args: SensitivityArgs,
  more: SensitivityJob[] = []
) {
  const { dbIndex, entries } = sensitivitySnapshot(database, args)
  const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
  return Promise.all(
    (
      [
        [database, args],
        [copy, sensitivityArgs(args)],
      ] as const
    ).map(async ([db, given]) => {
      const table = sensitivityJobs(db, given)
      return {
        base: table.base,
        jobs: await Promise.all(
          [...jobs, ...more].map(async (job) => table.run(job))
        ),
      }
    })
  )
}

describe('the "What raises team damage" jobs in a worker (sensitivityJobs on a snapshot)', () => {
  it('values a Team optimize result the same on the snapshot: loose pieces and another member’s weapon included', async () => {
    const { database, teamId, teamOpt, weapons, loose } = setup()
    const [page, worker] = await bothWays(database, {
      teamId,
      gender: 'F',
      teamOpt,
      subject: {
        result: {
          builds: { [ayaka]: loose(10.5, 5.8), [shenhe]: loose(3.9, 15.7) },
          weapons: { [ayaka]: weapons[keqing]! },
        },
      },
    })
    expect(page.base).toBeGreaterThan(0)
    expect(worker).toEqual(page)
    // the changes are valued (none missing): rolls, talents, levels
    for (const totals of page.jobs)
      for (const total of Object.values(totals))
        expect(total).toBeGreaterThan(0)
    // Keqing's Mistsplitter on Ayaka: more than her own Amenoma
    const own = sensitivityJobs(database, {
      teamId,
      gender: 'F',
      teamOpt,
      subject: {
        result: {
          builds: { [ayaka]: loose(10.5, 5.8), [shenhe]: loose(3.9, 15.7) },
          weapons: {},
        },
      },
    }).base!
    expect(page.base!).toBeGreaterThan(own)
  })

  it('counts the attacks a result played itself, not its settings’ ones', async () => {
    const { database, teamId, teamOpt, loose } = setup()
    const builds = { [ayaka]: loose(10.5, 5.8), [shenhe]: loose(3.9, 15.7) }
    const valued = (attacks?: TeamOpt['attacks']) =>
      bothWays(database, {
        teamId,
        gender: 'F',
        teamOpt,
        subject: { result: { builds, weapons: {}, attacks } },
      })
    const [page, worker] = await valued({ [ayaka]: teamOpt.attacks[ayaka] })
    expect(worker).toEqual(page)
    expect(page.base!).toBeLessThan((await valued())[0].base!)
  })

  it('values a talent at its highest by its last level (the team a level lower), and only then', async () => {
    const { database, teamId, teamOpt, loose } = setup()
    const ayakaChar = database.chars.get(ayaka)!
    database.chars.set(ayaka, {
      ...ayakaChar,
      talent: { auto: 8, skill: 10, burst: 8 },
    })
    // Shenhe at ascension 4: her talents go up to 6; at ascension 1, to 1 (none below it)
    database.chars.set(shenhe, {
      ...database.chars.get(shenhe)!,
      level: 70,
      ascension: 4,
      talent: { auto: 1, skill: 6, burst: 5 },
    })
    const args: SensitivityArgs = {
      teamId,
      gender: 'F',
      teamOpt,
      subject: {
        result: {
          builds: { [ayaka]: loose(10.5, 5.8), [shenhe]: loose(3.9, 15.7) },
          weapons: {},
        },
      },
    }
    const table = sensitivityJobs(database, args)
    const base = table.base!
    const skill = await table.run({ member: ayaka, talent: 'skill' })
    expect(skill['talent:skill']).toBeUndefined()
    expect(skill['talentLast:skill']).toBeLessThan(base)
    expect(skill['talentLevel:skill']).toBe(10)
    // exactly the team with her Skill at 9
    database.chars.set(ayaka, {
      ...ayakaChar,
      talent: { auto: 8, skill: 9, burst: 8 },
    })
    expect(skill['talentLast:skill']).toBeCloseTo(
      sensitivityJobs(database, args).base!,
      6
    )
    database.chars.set(ayaka, {
      ...ayakaChar,
      talent: { auto: 8, skill: 10, burst: 8 },
    })
    // a talent that can still go up: one more level, and no last level
    const burst = await table.run({ member: ayaka, talent: 'burst' })
    expect(burst['talent:burst']).toBeGreaterThan(base)
    expect('talentLast:burst' in burst).toBe(false)
    expect('talentLevel:burst' in burst).toBe(false)
    // at the highest its ascension allows
    const shenheSkill = await table.run({ member: shenhe, talent: 'skill' })
    expect(shenheSkill['talent:skill']).toBeUndefined()
    expect(shenheSkill['talentLast:skill']).toBeLessThan(base)
    expect(shenheSkill['talentLevel:skill']).toBe(6)
    expect(
      'talentLast:burst' in
        (await table.run({ member: shenhe, talent: 'burst' }))
    ).toBe(false)
    // the same in a worker, on its snapshot
    const { dbIndex, entries } = sensitivitySnapshot(database, args)
    const copy = sensitivityJobs(
      new ArtCharDatabase(dbIndex, new SandboxStorage(entries)),
      args
    )
    expect(await copy.run({ member: ayaka, talent: 'skill' })).toEqual(skill)
    database.chars.set(shenhe, {
      ...database.chars.get(shenhe)!,
      level: 20,
      ascension: 1,
      talent: { auto: 1, skill: 1, burst: 1 },
    })
    const first = await sensitivityJobs(database, args).run({
      member: shenhe,
      talent: 'skill',
    })
    expect(first['talent:skill']).toBeUndefined()
    expect(first['talentLast:skill']).toBeUndefined()
    expect(first['talentLevel:skill']).toBe(1)
  })

  it('reads a theorycraft build without a character of its own at the member’s', async () => {
    const { database, teamId, teamOpt, loose } = setup()
    const buildTcId = database.buildTcs.new({
      ...initCharTC(ayaka, 'AmenomaKageuchi'),
      character: undefined,
    })
    const team = database.teams.get(teamId)!
    database.teams.set(teamId, {
      loadoutData: [
        { ...team.loadoutData[0]!, buildType: 'tc', buildTcId },
        team.loadoutData[1],
      ],
    })
    const table = sensitivityJobs(database, {
      teamId,
      gender: 'F',
      teamOpt,
      subject: {
        result: { builds: { [shenhe]: loose(3.9, 15.7) }, weapons: {} },
      },
    })
    // Ayaka's own talents (8) and level (80): one more level of each is worth something
    expect(
      (await table.run({ member: ayaka, talent: 'skill' }))['talent:skill']
    ).toBeGreaterThan(table.base!)
    expect(
      (await table.run({ member: ayaka, level: 100 }))['level:100']
    ).toBeGreaterThan(table.base!)
  })

  it.each([
    ['set requirements', undefined],
    ['the ER calculator', undefined],
    [
      'the ER calculator on a played rotation',
      {
        rotationTime: 24,
        exactTime: 24.02,
        energyRotationTime: 24,
        energy: { members: { [shenhe]: { burstEvery: 5 } } },
      },
    ],
  ])('values a KQM result the same on the snapshot, better artifacts too: %s', async (energy, played) => {
    const { database, teamId, teamOpt } = setup()
    if (energy !== 'set requirements')
      teamOpt.kqm = {
        ...teamOpt.kqm!,
        energySource: 'calculator',
        energyCalculator: reachable(),
      }
    const kqm = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 1,
      ...(played && {
        initialPlayed: { attacks: teamOpt.attacks, ...played } as KqmPlayed,
      }),
    }))!
    expect(!!kqm.played).toBe(!!played)
    const [page, worker] = await bothWays(
      database,
      { teamId, gender: 'F', teamOpt, subject: { kqm } },
      standards
    )
    expect(page.base).toBeGreaterThan(0)
    expect(worker).toEqual(page)
    const [good, great] = page.jobs.slice(-2)
    expect(good['standard:good']).toBeGreaterThan(page.base!)
    expect(great['standard:great']).toBeGreaterThan(good['standard:good']!)
  })

  it('leaves a standard’s cell empty when no artifacts can be found for it, and none on own artifacts', async () => {
    const { database, teamId, teamOpt, loose } = setup()
    const kqm = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 1,
    }))!
    // (the calculator without its settings: a run refuses it)
    const refused = {
      ...teamOpt,
      kqm: { ...teamOpt.kqm!, energySource: 'calculator' as const },
    }
    const table = sensitivityJobs(database, {
      teamId,
      gender: 'F',
      teamOpt: refused,
      subject: { kqm },
    })
    expect(await table.run(standards[0])).toEqual({
      'standard:good': undefined,
    })
    const own = sensitivityJobs(database, {
      teamId,
      gender: 'F',
      teamOpt,
      subject: {
        result: {
          builds: { [ayaka]: loose(10.5, 5.8), [shenhe]: loose(3.9, 15.7) },
          weapons: {},
        },
      },
    })
    expect(await own.run(standards[0])).toEqual({})
  })
})
