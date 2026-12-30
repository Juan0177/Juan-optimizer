/**
 * Team optimize's replay of a written rotation in the replay worker (`backgroundTeamReplay`: its
 * snapshot of the team's part of the database) plays what it plays on the page's database: the
 * Optimize gear dialog's timed set effects, every set a candidate
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  databaseSnapshot,
  parseFrameData,
  parseTiming,
  simTeamOf,
  teamOptMembers,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  KqmBuildCommand,
  KqmBuildReply,
  KqmReplaySetup,
} from '../kqmBuildPool'
import { backgroundTeamReplay, type KqmReplayRequest } from '../kqmReplayClient'
import { setup, teams } from './playedTeams'

describe('a team replay on the replay worker’s snapshot', () => {
  for (const team of teams.slice(0, 4))
    it(`${team.name}: the same attacks as on the page`, () => {
      const { database, teamId } = setup(team)
      const { dbIndex, entries } = databaseSnapshot(database, { teamId })
      const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
      const [page, worker] = [database, copy].map((db) => {
        const members = teamOptMembers(db, teamId)
        const own = simTeamOf(members, db).gear
        return writtenTeamReplay({
          database: db,
          teamId,
          members,
          gender: 'F',
          teamOpt: initTeamOpt(),
          names: team.members.map((characterKey) => ({
            characterKey,
            name: characterKey,
          })),
          text: team.text,
          opener: '',
          timing: parseTiming(null),
          frameData: parseFrameData(null),
          includeEnergy: false,
        })!({
          gear: Object.fromEntries(
            Object.entries(own).map(([k, gear]) => [
              k,
              {
                ...gear,
                candidates: { sets: allArtifactSetKeys, weapons: [] },
              },
            ])
          ),
          overrides: {},
        }).attacks
      })
      expect(Object.values(page).flat().length).toBeGreaterThan(4)
      expect(worker).toEqual(page)
    })

  it('uses the builder snapshot for each run and drops its setup on a database change', async () => {
    const team = teams.find((t) => t.members.includes('Mualani'))!
    const { database, teamId } = setup(team)
    const members = teamOptMembers(database, teamId)
    const snapshot = databaseSnapshot(database, {
      teamId,
      artifacts: 'team',
      omitTeamAttacks: true,
    })
    const options: KqmReplaySetup = {
      teamId,
      gender: 'F',
      teamOpt: initTeamOpt(),
      names: team.members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      text: team.text,
      opener: '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
    }
    const input = {
      constellations: {},
      gear: simTeamOf(members, database).gear,
      overrides: { ownBuild: false },
    }
    const page = writtenKqmReplay({ ...options, database, members })!
    let meters: string[] = []
    const expected = page({
      ...input,
      onPlay(sim) {
        meters = (sim.resources ?? []).map((r) => r.name)
      },
    })
    expect(meters).toContain('Nightsoul points')
    const replies: KqmBuildReply[] = []
    const scope = {
      onmessage: undefined as
        | ((event: { data: KqmBuildCommand }) => void)
        | undefined,
      postMessage: (reply: KqmBuildReply) => replies.push(reply),
    }
    vi.stubGlobal('self', scope)
    try {
      await import('../kqmBuild.worker.js')
      const send = (data: KqmBuildCommand) => scope.onmessage!({ data })
      const play = {
        type: 'play',
        id: 1,
        key: snapshot.key,
        runId: 7,
        input,
      } as const
      send({ type: 'data', ...snapshot })
      send({ ...play, setup: options })
      expect(replies.pop()).toEqual({ type: 'played', id: 1, played: expected })
      send(play)
      expect(replies.pop()).toEqual({ type: 'played', id: 1, played: expected })
      send({ ...play, runId: 8 })
      expect(replies.pop()).toEqual({ type: 'missing', id: 1 })
      send({ type: 'data', ...snapshot, key: 'next' })
      send({ ...play, key: 'next' })
      expect(replies.pop()).toEqual({ type: 'missing', id: 1 })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('KQM replay on a slim snapshot (omitTeamAttacks) matches the page database', () => {
    const team = teams[0]
    const { database, teamId } = setup(team)
    const { dbIndex, entries } = databaseSnapshot(database, {
      teamId,
      omitTeamAttacks: true,
    })
    const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    const [page, worker] = [database, copy].map((db) => {
      const members = teamOptMembers(db, teamId)
      const own = simTeamOf(members, db).gear
      return writtenKqmReplay({
        database: db,
        teamId,
        members,
        gender: 'F',
        teamOpt: initTeamOpt(),
        names: team.members.map((characterKey) => ({
          characterKey,
          name: characterKey,
        })),
        text: team.text,
        opener: '',
        timing: parseTiming(null),
        frameData: parseFrameData(null),
      })!({
        constellations: {},
        gear: Object.fromEntries(
          Object.entries(own).map(([k, gear]) => [
            k,
            {
              ...gear,
              candidates: { sets: allArtifactSetKeys, weapons: [] },
            },
          ])
        ),
        overrides: { ownBuild: false },
      })
    })
    expect(worker.attacks).toEqual(page.attacks)
    expect(worker.energy).toEqual(page.energy)
  })
})

describe('a team replay’s worker', () => {
  class FakeWorker {
    static made: FakeWorker[] = []
    static isUp = true
    onmessage?: (event: { data: unknown }) => void
    onerror?: (event: { preventDefault: () => void }) => void
    terminate = vi.fn()
    setups: (string | undefined)[] = []
    constructor() {
      FakeWorker.made.push(this)
    }
    postMessage(data: KqmReplayRequest) {
      if (!FakeWorker.isUp) return
      if (data.type === 'setup') {
        this.setups.push(data.team?.text)
        return
      }
      const { id } = data
      const played = { rotationTime: this.setups.length }
      setTimeout(() => this.onmessage?.({ data: { id, played } }), 10)
    }
  }
  const [team] = teams
  const { database, teamId } = setup(team)
  const optionsOf = (text: string) => ({
    database,
    teamId,
    members: teamOptMembers(database, teamId),
    gender: 'F' as const,
    teamOpt: initTeamOpt(),
    names: team.members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    text,
    opener: '',
    timing: parseTiming(null),
    frameData: parseFrameData(null),
  })
  const replayOf = (text: string, keepWorker?: boolean) =>
    backgroundTeamReplay(optionsOf(text), keepWorker)
  const input = { gear: {}, overrides: {} }
  const play = async (text: string, keepWorker?: boolean) => {
    const { replay, close } = replayOf(text, keepWorker)
    const played = replay!(input)
    await vi.advanceTimersByTimeAsync(10)
    close()
    return (await played)?.rotationTime
  }

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    FakeWorker.made = []
    FakeWorker.isUp = true
    vi.restoreAllMocks()
  })
  const useFakes = () => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', FakeWorker)
  }

  it('plays one rotation, and the next ones too where it is kept', async () => {
    useFakes()
    await play('A')
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce()
    expect(await play('B', true)).toBe(1)
    expect(await play('C', true)).toBe(2)
    expect(FakeWorker.made).toHaveLength(2)
    const [, kept] = FakeWorker.made
    expect(kept.setups).toEqual(['B', 'C'])
    // (two at once: one each, and one of them is kept)
    const both = [play('D', true), play('E', true)]
    await vi.advanceTimersByTimeAsync(10)
    await Promise.all(both)
    expect(FakeWorker.made).toHaveLength(3)
    const ended = () =>
      FakeWorker.made.map(({ terminate }) => terminate.mock.calls.length)
    expect(ended()).toEqual([1, 1, 0])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(ended()).toEqual([1, 1, 1])
  })

  it('plays on the page where its file does not load, as without workers', async () => {
    useFakes()
    FakeWorker.isUp = false
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onPage = writtenTeamReplay(optionsOf(team.text))!(input)
    const { replay, close } = replayOf(team.text, true)
    const both = [replay!(input), replay!(input)]
    // (a connection that is gone: each start of it fails)
    for (let i = 0; i < 3; i++) {
      FakeWorker.made.at(-1)!.onerror?.({ preventDefault() {} })
      await vi.advanceTimersByTimeAsync(4000)
    }
    expect(FakeWorker.made).toHaveLength(3)
    for (const played of await Promise.all(both))
      expect(played?.rotationTime).toBe(onPage?.rotationTime)
    expect((await replay!(input))?.rotationTime).toBe(onPage?.rotationTime)
    expect(warned).toHaveBeenCalledOnce()
    close()
    FakeWorker.isUp = true
    await play('B', true)
    expect(FakeWorker.made).toHaveLength(4)
  })

  it('ends one that still plays: it would hold up the next', async () => {
    useFakes()
    const { replay, close } = replayOf('A', true)
    const played = Promise.resolve(replay!(input))
    const failed = expect(played).rejects.toThrow()
    close()
    await failed
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce()
    await play('B', true)
    expect(FakeWorker.made).toHaveLength(2)
  })
})
