import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type {
  RotationTimingSettings,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { buildDamage } from '../../buildDamage'
import type { TeamDataOverrides } from '../../data'
import { replayWithEnergy } from '../../energyReplay'
import { joinedKqmPlay, kqmPlayParts } from '../../kqmPlayed'
import { writtenKqmReplay } from '../../kqmReplay'
import { artifactData, hasAmounts } from '../../rotationCalculation'
import { writtenTeamReplay } from '../../teamReplay'
import { simulateWrittenWithPlay } from '../../writtenPlay'
import type { WrittenOptions } from '../../writtenRotation'
import { simulateWritten } from '../../writtenRotation'
import {
  data,
  expectOnePlayMatchesTwo,
  FAST_PLAY_CASES,
  needsOwnSamples,
  playArgs,
  playedOnce,
} from './writtenPlayCompare'

describe('a written rotation played once for its damage and its energy', () => {
  it('is checked here on kits that need their own samples and kits that do not', () => {
    const kinds = new Set(FAST_PLAY_CASES.map(([, , t]) => needsOwnSamples(t)))
    expect([...kinds].sort()).toEqual([false, true])
  })

  it.each(
    FAST_PLAY_CASES
  )('plays and counts as two plays did: %s (%s)', (_, how, template) =>
    expectOnePlayMatchesTwo(how, template))

  it('has the energy of a play with Sacrificial resets from it, but for a random kit’s: its first sample’s resets may not be the likeliest', () => {
    const weapon = { weapon: 'SacrificialSword', refinement: 5 } as const
    const text = 'Xingqiu E Q E -> Bennett E Q -> Xiangling Q E N3'
    const args = playArgs(['Xingqiu', 'Bennett', 'Xiangling'], text, 'kqm', {
      Xingqiu: weapon,
    })
    const once = playedOnce(args)
    expect(once.play!.samples!.length).toBeGreaterThan(1)
    expect(data(once.played)).toEqual(data(simulateWritten(args)))
    const random = playArgs(
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q E -> Bennett E Q -> Chasca E CA CA CA N2',
      'kqm',
      { Furina: weapon }
    )
    expect(simulateWrittenWithPlay(random).play).toBeUndefined()
  })

  it('tells where a Charged Attack without its Normal Attack is written, in the first rotation’s text too', () => {
    const text = 'Keqing E CA -> Bennett E Q'
    const opener = 'Bennett E -> Keqing N1 CA CA'
    const args = playArgs(['Keqing', 'Bennett'], text, 'team')
    // (counted from the start: the opener, then the loop twice)
    const timing = { ...args.timing, rotations: 2 }
    const sim = simulateWritten({ ...args, opener, timing })!.sim!
    expect(sim.unledCharges?.map((c) => [c.opener ?? false, c.at])).toEqual([
      [true, opener.lastIndexOf('CA')],
      [false, text.indexOf('CA')],
      [false, text.indexOf('CA')],
    ])
    for (const c of sim.unledCharges!) expect(sim.warnings).toContain(c.warning)
  })

  it('tells what comes too late by where it is written, whichever copy of the rotation it is in', () => {
    // (with a wait for her Stamina to come back)
    const text = 'Bennett E Q -> HuTao E 9[N2 CA J] -> Bennett W10'
    const args = playArgs(['Bennett', 'HuTao'], text, 'team')
    const lateIn = (burstEvery?: WrittenOptions['burstEvery']) => {
      const timing = { ...args.timing, rotations: 4, playerSkill: 'casual' }
      const { sim } = simulateWritten({
        ...args,
        burstEvery,
        timing: timing as RotationTimingSettings,
      })!
      expect(sim!.leftOut!.map((o) => o.rotation)).toEqual([0, 1, 2, 3])
      return sim!.leftOut!.map((o) => o.actions.at(-1))
    }
    const last = { text: 'J', index: 29 }
    expect(lateIn()).toEqual([last, last, last, last])
    expect(lateIn({ Bennett: 2 })).toEqual([last, last, last, last])
  })

  it.each<[CharacterKey[], string, string, string[], number?]>([
    [
      ['Furina', 'Bennett', 'Xingqiu', 'Xiangling'],
      'Furina E Q -> Xingqiu E Q E -> Bennett E Q -> Xiangling Q E N3',
      'Xingqiu',
      [],
    ],
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      ['first', 'again'],
    ],
    // (a Skill that its weapon never gets to reset)
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      ['first', 'again'],
    ],
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      '',
      [],
    ],
    // (juanlab: Team optimize's samples have no second half: played whole)
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      [],
      32,
    ],
  ])('plays in parts as whole: %s', (members, text, holder, parts, samples) => {
    const args = playArgs(members, text, 'kqm')
    const replay = writtenKqmReplay({ ...args, teamOpt: initTeamOpt() })!
    const sets = ['GoldenTroupe', 'NoblesseOblige'] as const
    const input = {
      constellations: {},
      gear: Object.fromEntries(
        members.map((member) => [
          member,
          {
            weapon: member === holder ? 'SacrificialSword' : 'FavoniusSword',
            refinement: 5,
            candidates: { sets: [...sets], weapons: [] },
          },
        ])
      ),
      overrides: { ownBuild: false },
      ...(samples && { samples }),
    }
    expect(kqmPlayParts(input, members)).toEqual(parts)
    if (!parts.length) return
    const { attacks, statsRead, ...whole } = replay(input)
    const joined = joinedKqmPlay(
      kqmPlayParts(input, members).map((part) =>
        structuredClone(replay({ ...input, part }))
      )
    )
    const { attacks: own, statsRead: read, ...rest } = joined
    expect(rest).toEqual(whole)
    expect(!!read).toBe(!!statsRead)
    for (const amount of read ?? []) expect(statsRead).toContainEqual(amount)
    for (const amount of statsRead ?? []) expect(read).toContainEqual(amount)
    for (const member of members) {
      const list = attacks[member]!
      expect(own[member]).toEqual(
        list.map((attack) => ({
          ...attack,
          hits: expect.closeTo(attack.hits, 10),
        }))
      )
    }
  })

  it('drops stale ex-member attack keys carried in teamOpt.attacks', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const args = playArgs(members, text, 'kqm')
    const teamOpt = {
      ...initTeamOpt(),
      attacks: {
        Faruzan: [
          { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' as const },
        ],
      },
    }
    const replay = writtenKqmReplay({
      database: args.database,
      teamId: args.teamId,
      members: args.members,
      gender: args.gender,
      names: args.names,
      teamOpt,
      text: args.text,
      opener: args.opener,
      timing: args.timing,
      frameData: args.frameData,
    })!
    const played = replay({
      constellations: {},
      gear: {},
      overrides: { ownBuild: false },
    })
    expect(played.attacks.Faruzan).toBeUndefined()
    expect(Object.keys(played.attacks).sort()).toEqual([...members].sort())
  })

  // juanlab
  it('plays 8 seeded samples of random kits, or as many as asked: at 32 as Team optimize', () => {
    const members: CharacterKey[] = ['Wanderer', 'Bennett']
    const args = playArgs(
      members,
      'Bennett E Q -> Wanderer E N3 N3 N3 Q',
      'kqm'
    )
    const replay = writtenKqmReplay({ ...args, teamOpt: initTeamOpt() })!
    const hits = (samples?: number) => {
      let played = 0
      replay({
        constellations: {},
        gear: {},
        overrides: { ownBuild: false },
        onPlay: (sim) => (played = sim.samples?.length ?? 1),
        ...(samples && { samples }),
      })
      return played
    }
    expect([hits(), hits(32)]).toEqual([8, 32])
  })

  it('reads the stats of the builds it is played with, whatever was played before', () => {
    const members: CharacterKey[] = ['Furina', 'Bennett', 'Xingqiu']
    const text = 'Furina E Q -> Bennett E Q -> Xingqiu Q E N3'
    const args = playArgs(members, text, 'kqm')
    const { database } = args
    const wearing = (key: SubstatKey, value: number): TeamDataOverrides => ({
      ownBuild: false,
      arts: Object.fromEntries(
        members.map((member) => [
          member,
          allArtifactSlotKeys.map((slotKey) => {
            const id = database.arts.new({
              setKey: 'NoblesseOblige',
              slotKey,
              level: 20,
              rarity: 5,
              mainStatKey: artSlotMainKeys[slotKey].at(-1)!,
              location: '',
              lock: false,
              substats: [{ key, value }],
            })
            return database.arts.get(id)!
          }),
        ])
      ),
    })
    const settings = { ...args, teamOpt: initTeamOpt() }
    const replay = writtenKqmReplay(settings)!
    const [plain, healthy] = [wearing('critDMG_', 7), wearing('hp_', 25)]
    const alone = (overrides: TeamDataOverrides) =>
      writtenKqmReplay(settings)!({ constellations: {}, gear: {}, overrides })
    // (it says what it read: builds with the same of it play alike)
    const { statsRead, ...first } = alone(plain)
    for (const [other, alike] of [
      [wearing('critRate_', 9), true],
      [healthy, false],
    ] as const) {
      const { statsRead: _, ...play } = alone(other)
      expect(hasAmounts(artifactData(other.arts), statsRead!)).toBe(alike)
      expect(JSON.stringify(play) === JSON.stringify(first)).toBe(alike)
    }
    const plays = [
      plain,
      healthy,
      plain,
      { ...healthy, bonusStats: { Bennett: { heal_: -0.6 } } },
      healthy,
    ].map((overrides) => {
      const { statsRead: _, ...played } = replay({
        constellations: {},
        gear: {},
        overrides,
      })
      expect(played.readsStats).toBe(true)
      expect(played).toEqual({ ...alone(overrides), statsRead: undefined })
      return JSON.stringify(played)
    })
    expect(plays[0]).toBe(plays[2])
    expect(new Set(plays).size).toBe(3)
  })
})

