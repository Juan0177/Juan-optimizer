import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { TeamDataOverrides } from '../../data'
import { joinedKqmPlay, kqmPlayParts } from '../../kqmPlayed'
import { writtenKqmReplay } from '../../kqmReplay'
import { artifactData, hasAmounts } from '../../rotationCalculation'
import { simulateWritten, simulateWrittenWithPlay } from '../../writtenRotation'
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

  it('plays twice when a Sacrificial weapon resets Skills the energy’s play leaves out', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const gear = { Xingqiu: { weapon: 'SacrificialSword', refinement: 5 } }
    const args = playArgs(members, text, 'kqm', gear)
    expect(simulateWrittenWithPlay(args).play).toBeUndefined()
    // (played without the resets, as the energy is: once)
    const unreset = { ...args, sacrificial: false, timelineOnly: true }
    const once = playedOnce(unreset)
    expect(once.play).toBeDefined()
    expect(data(once.played)).toEqual(data(simulateWritten(unreset)))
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

  it.each<[CharacterKey[], string, string, string[], number?]>([
    [
      ['Furina', 'Bennett', 'Xingqiu', 'Xiangling'],
      'Furina E Q -> Xingqiu E Q E -> Bennett E Q -> Xiangling Q E N3',
      'Xingqiu',
      ['damage', 'energy'],
    ],
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      ['damage', 'again', 'energy'],
    ],
    // (a Skill that its weapon never gets to reset)
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      ['damage', 'again', 'energy'],
    ],
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      '',
      [],
    ],
    // (juanlab: Team optimize's samples have no second half)
    [
      ['Furina', 'Bennett', 'Chasca'],
      'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2',
      'Furina',
      ['damage', 'energy'],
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
