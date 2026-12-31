import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import van from '../Van_2025-07-16_19-59-13.json'
import { defLoadoutExportSetting } from './Team'
import type { TeamOpt, TeamOptAttack } from './TeamOpt'
import { initTeamOpt } from './TeamOpt'
import { packTeamAttacks, unpackTeamAttacks } from './teamExportPack'

type Exported = IGOOD & IGO
const st = (owner: CharacterKey, condition: string, value: string) => ({
  owner,
  path: [owner, condition],
  value,
})
// (as a written rotation plays them: every buff's state on every hit, again in each snapshot)
const states = [
  st('Bennett', 'activeInArea', 'activeInArea'),
  st('Yelan', 'a4', 'on'),
  st('Fischl', 'c6', ''),
  st('Arlecchino', 'bondOfLife', '120'),
]
const attack = (i: number): TeamOptAttack => ({
  path: ['normal', `${i % 6}`],
  hits: 1 + (i % 3) / 2,
  hitMode: 'avgHit',
  element: 'pyro',
  states: [...states, st('Arlecchino', 'normalStacks', `${i % 4}`)],
  limits: [{ owner: 'Bennett', path: ['Bennett', 'activeInArea'], hits: 1 }],
  statSnapshots: [
    {
      stat: 'atk',
      path: ['total', 'atk'],
      onField: 'Arlecchino',
      states,
    },
  ],
  reactionContributors: ['Arlecchino', 'Fischl'],
  reactionContributorStates: { Arlecchino: states, Fischl: states },
})

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.importGOOD(
    structuredClone(van) as unknown as Exported,
    false,
    false,
    false
  )
  const teamId = 'team_18'
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    rotationTime: 21,
    attacks: { Arlecchino: Array.from({ length: 30 }, (_, i) => attack(i)) },
    kqm: {
      ...initTeamOpt().kqm!,
      attacks: { Yelan: [attack(1), attack(2)] },
    },
  }
  database.teams.set(teamId, { teamOpt })
  return { database, teamId }
}
const teamIn = (good: Exported, teamId: string) =>
  (good['teams'] as unknown as Record<string, unknown>[]).find(
    (t) => t['id'] === teamId
  )!
const importInto = (good: Exported) => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.importGOOD(JSON.parse(JSON.stringify(good)), false, false, false)
  return database
}

describe("a database export's attack lists", () => {
  it('are packed beside the team settings, and come back exactly on import', () => {
    const { database, teamId } = setup()
    const stored = database.teams.get(teamId)!.teamOpt!
    const good = database.exportGOOD()
    const team = teamIn(good, teamId)
    const teamOpt = team['teamOpt'] as Record<string, unknown>
    expect(teamOpt['attacks']).toBeUndefined()
    expect(
      (teamOpt['kqm'] as Record<string, unknown>)['attacks']
    ).toBeUndefined()
    expect(team['packedAttacks']).toBeDefined()
    // (the settings stay where any reader finds them)
    expect(teamOpt['rotationTime']).toBe(21)

    const back = importInto(good).teams.get(teamId)!.teamOpt!
    expect(back).toEqual(stored)
  })

  it('come back exactly through the progressive import too', async () => {
    const { database, teamId } = setup()
    const stored = database.teams.get(teamId)!.teamOpt!
    const good = database.exportGOOD()
    const into = new ArtCharDatabase(1, new SandboxStorage())
    await into.importGOODAsync(
      JSON.parse(JSON.stringify(good)),
      false,
      false,
      false
    )
    expect(into.teams.get(teamId)!.teamOpt!).toEqual(stored)
  })

  it('come back exactly where the team alone is imported', () => {
    const { database, teamId } = setup()
    const { teams } = database
    const packed = packTeamAttacks(
      teams.export(
        teamId,
        teams.get(teamId)!.loadoutData.map(defLoadoutExportSetting)
      )
    )
    expect(packed).toHaveProperty('packedAttacks')
    const text = JSON.stringify(packed)
    const into = new ArtCharDatabase(1, new SandboxStorage())
    const added = into.teams.import(packed)
    expect(into.teams.get(added)!.teamOpt).toEqual(teams.get(teamId)!.teamOpt)
    // (what is imported is left as it was)
    expect(JSON.stringify(packed)).toBe(text)
  })

  it('take far less room than the lists as they are', () => {
    const { database, teamId } = setup()
    const packed = JSON.stringify(teamIn(database.exportGOOD(), teamId))
    const plain = JSON.stringify({
      ...teamIn(database.exportGOOD(), teamId),
      packedAttacks: undefined,
      teamOpt: database.teams.get(teamId)!.teamOpt,
    })
    expect(packed.length).toBeLessThan(plain.length / 3)
  })

  it('still import from an export made before they were packed', () => {
    const { database, teamId } = setup()
    const stored = database.teams.get(teamId)!.teamOpt!
    const good = database.exportGOOD()
    const team = teamIn(good, teamId)
    delete team['packedAttacks']
    team['teamOpt'] = stored
    expect(importInto(good).teams.get(teamId)!.teamOpt).toEqual(stored)
    // (and an export without them at all, as Genshin Optimizer's)
    const other = importInto(structuredClone(van) as unknown as Exported)
    expect(other.teams.get(teamId)!.teamOpt).toBeUndefined()
  })

  it('stay as they are when packing would not give them back exactly', () => {
    const odd = {
      id: 'team_x',
      teamOpt: {
        attacks: {
          Bennett: [
            {
              path: ['skill', 'press'],
              hits: 1,
              states: [{ owner: 'Bennett', path: ['a\u0001b'], value: 'on' }],
            },
          ],
        },
      },
    }
    expect(packTeamAttacks(odd)).toBe(odd)
  })
})

