import { SandboxStorage } from '@genshin-optimizer/common/database'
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
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { sensitivitySnapshot } from '../sensitivityClient'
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

/** Every job's totals, on the page's database and on the worker's snapshot of it */
function bothWays(database: ArtCharDatabase, args: SensitivityArgs) {
  const { dbIndex, entries } = sensitivitySnapshot(database, args)
  const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
  return [database, copy].map((db) => {
    const table = sensitivityJobs(db, args)
    return { base: table.base, jobs: jobs.map((job) => table.run(job)) }
  })
}

describe('the "What raises team damage" jobs in a worker (sensitivityJobs on a snapshot)', () => {
  it('values a Team optimize result the same on the snapshot: loose pieces and another member’s weapon included', () => {
    const { database, teamId, teamOpt, weapons, loose } = setup()
    const [page, worker] = bothWays(database, {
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

  it('values a KQM result the same on the snapshot', async () => {
    const { database, teamId, teamOpt } = setup()
    const kqm = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 1,
    }))!
    const [page, worker] = bothWays(database, {
      teamId,
      gender: 'F',
      teamOpt,
      subject: { kqm },
    })
    expect(page.base).toBeGreaterThan(0)
    expect(worker).toEqual(page)
  })
})