describe.each([
  'team',
  'kqm',
] as const)('a written rotation of a fight that starts with no Energy (%s)', (tab) => {
  const members: CharacterKey[] = ['Bennett', 'Xiangling']
  const loop = 'Bennett E Q -> Xiangling Q E N3 W10'

  type Written = Partial<Omit<RotationTimingSettings, 'edits'>> & {
    text?: string
    opener?: string
  }
  /** The tab's play of it, what it deals a second, and the Bursts of each rotation it counts */
  const counted = (
    fullEnergy: boolean,
    { text = loop, opener = '', ...timing }: Written = {}
  ) => {
    const args = {
      ...playArgs(members, text, tab),
      opener,
      timing: { edits: {}, ...timing },
      kqm: tab === 'kqm',
    }
    const { database, teamId } = args
    database.teams.set(teamId, { fightSettings: { fullEnergy } })
    for (const [location, key] of [
      ['Bennett', 'AquilaFavonia'],
      ['Xiangling', 'TheCatch'],
    ] as const)
      database.weapons.new({
        key,
        location,
        level: 90,
        ascension: 6,
        refinement: 1,
        lock: false,
      })
    let sim!: SimulationResult
    const { energy, attacks, exactTime } = (
      tab === 'kqm' ? writtenKqmReplay : writtenTeamReplay
    )({ ...args, teamOpt: initTeamOpt() })!({
      constellations: {},
      gear: {},
      overrides: {},
      onPlay: (played) => {
        sim = played
      },
    })
    const damage = buildDamage(database, teamId, 'F', { arts: {} })(attacks)!
    const starts = sim.rotationStarts!
    const inEach = (frames: number[]) =>
      starts.map(
        (start, i) =>
          frames.filter((t) => t >= start && !(t >= starts[i + 1])).length
      )
    const casts = sim.actions.filter((a) => a.frameKey?.startsWith('burst'))
    return {
      args,
      sim,
      casts,
      energy: energy!,
      play: { attacks, exactTime },
      dps: damage.total / exactTime!,
      bursts: inEach(casts.map((a) => a.start)),
      burstHits: inEach(
        sim.hits.filter((h) => h.path[0] === 'burst').map((h) => h.t)
      ),
    }
  }

  it.each([
    1, 2, 4,
  ])('its first %i rotations begin with one without Bursts, and deal less for it', (rotations) => {
    const later = Array(rotations - 1).fill(13)
    const [empty, full] = [false, true].map((fullEnergy) =>
      counted(fullEnergy, { rotations })
    )
    expect(full.burstHits).toEqual([13, ...later])
    expect(empty.burstHits).toEqual([0, ...later])
    expect(empty.dps).toBeLessThan(full.dps)
    // (as with that round written as its first)
    const written = counted(true, {
      rotations,
      opener: 'Bennett E -> Xiangling E N3 W10',
      countOpener: true,
    })
    expect(empty.play).toEqual(written.play)
  })

  it.each<[string, Written, number[]]>([
    ['at its steady pace', {}, [2, 2]],
    [
      'at its steady pace after an opener',
      { opener: 'Bennett E -> Xiangling E Q' },
      [2, 2],
    ],
    [
      'after an opener',
      { opener: 'Bennett E -> Xiangling E Q', rotations: 2 },
      [2, 2],
    ],
    [
      'with its first rotation written',
      { opener: 'Bennett E -> Xiangling E Q', rotations: 2, countOpener: true },
      [1, 2],
    ],
  ])('plays as from full Energy %s', (_, written, bursts) => {
    const [empty, full] = [false, true].map((fullEnergy) =>
      counted(fullEnergy, written)
    )
    expect(empty.bursts).toEqual(bursts)
    expect(empty.play).toEqual(full.play)
  })

  it('leaves out a Burst its opener uses only when ready, not one after it', () => {
    const written = {
      text: 'Bennett E Q? -> Xiangling Q E N3 W10',
      opener: 'Bennett E Q? -> Xiangling E',
      rotations: 2,
      countOpener: true,
    }
    // (used in the opener it is on cooldown after it)
    expect(counted(true, written).bursts).toEqual([1, 1])
    expect(counted(false, written).bursts).toEqual([0, 2])
  })

  it('has its damage, Energy and timeline from one play', async () => {
    const { args, sim, casts, energy, play } = counted(false, { rotations: 2 })
    const opening = energy.timeline!.opening!
    expect(opening.frames).toBe(sim.frames)
    expect(
      opening.events
        .filter((e) => e.kind === 'burst')
        .map((e) => [e.character, e.frame])
    ).toEqual(casts.map((a) => [a.characterKey, a.start]))
    const timeline = await replayWithEnergy(
      args,
      {
        settings: withRotationEnergy(
          defaultEnergyCalculator(members, play.exactTime),
          members,
          energy
        ),
        er: { Bennett: 10, Xiangling: 10 },
        empty: true,
      },
      () => false
    )
    expect(timeline!.played.sim!.actions).toEqual(sim.actions)
    expect(timeline!.played.sim!.hits).toEqual(sim.hits)
  })
})
