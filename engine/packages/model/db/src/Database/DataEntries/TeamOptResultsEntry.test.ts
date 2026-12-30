import { SandboxStorage } from '@genshin-optimizer/common/database'
import { unzipFromB64Gzip } from '@genshin-optimizer/common/util'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { initTeamOpt } from '../DataManagers/TeamOpt'
import { validateTeamOpt } from '../DataManagers/teamOptSchema'
import type { TeamOptSavedRun } from './TeamOptResultsEntry'
import { runChangedAt, runStorageKey } from './TeamOptResultsEntry'

const run = (): TeamOptSavedRun => ({
  savedAt: 1_700_000_000_000,
  seconds: 4.2,
  requirementsKey: '[{"statFilters":{}}]',
  inputsKey: '{"members":[]}',
  teamOpt: { ...initTeamOpt(), rotationTime: 21, topN: 3 },
  result: {
    builds: { Mitya: { flower: 'artifact_1', plume: undefined } },
    weapons: { Mitya: 'weapon_1' },
    before: { total: 1 },
    after: { total: 2 },
  },
})

/** A played attack's buff states, as every hit of a written rotation carries them */
const states = Array.from({ length: 50 }, (_, i) => ({
  owner: 'Sucrose',
  path: ['Sucrose', `cond${i}`],
  value: i % 2 ? 'on' : '',
}))
const playedRun = (): TeamOptSavedRun => {
  const attack = {
    path: ['skill', 'dmg'],
    hits: 1,
    hitMode: 'avgHit',
    statSnapshots: ['atk', 'critRate_', 'critDMG_'].map((stat) => ({
      stat,
      path: ['total', stat],
      onField: 'Sucrose',
      states,
    })),
  }
  return {
    ...run(),
    teamOpt: {
      ...run().teamOpt,
      attacks: { Sucrose: Array.from({ length: 40 }, () => attack) },
    } as never,
    result: { ...run().result, attacks: { Sucrose: [attack, attack] } },
  }
}

const sensitivity = {
  key: 'k',
  cells: { Mitya: { 'sub:critRate_': 0.0123, 'talent:burst': null } },
  done: true,
}

const textIn = (storage: SandboxStorage, team: string) =>
  JSON.parse(storage.getString(runStorageKey(team))!)
/** A saved result as its packed JSON */
const jsonIn = (storage: SandboxStorage, team: string): unknown =>
  JSON.parse(unzipFromB64Gzip(textIn(storage, team).gzip))

