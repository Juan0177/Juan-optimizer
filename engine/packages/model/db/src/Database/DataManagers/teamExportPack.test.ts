import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import van from '../Van_2025-07-16_19-59-13.json'
import type { TeamOpt, TeamOptAttack } from './TeamOpt'
import { initTeamOpt } from './TeamOpt'
import { packTeamAttacks } from './teamExportPack'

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
