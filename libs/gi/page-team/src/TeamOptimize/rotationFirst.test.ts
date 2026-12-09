// @vitest-environment jsdom
/**
 * The writer can count the first few rotations from the start instead of the repeating pace (a
 * user request: is skipping a Burst better in a timed challenge's first rotation?). With every
 * cooldown ready at the start, nothing waits; the time and hits are per rotation of those played;
 * KQM's replay counts the same rotations.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { rotationBuffDefaults } from '@genshin-optimizer/engine/sim'
import {
  simulateWritten,
  teamOptMembers,
  writtenSeconds,
  writtenWaits,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptKqm } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { firstRotations, STEADY_REPEATS } from './RotationTiming'
import { applyWritten, kqmRotationReplay, simTeamFor } from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Sucrose', 'Bennett']
// (two Skills a rotation: free the first time through, then each waits for a 15 s charge)
const TEXT = 'Sucrose E -> Bennett N1 N1 -> Sucrose E -> Bennett N1'

const stored = new Map<string, string>()
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, String(v)),
      removeItem: (k: string) => stored.delete(k),
      clear: () => stored.clear(),
      key: (i: number) => [...stored.keys()][i] ?? null,
      get length() {
        return stored.size
      },
    },
  })
})
afterAll(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
})

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: key === 'Sucrose' ? 1 : 6,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const members = teamOptMembers(database, teamId)
  const names = members.map(({ characterKey }) => ({
    characterKey,
    name: characterKey,
  }))
  return { database, teamId, members, names }
}

describe('KQM rotation preview weapon locks', () => {
  const locked: TeamOptKqm = {
    ...defaultTeamOptKqm,
    constellations: { Sucrose: 1 },
    lockedWeapons: { Sucrose: [{ key: 'SacrificialFragments' }] },
  }

  it('samples Sacrificial resets at the locked refinement before a build exists', () => {
    const { database, teamId, members, names } = setup()
    const optionalSkillRate = (kqm: TeamOptKqm) => {
      const played = simulateWritten({
        text: 'Sucrose E E E? -> Bennett N1',
        opener: '',
        timing: { edits: {}, rotations: 1 },
        frameData: {},
        team: simTeamFor(members, database, kqm),
        names,
        members,
        database,
        teamId,
        gender: 'F',
        openerWarning: (warning) => warning,
        kqm: true,
      })!.counted!.sim
      return (played.samples ?? [{ probability: 1, result: played }]).reduce(
        (rate, { probability, result }) =>
          rate + (result.optionalSkills?.[0]?.played ? probability : 0),
        0
      )
    }
    const r1 = optionalSkillRate({
      ...locked,
      refinements: { SacrificialFragments: 1 },
    })
    const r5 = optionalSkillRate(locked)
    expect(r1).toBeGreaterThan(0)
    expect(r5).toBeGreaterThan(r1)
    expect(r5).toBeLessThan(1)
    expect(optionalSkillRate({ ...locked, lockedWeapons: undefined })).toBe(0)
  })

  it('keeps the shown KQM build and respects Team optimize’s equipped weapon', () => {
    const { database, teamId } = setup()
    database.weapons.new({
      key: 'MagicGuide',
      level: 90,
      ascension: 6,
      refinement: 4,
      lock: false,
      location: 'Sucrose',
    })
    const members = teamOptMembers(database, teamId)
    const shown: KqmBuild = {
      weapon: { key: 'MappaMare', refinement: 2 },
      sets: { ViridescentVenerer: 4 },
      mains: { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' },
      rolls: {},
    }
    expect(
      simTeamFor(members, database, locked, { Sucrose: shown }).gear.Sucrose
    ).toEqual({
      weapon: 'MappaMare',
      refinement: 2,
      sets: { ViridescentVenerer: 4 },
    })
    expect(
      simTeamFor(members, database, defaultTeamOptKqm).gear.Sucrose
    ).toBeUndefined()
    expect(simTeamFor(members, database).gear.Sucrose).toMatchObject({
      weapon: 'MagicGuide',
      refinement: 4,
    })
  })
})

describe('the first rotations from the start', () => {
  const { database, teamId, members, names } = setup()
  const play = (rotations?: number) =>
    simulateWritten({
      text: TEXT,
      opener: '',
      timing: { edits: {}, ...(rotations && { rotations }) },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: { Sucrose: 1, Bennett: 6 },
        elements: Object.fromEntries(
          MEMBERS.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: {},
      },
      names,
      members,
      database: database as never,
      teamId,
      gender: 'F',
      openerWarning: (w) => w,
    })!
  it('plays the first rotation with every cooldown ready (nothing waits)', () => {
    const repeating = play()
    const first = play(1)
    const perRotation = (r: typeof first) =>
      r.counted!.sim.frames / r.counted!.rotations
    // (the repeating pace waits for the charges: about 30 s; the first rotation runs freely)
    expect(perRotation(repeating) / 60).toBeGreaterThan(25)
    expect(perRotation(first) / 60).toBeLessThan(10)
    expect(first.counted!.rotations).toBe(1)
    expect(Object.keys(first.counted!.sim.stalls ?? {})).toEqual([])
    expect(writtenWaits(first)).toBeUndefined()
    // (the waits shown: Sucrose's Skill, for most of the repeating rotation's extra time)
    const waited = writtenWaits(repeating)!
    expect(waited.waits[0]).toMatchObject({
      characterKey: 'Sucrose',
      action: 'E',
    })
    expect(waited.seconds).toBeGreaterThan(15)
    expect(waited.seconds).toBeLessThanOrEqual(
      (perRotation(repeating) - perRotation(first)) / 60 + 0.5
    )
  })
  it('counts the hits per rotation of those played', () => {
    const one = play(1)
    const two = play(2)
    const hits = (r: typeof one) =>
      Object.values(r.attacks ?? {}).reduce(
        (n, a) => n + (a ?? []).reduce((m, x) => m + (x.hits ?? 1), 0),
        0
      )
    expect(two.counted!.rotations).toBe(2)
    // (the second rotation waits for a charge but deals the same hits)
    expect(hits(two)).toBeCloseTo(hits(one), 5)
    // the timeline shows all of them
    expect(two.sim!.rotationStarts!.length).toBe(2)
  })
  it('counts up to 6 rotations (more is read as 6)', () => {
    expect(play(6).counted!.rotations).toBe(6)
    expect(play(6).sim!.rotationStarts!.length).toBe(6)
    expect(firstRotations({ edits: {}, rotations: 9 })).toBe(6)
    expect(firstRotations({ edits: {} })).toBeUndefined()
  })
  it('KQM’s replay counts the same rotations', () => {
    database.teams.setRotationField(`${teamId}_kqm`, 'Text', TEXT)
    database.teams.setRotationField(
      `${teamId}_kqm`,
      'Timing',
      JSON.stringify({ edits: {}, rotations: 1 })
    )
    const replay = kqmRotationReplay({
      database: database as never,
      teamId,
      members,
      gender: 'F',
      names,
      teamOpt: initTeamOpt(),
    })!
    const played = replay({
      constellations: { Sucrose: 1, Bennett: 6 },
      gear: {},
      overrides: {},
    } as never)
    expect(played.rotationTime).toBeLessThan(10)
    expect(played.stalls).toEqual([])
  })

  it('uses entered attacks while keeping the saved written rotation available', () => {
    const { database, teamId, members, names } = setup()
    const id = `${teamId}_kqm`
    const input = {
      database,
      teamId,
      members,
      names,
      gender: 'F' as const,
      teamOpt: initTeamOpt(),
    }
    database.teams.setRotationField(id, 'Text', TEXT)
    database.teams.setRotationField(id, 'UseAttacks', '1')
    expect(kqmRotationReplay(input)).toBeUndefined()
    expect(database.teams.getRotationField(id, 'Text')).toBe(TEXT)
    database.teams.setRotationField(id, 'UseAttacks', null)
    expect(kqmRotationReplay(input)).toBeTypeOf('function')
  })
})

/**
 * A user report: the first rotation written apart ("First rotation only") was played before the
 * rotations counted from the start, so First 1 counted the repeating rotation instead (its time,
 * none of the opener's hits). Counted from the start with "Counted" ticked, the opener is the
 * first rotation; by default it is a setup before the start (a later user request).
 */