describe('database.teamOptResults (last Team Optimize results)', () => {
  it('keeps a summary of each result (damage, rotation time, members) for the Teams page', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    first.teamOptResults.setRun('team_1', run())
    expect(first.teamOptResults.get().runs['team_1'].summary).toEqual({
      total: 2,
      rotationTime: 21,
      members: ['Mitya'],
    })
    const second = new ArtCharDatabase(1, storage)
    expect(second.teamOptResults.getSummary('team_1')).toEqual({
      total: 2,
      rotationTime: 21,
      members: ['Mitya'],
    })
    expect(second.teamOptResults.getSummary('team_2')).toBeUndefined()
  })

  it('keeps a team’s damage with its current builds beside its result, across a reload', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    const teamId = first.teams.new()
    const current = { total: 9, rotationTime: 20, members: ['Mitya'] }
    first.teamOptResults.setCurrent(teamId, current)
    // (a result saved, or forgotten, leaves it)
    first.teamOptResults.setRun(teamId, run())
    const second = new ArtCharDatabase(1, storage)
    expect(second.teamOptResults.getCurrent(teamId)).toEqual(current)
    expect(second.teamOptResults.getSummary(teamId)?.total).toBe(2)
    second.teamOptResults.setRun(teamId, undefined)
    expect(second.teamOptResults.getCurrent(teamId)).toEqual(current)
    // (the same again saves nothing)
    let saves = 0
    second.teamOptResults.follow(() => saves++)
    second.teamOptResults.setCurrent(teamId, { ...current })
    second.teamOptResults.setCurrent('team_other', undefined)
    expect(saves).toBe(0)
    second.teams.remove(teamId)
    expect(second.teamOptResults.getCurrent(teamId)).toBeUndefined()
    const third = new ArtCharDatabase(1, storage)
    expect(third.teamOptResults.get()).toEqual({ runs: {} })
  })

  it('drops a current damage that is not one', () => {
    const kept = {
      total: 5,
      members: [],
      key: 'k',
      states: [{ path: ['WolfsGravestone', 'WolfishTracker'], value: 'on' }],
    }
    const storage = new SandboxStorage()
    storage.set('teamOptResults', {
      runs: {},
      current: {
        a: { total: 'x', members: [] },
        b: { total: 5, members: [] },
        c: { total: 5, members: [], states: [{ path: 'x' }] },
        d: kept,
      },
    })
    const { teamOptResults } = new ArtCharDatabase(1, storage)
    expect(teamOptResults.get().current).toEqual({
      b: { total: 5, members: [] },
      d: kept,
    })
  })

  it('works out the summary of a result saved before summaries were kept, without writing', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    first.teamOptResults.setRun('team_1', run())
    // (an older index: no summary)
    const { summary: _, ...index } = first.teamOptResults.get().runs['team_1']
    first.teamOptResults.set({ runs: { team_1: index } })
    const second = new ArtCharDatabase(1, storage)
    expect(second.teamOptResults.get().runs['team_1'].summary).toBeUndefined()
    expect(second.teamOptResults.getSummary('team_1')).toMatchObject({
      total: 2,
      rotationTime: 21,
    })
    expect(second.teamOptResults.get().runs['team_1'].summary).toBeUndefined()
  })

  it('keeps a team’s result across a reload of the database', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    first.teamOptResults.setRun('team_1', run())
    const second = new ArtCharDatabase(1, storage)
    expect(second.teamOptResults.getRun('team_1')).toEqual(
      JSON.parse(JSON.stringify(run()))
    )
    expect(second.teamOptResults.get().runs['team_1']).toEqual({
      savedAt: run().savedAt,
      changedAt: expect.any(Number),
      summary: { total: 2, rotationTime: 21, members: ['Mitya'] },
    })
  })

  it('keeps a gear fingerprint when provided and leaves earlier runs without one', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    first.teamOptResults.setRun('team_1', { ...run(), gearKey: 'gear' })
    first.teamOptResults.setRun('team_2', run())
    const second = new ArtCharDatabase(1, storage)
    expect(second.teamOptResults.getRun('team_1')?.gearKey).toBe('gear')
    expect(second.teamOptResults.getRun('team_2')?.gearKey).toBeUndefined()
  })

  it('keeps each result packed under its own key, the entry only its index', () => {
    const storage = new SandboxStorage()
    const results = new ArtCharDatabase(1, storage).teamOptResults
    results.setRun('team_1', playedRun())
    results.setRun('team_2', run())
    const raw = JSON.stringify(
      Object.fromEntries(
        Object.entries(playedRun()).filter(([k]) => k !== 'savedAt')
      )
    )
    const packed = storage.getString(runStorageKey('team_1')) ?? ''
    // (every attack's states written once, and compressed)
    const json = unzipFromB64Gzip(textIn(storage, 'team_1').gzip)
    expect(json.length).toBeLessThan(raw.length / 10)
    expect(packed.length).toBeLessThan(json.length / 2)
    expect(storage.getString('teamOptResults')).not.toContain('artifact_1')
    expect(
      new ArtCharDatabase(1, storage).teamOptResults.getRun('team_1')
    ).toEqual(JSON.parse(JSON.stringify(playedRun())))
  })

  it('gives a copy of its own: the page may change it', () => {
    const results = new ArtCharDatabase(1, new SandboxStorage()).teamOptResults
    results.setRun('team_1', run())
    const first = results.getRun('team_1')!
    first.result.weapons['Mitya'] = 'weapon_2'
    expect(Object.isFrozen(first.result)).toBe(false)
    expect(results.getRun('team_1')?.result.weapons['Mitya']).toBe('weapon_1')
  })

  it('moves the results an older version kept inside the entry to their own keys', () => {
    const storage = new SandboxStorage()
    const old = { ...playedRun(), sensitivity: { 0: sensitivity } }
    storage.set('teamOptResults', { runs: { team_1: old } })
    const results = new ArtCharDatabase(1, storage).teamOptResults
    expect(storage.getString(runStorageKey('team_1'))).toBeDefined()
    expect((storage.getString('teamOptResults') ?? '').length).toBeLessThan(500)
    expect(results.getRun('team_1')).toEqual(JSON.parse(JSON.stringify(old)))
    expect(results.get().runs['team_1']?.sensitivity).toEqual({
      0: sensitivity,
    })
  })

  it('drops a sensitivity keyed by the attacks’ whole JSON (older versions: megabytes)', () => {
    const storage = new SandboxStorage()
    const results = new ArtCharDatabase(1, storage).teamOptResults
    results.setRun('team_1', run())
    results.setSensitivity('team_1', run().savedAt, 0, {
      ...sensitivity,
      key: JSON.stringify(playedRun().teamOpt.attacks),
    })
    expect(results.get().runs['team_1']?.sensitivity).toBeUndefined()
    results.setSensitivity('team_1', run().savedAt, 0, sensitivity)
    // (an older result's: left out)
    results.setSensitivity('team_1', 5, 0, { ...sensitivity, key: 'old' })
    expect(
      new ArtCharDatabase(1, storage).teamOptResults.get().runs['team_1']
        ?.sensitivity
    ).toEqual({ 0: sensitivity })
  })

  it('forgets a team’s result, and only that one', () => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    database.teamOptResults.setRun('team_1', run())
    database.teamOptResults.setRun('team_2', run())
    database.teamOptResults.setRun('team_1', undefined)
    expect(Object.keys(database.teamOptResults.get().runs)).toEqual(['team_2'])
    expect(storage.getString(runStorageKey('team_1'))).toBeUndefined()
    expect(database.teamOptResults.getRun('team_1')).toBeUndefined()
  })

  it('moves its results along with the database to another storage', () => {
    const first = new ArtCharDatabase(1, new SandboxStorage())
    const second = new ArtCharDatabase(2, new SandboxStorage())
    first.teamOptResults.setRun('team_1', playedRun())
    second.teamOptResults.setRun('team_9', run())
    first.swapStorage(second)
    const reloadedFirst = new ArtCharDatabase(1, first.storage).teamOptResults
    const reloadedSecond = new ArtCharDatabase(2, second.storage).teamOptResults
    expect(reloadedFirst.getRun('team_1')).toEqual(
      JSON.parse(JSON.stringify(playedRun()))
    )
    expect(reloadedFirst.getRun('team_9')).toBeUndefined()
    expect(reloadedSecond.getRun('team_9')).toEqual(
      JSON.parse(JSON.stringify(run()))
    )
    expect(first.storage.getString(runStorageKey('team_9'))).toBeUndefined()
  })

  it('removes a stored result its index no longer lists, and drops one whose settings no longer validate', () => {
    const storage = new SandboxStorage()
    new ArtCharDatabase(1, storage).teamOptResults.setRun('team_1', run())
    storage.setString(runStorageKey('team_7'), '{}')
    new ArtCharDatabase(1, storage)
    expect(storage.getString(runStorageKey('team_7'))).toBeUndefined()
    expect(storage.getString(runStorageKey('team_1'))).toBeDefined()
    const raw = jsonIn(storage, 'team_1') as { data: Record<string, unknown> }
    raw.data['teamOpt'] = 'not settings'
    storage.set(runStorageKey('team_1'), raw)
    expect(
      new ArtCharDatabase(1, storage).teamOptResults.getRun('team_1')
    ).toBeUndefined()
  })

  it('reads a result that an older version kept as its JSON, and none in a text that is no result', () => {
    const storage = new SandboxStorage()
    new ArtCharDatabase(1, storage).teamOptResults.setRun('team_1', playedRun())
    storage.set(runStorageKey('team_1'), jsonIn(storage, 'team_1'))
    expect(
      new ArtCharDatabase(1, storage).teamOptResults.getRun('team_1')
    ).toEqual(JSON.parse(JSON.stringify(playedRun())))
    for (const broken of [
      '{"$packed":1',
      '{"gzip":"H4sIAAAAAAAA"}',
      '{"gzip":1}',
      'no result',
      'null',
    ]) {
      storage.setString(runStorageKey('team_1'), broken)
      const { teamOptResults } = new ArtCharDatabase(1, storage)
      expect(teamOptResults.getRun('team_1')).toBeUndefined()
      expect(teamOptResults.getSummary('team_1')?.total).toBe(2)
    }
  })

  it('is one for no members to a tab with a version that does not know it compressed', () => {
    const storage = new SandboxStorage()
    new ArtCharDatabase(1, storage).teamOptResults.setRun('team_1', run())
    // (as that one read it: what it can't read it drops)
    const { teamOpt, result } = textIn(storage, 'team_1')
    expect(validateTeamOpt(teamOpt)).toBeDefined()
    expect(result).toEqual({ builds: {}, weapons: {} })
  })

  it('is never part of a GOOD export or import', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.teamOptResults.setRun('team_1', run())
    const good = database.exportGOOD() as Record<string, unknown>
    expect(JSON.stringify(good)).not.toContain('teamOptResults')
    expect(JSON.stringify(good)).not.toContain('artifact_1')
    const other = new ArtCharDatabase(1, new SandboxStorage())
    other.importGOOD(
      { ...good, teamOptResults: { runs: { team_1: run() } } } as never,
      false,
      false,
      false
    )
    expect(other.teamOptResults.get().runs).toEqual({})
  })

  it('drops what is not a result, and clears with the database', () => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    database.teamOptResults.set({
      runs: {
        ok: run(),
        noResult: { ...run(), result: undefined },
        noBuilds: { ...run(), result: { weapons: {} } },
        notAnObject: 5,
        noKey: { savedAt: 1 },
      } as never,
    })
    expect(Object.keys(database.teamOptResults.get().runs)).toEqual(['ok'])
    database.clear()
    expect(database.teamOptResults.get().runs).toEqual({})
    expect(storage.getString(runStorageKey('ok'))).toBeUndefined()
  })
})