describe('edge cases of a packed team', () => {
  const json = <V>(v: V): V => JSON.parse(JSON.stringify(v))
  const roundTrip = (team: unknown) =>
    unpackTeamAttacks(json(packTeamAttacks(team)))
  const state = { owner: 'Bennett', path: ['Bennett', 'c6'], value: 'on' }
  const team = (teamOpt: Record<string, unknown>) => ({
    id: 'team_x',
    name: 'X',
    teamOpt,
  })

  it('is left as it is without any attack (an empty list packed would only grow)', () => {
    const empty = team({ rotationTime: 20, attacks: {}, kqm: { attacks: {} } })
    expect(packTeamAttacks(empty)).toBe(empty)
    const none = team({ rotationTime: 20 })
    expect(packTeamAttacks(none)).toBe(none)
  })

  it('keeps every setting as it was, a KQM part that is no object too', () => {
    for (const kqm of [null, 'x', undefined, {}, { refinement5: 1 }]) {
      const original = team({
        rotationTime: 20,
        attacks: { Bennett: [{ path: ['skill', 'press'], states: [state] }] },
        ...(kqm !== undefined ? { kqm } : {}),
      })
      const packed = packTeamAttacks(original) as Record<string, unknown>
      expect(packed['packedAttacks']).toBeDefined()
      expect(roundTrip(original)).toEqual(json(original))
    }
  })

  it('gives back only KQM lists, or only Team optimize ones, where they were', () => {
    const kqmOnly = team({
      kqm: { refinement5: 1, attacks: { Bennett: [{ states: [state] }] } },
    })
    expect(roundTrip(kqmOnly)).toEqual(kqmOnly)
    const teamOptOnly = team({ attacks: { Bennett: [{ states: [state] }] } })
    expect(roundTrip(teamOptOnly)).toEqual(teamOptOnly)
  })

  it('keeps lists it cannot pack (other fields, mixed entries) and repeated entries as they are', () => {
    const original = team({
      attacks: {
        Bennett: [
          {
            // (fields in another order: the same state)
            states: [{ value: '', path: ['Bennett', 'c6'], owner: 'Bennett' }],
            limits: [state, { owner: 'Bennett', path: ['x'], hits: 0.5 }],
            other: [{ ...state, extra: 1 }],
            twice: [state, state],
            none: [],
          },
        ],
      },
    })
    expect(roundTrip(original)).toEqual(json(original))
  })

  it('stays as it is for data the packed form cannot hold', () => {
    for (const odd of [
      // (a list's own marker, an empty path part)
      { attacks: { Bennett: [{ description: { $s: 0 }, states: [state] }] } },
      { attacks: { Bennett: [{ states: [{ ...state, path: [''] }] }] } },
    ]) {
      const original = team(odd)
      expect(packTeamAttacks(original)).toBe(original)
    }
  })

  it('imports without its lists when the packed field is damaged, never failing', () => {
    const packed = json(
      packTeamAttacks(
        team({ attacks: { Bennett: [{ states: [state] }] } })
      ) as Record<string, unknown>
    )
    const field = packed['packedAttacks'] as Record<string, unknown>
    for (const damaged of [
      { ...field, refs: [] },
      { ...field, lists: [[7, 9]] },
      { ...field, data: 'x' },
      { ...field, $packed: 2 },
      null,
      'text',
    ]) {
      const out = unpackTeamAttacks({ ...packed, packedAttacks: damaged }) as
        | Record<string, unknown>
        | undefined
      expect(out?.['packedAttacks']).toBeUndefined()
      expect((out?.['teamOpt'] as Record<string, unknown>)?.['attacks']).toBe(
        undefined
      )
      expect(out?.['name']).toBe('X')
    }
  })
})