describe('the first rotation written apart, counted from the start', () => {
  const { database, teamId, members, names } = setup()
  // (the opener differs from the rotation: Bursts the rotation does not use)
  const OPENER = 'Sucrose E Q -> Bennett E Q N1'
  const play = (
    rotations: number | undefined,
    opener = OPENER,
    text = TEXT,
    countOpener = true,
    extra: Partial<Parameters<typeof simulateWritten>[0]> = {}
  ) =>
    simulateWritten({
      text,
      opener,
      timing: {
        edits: {},
        ...(rotations && { rotations }),
        ...(countOpener && { countOpener }),
      },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: { Sucrose: 1, Bennett: 6 },
        elements: Object.fromEntries(
          MEMBERS.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: {},
      },
      names,
      members,
      database: database as never,
      teamId,
      gender: 'F',
      openerWarning: (w) => w,
      ...extra,
    })!
  const hits = (r: ReturnType<typeof play>) =>
    Object.values(r.attacks ?? {}).reduce(
      (n, a) => n + (a ?? []).reduce((m, x) => m + (x.hits ?? 1), 0),
      0
    )
  const written = (r: ReturnType<typeof play>) =>
    r.counted!.sim.actions.filter((a) => a.text !== 'Entry')
  it('First 1 is the opener alone: its time and hits, from the start', () => {
    const first = play(1)
    // (the opener played as the rotation itself)
    const alone = play(1, '', OPENER)
    expect(first.counted!.rotations).toBe(1)
    expect(first.counted!.sim.start).toBe(0)
    expect(written(first).map((a) => a.text)).toEqual(
      written(alone).map((a) => a.text)
    )
    expect(written(first).every((a) => a.openerIndex !== undefined)).toBe(true)
    expect(written(first).some((a) => a.index !== undefined)).toBe(false)
    expect(first.counted!.sim.frames).toBe(alone.counted!.sim.frames)
    expect(hits(first)).toBeCloseTo(hits(alone), 5)
    expect(writtenSeconds(first)).toBeCloseTo(writtenSeconds(alone)!, 5)
    // (it differs from what the rotation alone gives)
    expect(hits(first)).not.toBeCloseTo(hits(play(1, '')), 1)
  })
  it('First N: the opener, then the rotation N - 1 times, averaged over N', () => {
    const two = play(2)
    expect(two.counted!.rotations).toBe(2)
    expect(two.sim!.rotationStarts!.length).toBe(2)
    const [, second] = two.sim!.rotationStarts!
    const acts = written(two)
    expect(
      acts
        .filter((a) => a.start < second)
        .every((a) => a.openerIndex !== undefined)
    ).toBe(true)
    expect(
      acts.filter((a) => a.start >= second).every((a) => a.index !== undefined)
    ).toBe(true)
    // (both rotations' hits, per rotation: at least the opener's and the rotation's own, with
    // what the opener leaves ticking into the second, Sucrose's Burst)
    const opener = hits(play(1))
    const rotation = hits(play(1, ''))
    expect(hits(two) * 2).toBeGreaterThanOrEqual(opener + rotation - 1e-6)
    // (an opener counted or not, the waits are the rotations' own)
    expect(writtenWaits(two)?.waits[0]?.characterKey).toBe('Sucrose')
  })
  it('the timeline’s whole play: the opener, then every rotation, nothing counted', () => {
    const whole = play(undefined, OPENER, TEXT, false, {
      repeats: STEADY_REPEATS,
      keep: 'play',
      samples: 1,
      timelineOnly: true,
    })
    expect(whole.counted).toBeUndefined()
    expect(whole.attacks).toEqual({})
    expect(whole.sim!.start).toBe(0)
    expect(whole.sim!.rotationStarts!.length).toBe(STEADY_REPEATS)
    expect(whole.sim!.rotationStarts![0]).toBeGreaterThan(0)
    expect(whole.sim!.actions.some((a) => a.openerIndex !== undefined)).toBe(
      true
    )
    // (the rotations' waits are where they happen)
    expect(whole.sim!.stallSpans!.some((w) => w.label === 'Sucrose E')).toBe(
      true
    )
  })
  it('by default ("Counted" off), the opener is a setup played before the start', () => {
    const setup = play(1, OPENER, TEXT, false)
    expect(setup.counted!.rotations).toBe(1)
    // (the clock starts after it: the rotation's own actions, with what the setup left)
    expect(setup.counted!.sim.start).toBeGreaterThan(0)
    expect(
      setup.counted!.sim.actions.some((a) => a.openerIndex !== undefined)
    ).toBe(false)
    expect(written(setup).map((a) => a.text)).toEqual(
      written(play(1, '')).map((a) => a.text)
    )
    expect(play(3, OPENER, TEXT, false).counted!.rotations).toBe(3)
  })
  it('repeating, the opener still only sets up the loop (not counted)', () => {
    const repeating = play(undefined)
    expect(
      repeating.counted!.sim.actions.some((a) => a.openerIndex !== undefined)
    ).toBe(false)
    // (the same as before: the steady pace of the rotation)
    expect(hits(repeating)).toBeCloseTo(hits(play(undefined, '')), 1)
  })
  it('KQM’s replay counts the opener the same way', () => {
    database.teams.setRotationField(`${teamId}_kqm`, 'Text', TEXT)
    database.teams.setRotationField(`${teamId}_kqm`, 'Opener', OPENER)
    database.teams.setRotationField(
      `${teamId}_kqm`,
      'Timing',
      JSON.stringify({ edits: {}, rotations: 1, countOpener: true })
    )
    const replay = kqmRotationReplay({
      database: database as never,
      teamId,
      members,
      gender: 'F',
      names,
      teamOpt: initTeamOpt(),
    })!
    const played = replay({
      constellations: { Sucrose: 1, Bennett: 6 },
      gear: {},
      overrides: {},
    } as never)
    expect(played.rotationTime).toBeCloseTo(writtenSeconds(play(1))!, 1)
    // ("Counted" off, the default: the rotation after the setup)
    database.teams.setRotationField(
      `${teamId}_kqm`,
      'Timing',
      JSON.stringify({ edits: {}, rotations: 1 })
    )
    // (a replay reads the settings when it is made)
    const setup = kqmRotationReplay({
      database: database as never,
      teamId,
      members,
      gender: 'F',
      names,
      teamOpt: initTeamOpt(),
    })!({
      constellations: { Sucrose: 1, Bennett: 6 },
      gear: {},
      overrides: {},
    } as never)
    expect(setup.rotationTime).toBeCloseTo(
      writtenSeconds(play(1, OPENER, TEXT, false))!,
      1
    )
    database.teams.setRotationField(`${teamId}_kqm`, 'Opener', null)
  })
})

