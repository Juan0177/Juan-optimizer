/**
 * Every optional and fallback form, mixed across members, through every way a written rotation
 * is played: steady, a Burst every 2nd / 3rd / both, the first N rotations, an opener counted or
 * not, an empty start, without Bursts, and the energy timeline's replay at each build's ER. What
 * must hold in all of them: no parse or readiness warnings, an optional or fallback action never
 * waited for, a group's rest never played without its first action, nothing shown as "Q/N2",
 * no Burst without Bursts, and in the replay no optional or fallback Burst waiting for Energy.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { flatActions } from '@genshin-optimizer/engine/sim'
import {
  replayWithEnergy,
  simulateWritten,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { teamRotationEnergy } from './rotationReplay'

const MEMBERS: CharacterKey[] = ['Bennett', 'Xiangling', 'Sucrose']
const CORPUS = [
  'Bennett E Q? -> Xiangling E Q?/N2 -> Sucrose E [Q N1]?/[N2] -> Bennett',
  'Bennett [Q? E N1 : E N2] -> Xiangling tE/Q -> Sucrose EQ/E N1 -> Bennett',
  'Xiangling E 2[N1E] [Q? N1 : N3] -> Bennett E E?/Q -> Sucrose E! N1',
  'Bennett E Q/N1 -> Xiangling [E Q]?/[N2 N2] -> Sucrose 2[[Q N1]?/[N2]]',
  'Bennett Q? E -> Xiangling Q? E -> Sucrose Q? E',
  'Bennett [Q N1]? -> Xiangling [Q? N1] -> Sucrose Q?',
  'Bennett E [Q N1]?/[E? N2 : N3] -> Xiangling [E? N1 : Q] -> Sucrose E Q',
  'Bennett Q? -> Xiangling Q? -> Sucrose Q?',
  'Bennett E -> Xiangling [Q E]?/[Q?/N2] -> Sucrose E',
  'Bennett E [Q [E N1]?/[N2]]?/[N3] -> Xiangling [Q N1]?/[E N2]?/[N3] -> Sucrose E',
  'Bennett E [E? Q/N3 : N2] -> Xiangling EQ/EN4 -> Sucrose (Q / N2 CA)',
]
const OPENER = 'Bennett E Q -> Xiangling E Q -> Sucrose E Q'
const MODES: [string, Record<string, unknown>][] = [
  ['steady', {}],
  ['every 2nd', { burstEvery: { Bennett: 2 } }],
  ['every 3rd', { burstEvery: { Xiangling: 3 } }],
  ['every 2nd and 3rd', { burstEvery: { Bennett: 2, Sucrose: 3 } }],
  ['first rotation', { timing: { edits: {}, rotations: 1 } }],
  ['first 4', { timing: { edits: {}, rotations: 4 } }],
  [
    'first 4, every 2nd',
    {
      timing: { edits: {}, rotations: 4 },
      burstEvery: { Bennett: 2, Xiangling: 2, Sucrose: 2 },
    },
  ],
  ['opener', { opener: OPENER }],
  [
    'opener counted',
    { opener: OPENER, timing: { edits: {}, rotations: 4, countOpener: true } },
  ],
  ['empty start', { startingEmpty: 'first' }],
  ['without Bursts', { withoutBursts: true }],
]
const REPLAY_MODES: [string, { timing: object; opener: string }][] = [
  ['steady', { timing: { edits: {} }, opener: '' }],
  ['first 4', { timing: { edits: {}, rotations: 4 }, opener: '' }],
  [
    'opener counted',
    {
      timing: { edits: {}, rotations: 4, countOpener: true },
      opener: 'Bennett E Q? -> Xiangling E Q?/N2 -> Sucrose E [Q N1]?/[N2]',
    },
  ],
]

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

const database = new ArtCharDatabase(1, new SandboxStorage({}))
for (const key of MEMBERS)
  database.chars.set(key, {
    key,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 9 },
    constellation: 0,
  })
const teamId = database.teams.new({
  loadoutData: MEMBERS.map((k) => ({
    teamCharId: database.teamChars.new(k),
  })) as LoadoutDatum[],
})
const base = {
  timing: { edits: {} },
  frameData: {},
  team: {
    members: MEMBERS,
    constellations: {},
    elements: Object.fromEntries(
      MEMBERS.map((m) => [m, getCharEle(m)])
    ) as never,
    gear: {},
  },
  names: MEMBERS.map((characterKey) => ({ characterKey, name: characterKey })),
  members: teamOptMembers(database, teamId),
  database: database as never,
  teamId,
  gender: 'F' as const,
  openerWarning: (w: string) => w,
}
/** An action that is optional, a fallback or a group as written: never waited for */
const optionalLabel = /[?/[]/

function holds(
  sim: SimulationResult,
  rotation: Parameters<typeof flatActions>[0]
) {
  expect(
    sim.warnings.filter((w) =>
      /could not become ready|not an action|no action after/.test(w)
    )
  ).toEqual([])
  expect(
    (sim.stallSpans ?? []).filter((s) => optionalLabel.test(s.label))
  ).toEqual([])
  expect(sim.actions.filter((a) => a.text.includes('/'))).toEqual([])
  // (a group's rest plays only with its first action)
  const flat = flatActions(rotation)
  const plays = new Map<number, number>()
  for (const a of sim.actions)
    if (a.index !== undefined && a.openerIndex === undefined)
      plays.set(a.index, (plays.get(a.index) ?? 0) + 1)
  flat.forEach((f, i) => {
    if (f.action.inGroup === undefined) return
    const lead = flat.findIndex((g) => g.action.group === f.action.inGroup)
    expect(plays.get(i) ?? 0).toBeLessThanOrEqual(plays.get(lead) ?? 0)
  })
}

describe.each(CORPUS)('%s', (text) => {
  it.each(MODES)('played %s', (mode, extra) => {
    const played = simulateWritten({
      ...base,
      text,
      opener: '',
      ...extra,
    } as never)
    expect(played?.rotation.warnings).toEqual([])
    const sim = played?.counted?.sim ?? played?.sim
    // (only optional Bursts written: nothing at all to play without them)
    if (!sim) {
      expect(['empty start', 'without Bursts']).toContain(mode)
      return
    }
    holds(sim, played.rotation)
    if (mode === 'without Bursts' || mode === 'empty start') {
      const end =
        mode === 'without Bursts'
          ? Number.POSITIVE_INFINITY
          : (sim.rotationStarts?.[1] ?? Number.POSITIVE_INFINITY)
      expect(
        sim.actions.filter(
          (a) => a.start < end && a.frameKey?.startsWith('burst')
        )
      ).toEqual([])
    }
  })

  it.each(
    REPLAY_MODES.flatMap(([mode, r]) =>
      [false, true].map((empty) => [mode, r, empty] as const)
    )
  )('in the energy timeline, %s (empty start: %s)', async (_mode, r, empty) => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: !empty } })
    const saved = { opener: r.opener, timing: r.timing, frameData: {} }
    const replay = teamRotationEnergy({
      ...base,
      text,
      timing: r.timing,
      saved,
    } as never)!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const burstEvery = Object.fromEntries(
      MEMBERS.map((m) => [m, settings.members[m]?.burstEvery ?? 1])
    )
    const played = (await replayWithEnergy(
      {
        ...base,
        text,
        opener: r.opener,
        timing: r.timing,
        burstEvery,
      } as never,
      { settings, er: { Bennett: 1, Xiangling: 1, Sucrose: 1 }, empty },
      () => false
    ))!
    const sim = played.played.sim!
    expect(
      (sim.stallSpans ?? []).filter(
        (s) => s.energy && optionalLabel.test(s.label)
      )
    ).toEqual([])
    expect(
      sim.warnings.filter((w) => /could not become ready/.test(w))
    ).toEqual([])
  })
})