describe('when a team’s result last changed', () => {
  const NOW = 1_800_000_000_000
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
  afterEach(() => void vi.useRealTimers())

  const changedAt = ({ teamOptResults }: ArtCharDatabase, team = 'team_1') =>
    runChangedAt(teamOptResults.get().runs[team])

  it('is when it was saved, across a reload, whenever it was found', () => {
    const storage = new SandboxStorage()
    new ArtCharDatabase(1, storage).teamOptResults.setRun('team_1', run())
    expect(changedAt(new ArtCharDatabase(1, storage))).toBe(NOW)
  })

  it('is later than that of the one before, also with a clock that was put back', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const { teamOptResults } = database
    teamOptResults.setRun('team_1', run())
    const before = teamOptResults.getRun('team_1')
    teamOptResults.setRun('team_1', run())
    expect(changedAt(database)).toBe(NOW + 1)
    vi.setSystemTime(NOW - 86_400_000)
    // (Undo puts the one before back: it is the team's last then)
    teamOptResults.setRun('team_1', before)
    expect(changedAt(database)).toBe(NOW + 2)
    vi.setSystemTime(NOW + 1000)
    teamOptResults.setRun('team_1', run())
    expect(changedAt(database)).toBe(NOW + 1000)
  })

  it('stays where only what raises its damage was worked out', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.teamOptResults.setRun('team_1', run())
    vi.setSystemTime(NOW + 1000)
    database.teamOptResults.setSensitivity(
      'team_1',
      run().savedAt,
      0,
      sensitivity
    )
    expect(changedAt(database)).toBe(NOW)
  })

  it('is when it was found, for one from before that was kept', () => {
    const storage = new SandboxStorage()
    const first = new ArtCharDatabase(1, storage)
    first.teamOptResults.setRun('team_1', run())
    const { changedAt: _, ...index } = first.teamOptResults.get().runs['team_1']
    first.teamOptResults.set({ runs: { team_1: index } })
    expect(changedAt(new ArtCharDatabase(1, storage))).toBe(run().savedAt)
  })
})