/**
 * A user report: using a rotation kept turning Cryo resonance back on. The buffs a rotation times
 * stay in its attacks; the team's and members' switches are left as they were.
 */
describe('using a rotation leaves the switches as they are', () => {
  const { database, teamId, members, names } = setup()
  const text = 'Bennett E Q -> Sucrose E N1 N1 N1 -> Bennett N1'
  it('the buffs it times ride on its attacks, every switch unchanged', () => {
    const result = simulateWritten({
      text,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      team: {
        members: MEMBERS,
        constellations: { Sucrose: 1, Bennett: 6 },
        elements: Object.fromEntries(
          MEMBERS.map((m) => [m, getCharEle(m)])
        ) as never,
        gear: {},
      },
      names,
      members,
      database: database as never,
      teamId,
      gender: 'F',
      openerWarning: (w) => w,
    })!
    const timed = rotationBuffDefaults(result.counted!.sim)
    expect(timed.length).toBeGreaterThan(0)
    // (Hexerei members' Witch's Homework is set done, as before: not a timed buff)
    const switches = () =>
      JSON.stringify([
        database.teams.get(teamId)!.conditional,
        members.map((m) => {
          const { lockHomework: _, ...rest } = ((
            database.teamChars.get(m.teamCharId)!.conditional as Record<
              string,
              Record<string, string>
            >
          )[m.characterKey] ?? {}) as Record<string, string>
          return {
            ...database.teamChars.get(m.teamCharId)!.conditional,
            [m.characterKey]: rest,
          }
        }),
      ])
    const before = switches()
    applyWritten({
      database: database as never,
      teamId,
      members,
      setTeamOpt: (update) =>
        database.teams.set(teamId, (team) => {
          const draft = structuredClone(team.teamOpt ?? initTeamOpt())
          team.teamOpt = update(draft) ?? draft
        }),
      result,
      text,
      opener: '',
      timing: { edits: {} },
      frameData: {},
      constellations: { Sucrose: 1, Bennett: 6 },
    })
    expect(switches()).toBe(before)
    const states = Object.values(database.teams.get(teamId)!.teamOpt!.attacks)
      .flat()
      .flatMap((a) => a?.states ?? [])
    expect(
      timed.some((d) =>
        states.some(
          (s) => s.owner === d.owner && s.path.join() === d.path.join()
        )
      )
    ).toBe(true)
  })
})