describe('without Bursts and in the replay, a group keeps its own (parser audit)', () => {
  it("a Burst's fallback in a Skill's group plays only with the Skill (RP-06)", () => {
    const played = simulateWritten({
      ...base,
      text: 'Bennett E [E? Q/N3 : N2] -> Xiangling E -> Bennett',
      opener: '',
      withoutBursts: true,
    } as never)!
    const sim = played.counted?.sim ?? played.sim!
    const bennett = sim.actions
      .filter((a) => a.characterKey === 'Bennett')
      .map((a) => a.text)
    // (its E is on cooldown at the group every rotation: N2, never N3)
    expect(bennett).toContain('N2')
    expect(bennett).not.toContain('N3')
  })
  it('a Burst that can never fill, after a "Q?" left out, is reported and the replay ends (RP-43)', async () => {
    database.teams.set(teamId, { fightSettings: { fullEnergy: false } })
    // (the first rotation from no Energy has no Bursts; the second's: its Q? left out is attempt 0,
    // the Q that never fills attempt 1)
    const text = 'Bennett Q? Q -> Xiangling N1 -> Sucrose N1 -> Bennett'
    const timing = { edits: {}, rotations: 2 }
    const replay = teamRotationEnergy({
      ...base,
      text,
      timing,
      saved: { opener: '', timing, frameData: {} },
    } as never)!
    const settings = withRotationEnergy(
      {
        ...defaultEnergyCalculator(MEMBERS, replay.rotationTime),
        enemyParticles: 0,
        method: 'timed',
      },
      MEMBERS,
      replay.energy
    )
    const played = (await replayWithEnergy(
      { ...base, text, timing, opener: '' } as never,
      { settings, er: { Bennett: 1, Xiangling: 1, Sucrose: 1 }, empty: true },
      () => false
    ))!
    expect(played.skips.Bennett).toContain(0)
    expect(played.never.some((n) => n.character === 'Bennett')).toBe(true)
  }, 120_000)
})