describe('saved from a database that is not the newest one of its storage (a run’s)', () => {
  const later = (): TeamOptSavedRun => ({ ...run(), savedAt: 2e12, seconds: 9 })
  /** The one a run started with, and one opened since: by another tab, or by Drive sync */
  function open() {
    const storage = new SandboxStorage()
    const results = () => new ArtCharDatabase(1, storage).teamOptResults
    results().setRun('team_1', run())
    return { older: results(), newer: results(), reload: results }
  }

  it('is added to what was saved since', () => {
    const { older, newer, reload } = open()
    newer.setRun('team_2', later())
    newer.setCurrent('team_2', { total: 5, members: ['Mitya'] })
    older.setRun('team_3', run())
    older.setCurrent('team_3', { total: 6, members: ['Mitya'] })
    const { runs, current } = reload().get()
    expect(Object.keys(runs).sort()).toEqual(['team_1', 'team_2', 'team_3'])
    expect(Object.keys(current ?? {}).sort()).toEqual(['team_2', 'team_3'])
    expect(reload().getRun('team_2')).toEqual(later())
  })

  it('leaves a team’s later result as it is', () => {
    const { older, newer, reload } = open()
    newer.setRun('team_1', later())
    older.setSensitivity('team_1', run().savedAt, 0, sensitivity)
    older.setRun('team_2', run())
    for (const results of [older, reload()]) {
      expect(results.getRun('team_1')).toEqual(later())
      expect(results.getRun('team_2')).toEqual(run())
    }
  })

  it('takes the place of a team’s other result: it is the last', () => {
    const { older, newer, reload } = open()
    newer.setRun('team_1', later())
    const before = runChangedAt(newer.get().runs['team_1'])
    older.setRun('team_1', run())
    expect(reload().getRun('team_1')).toEqual(run())
    expect(runChangedAt(reload().get().runs['team_1'])).toBeGreaterThan(before)
  })

  it('brings none back that was discarded', () => {
    const { older, newer, reload } = open()
    newer.setRun('team_1', undefined)
    expect(older.getRun('team_1')).toBeDefined()
    older.setRun('team_1', undefined)
    expect(older.getRun('team_1')).toBeUndefined()
    older.setRun('team_2', run())
    expect(Object.keys(reload().get().runs)).toEqual(['team_2'])
  })
})
