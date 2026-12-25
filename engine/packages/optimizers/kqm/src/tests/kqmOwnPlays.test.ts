/** Gear that changes the rotation is judged by the rotation as it plays with it (`createOwnPlays`) */
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { PlayCandidates } from '../kqmOwnPlays'
import { createOwnPlays, hasCandidates } from '../kqmOwnPlays'
import type { KqmBuild } from '../kqmTypes'

type Builds = Partial<Record<CharacterKey, KqmBuild>>

const build = (
  weapon: KqmBuild['weapon']['key'],
  sets: KqmBuild['sets'] = { GoldenTroupe: 4 }
): KqmBuild => ({
  weapon: { key: weapon, refinement: 5 },
  sets,
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
  rolls: {},
})
const FISCHL = {
  sets: ['GoldenTroupe', 'ThunderingFury', 'NoblesseOblige'],
  weapons: ['TheStringless', 'SacrificialBow', 'Slingshot'],
  refinements: { TheStringless: 5, SacrificialBow: 5, Slingshot: 5 },
} as const
const XIANGLING = {
  sets: ['EmblemOfSeveredFate'],
  weapons: ['TheCatch', 'DragonsBane'],
  refinements: { TheCatch: 5, DragonsBane: 5 },
} as const

/**
 * The rotation as it plays with none of the gear that changes it: what it asked about (`changed`:
 * with all of it), and what else (`asked`)
 */
function setup({
  firstRound,
  changed,
  asked,
  readsStats,
  answersOf,
}: {
  firstRound?: true
  changed?: true
  asked?: Record<string, boolean>
  readsStats?: true
  /** What an own play asks of Fischl's gear, with its answers */
  answersOf?: (fischl: KqmBuild) => Record<string, boolean>
} = {}) {
  const now = {
    attacks: {},
    rotationTime: 20,
    readsStats,
    gearAnswers: {
      Fischl: {
        SacrificialBow: !!changed,
        ...(!changed && { Slingshot: false }),
        'ThunderingFury#4': !!changed,
        'TheStringless!': true,
        ...asked,
      },
    },
  } as KqmPlayed
  const worn: Builds = {
    Fischl: changed
      ? build('SacrificialBow', { ThunderingFury: 4 })
      : build('TheStringless'),
    Xiangling: build('TheCatch', { EmblemOfSeveredFate: 4 }),
  }
  const played: {
    read: Builds
    builds: Builds
    candidates: PlayCandidates
  }[] = []
  const state = { now: now as KqmPlayed | undefined }
  const bare = { value: false }
  const own = createOwnPlays({
    bare,
    builds: worn,
    candidatesOf: (ck) =>
      structuredClone(ck === 'Fischl' ? FISCHL : XIANGLING) as never,
    lastReplayed: { value: firstRound ? {} : worn },
    lastRead: { value: worn },
    play: (read, builds, candidates) => {
      played.push({ read, builds, candidates })
      return {
        attacks: {},
        rotationTime: 10 + played.length,
        ...(answersOf && {
          gearAnswers: { Fischl: answersOf(builds.Fischl!) },
        }),
      }
    },
    playedNow: () => state.now,
  })
  const wearing = (fischl: KqmBuild, xiangling = worn.Xiangling!): Builds => ({
    Fischl: fischl,
    Xiangling: xiangling,
  })
  return { bare, own, played, state, wearing, worn }
}

describe('own plays', () => {
  it('judge gear the rotation never asked about by the play now', async () => {
    const { own, played, wearing, worn } = setup()
    expect(await own.of(worn)).toBeUndefined()
    // (extra hits don't change the play)
    expect(await own.of(wearing(build('Slingshot')))).toBeDefined()
    expect(played).toHaveLength(1)
    const plain = wearing(build('TheStringless', { NoblesseOblige: 4 }))
    expect(await own.of(plain)).toBeUndefined()
    expect(played).toHaveLength(1)
  })

  it('are told apart by what the gear gives to the stats they went by', () => {
    const { own, state, worn } = setup({ readsStats: true })
    const fischl = worn.Fischl!
    const kindOf = (gear: Partial<KqmBuild>) =>
      own.kindOfPlay('Fischl', { ...fischl, ...gear })
    const bow = { key: 'Slingshot', refinement: 5 } as const
    // (an extra hit is one, whatever it went by)
    const noHit = kindOf({ weapon: bow })
    expect(noHit).toBeDefined()

    state.now = {
      ...state.now!,
      statsRead: [
        ['art', 'hp'],
        ['art', 'hp_'],
        ['artSet', 'TenacityOfTheMillelith'],
      ].map((path) => ({
        stat: { member: 'Fischl', path },
        amount: undefined,
      })),
    } as KqmPlayed
    expect(kindOf({ weapon: bow })).toBe(noHit)
    expect(kindOf({ rolls: { hp_: 10 } })).toBeUndefined()
    expect(kindOf({ sets: { NoblesseOblige: 4 } })).toBeUndefined()
    const two = kindOf({
      sets: { TenacityOfTheMillelith: 2, NoblesseOblige: 2 },
    })
    expect(two).toBeDefined()
    expect(
      kindOf({ sets: { TenacityOfTheMillelith: 2, GoldenTroupe: 2 } })
    ).toBe(two)
    const others = [
      kindOf({ sets: { TenacityOfTheMillelith: 4 } }),
      kindOf({ mains: { ...fischl.mains, sands: 'hp_' } }),
      // (its flower has less HP)
      kindOf({
        sets: { Instructor: 4 },
        mains: { ...fischl.mains, off: 'goblet' },
      }),
      // (a weapon with HP)
      kindOf({ weapon: { key: 'RecurveBow', refinement: 5 } }),
    ]
    expect(new Set([undefined, noHit, two, ...others]).size).toBe(7)
  })

  it('read everyone’s stats before any gear is worn too', async () => {
    const { own, played, wearing, worn } = setup({ firstRound: true })
    const bow = { ...build('SacrificialBow'), rolls: { atk_: 10 } }
    await own.of(wearing(bow))
    const [{ read, builds }] = played
    expect(Object.keys(builds)).toEqual(['Fischl'])
    expect(builds.Fischl!.weapon.key).toBe('SacrificialBow')
    expect(read.Xiangling).toBe(worn.Xiangling)
    expect(read.Fischl).toEqual({ ...worn.Fischl, weapon: bow.weapon })
  })

  it('are the same for every build that changes it alike, with only that changed', async () => {
    const { own, played, wearing, worn } = setup()
    const first = await own.of(wearing(build('SacrificialBow')))
    const rolled = { ...build('SacrificialBow'), rolls: { atk_: 10 } }
    expect(await own.of(wearing(rolled))).toBe(first)
    expect(played).toHaveLength(1)
    expect(played[0].builds.Fischl!.weapon.key).toBe('SacrificialBow')
    expect(played[0].builds.Xiangling).toBe(worn.Xiangling)
    const both = build('SacrificialBow', { ThunderingFury: 4 })
    expect(await own.of(wearing(both))).not.toBe(first)
    expect(played[1].builds.Fischl!.sets).toEqual({ ThunderingFury: 4 })
  })

  it('are made with the same gear whichever build asks for them first', async () => {
    const plain = [
      build('Slingshot', { NoblesseOblige: 4 }),
      build('TheStringless', { NoblesseOblige: 4 }),
      build('Slingshot', { NoblesseOblige: 2, GoldenTroupe: 2 }),
    ]
    for (const first of plain) {
      const { own, played, wearing } = setup({ changed: true })
      await own.of(wearing(first))
      const [{ builds, read }] = played
      for (const { Fischl } of [builds, read])
        expect(Fischl).toMatchObject({
          weapon: { key: 'TheStringless', refinement: 5 },
          sets: { GoldenTroupe: 4 },
        })
      for (const other of plain) await own.of(wearing(other))
      expect(played.map((p) => p.builds.Fischl)).toEqual(
        played.map(() => builds.Fischl)
      )
    }
  })

  it('are rather made with gear that adds no extra hit to them', async () => {
    // (it can set off a teammate's attacks, in the play that the others are judged by too)
    const { own, played, wearing } = setup({
      changed: true,
      asked: { 'TheStringless!': false },
    })
    await own.of(wearing(build('TheStringless')))
    expect(played[0].builds.Fischl!.weapon.key).toBe('Slingshot')
  })

  it('are made with the same gear where the rotation asked about all of it too', async () => {
    const asked = {
      Slingshot: false,
      TheStringless: false,
      'GoldenTroupe#4': false,
      'NoblesseOblige#4': false,
    }
    for (const weapon of ['Slingshot', 'TheStringless'] as const)
      for (const sets of [
        { NoblesseOblige: 2, GoldenTroupe: 2 },
        { NoblesseOblige: 2, ThunderingFury: 2 },
      ]) {
        const { own, played, wearing } = setup({ changed: true, asked })
        await own.of(wearing(build(weapon, sets)), {
          roughly: { Fischl: { weapon: true } },
        })
        const { weapon: held, sets: worn } = played[0].builds.Fischl!
        expect(held).toEqual({ key: 'TheStringless', refinement: 5 })
        expect(worn).toEqual({})
      }
  })

  it('are played again where only they ask of the other gear, which answers otherwise', async () => {
    // (with Thundering Fury every Skill is ready in time, whatever the weapon)
    const { own, played, state, wearing } = setup({
      answersOf: ({ weapon, sets }) => ({
        'ThunderingFury#4': sets.ThunderingFury === 4,
        ...(sets.ThunderingFury !== 4 && {
          SacrificialBow: weapon.key === 'SacrificialBow',
        }),
      }),
      changed: true,
    })
    state.now = {
      ...state.now!,
      gearAnswers: { Fischl: { 'ThunderingFury#4': true } },
    }
    const held = () => played.map((p) => p.builds.Fischl!.weapon.key)
    const playOf = (weapon: KqmBuild['weapon']['key']) =>
      own.of(wearing(build(weapon)), { toStay: true })
    const resets = await playOf('SacrificialBow')
    expect(held()).toEqual(['SacrificialBow'])
    const plain = await playOf('Slingshot')
    expect(plain).not.toBe(resets)
    // (the same gear whichever plain weapon asks)
    expect(await playOf('TheStringless')).toBe(plain)
    expect(await playOf('SacrificialBow')).toBe(resets)
    expect(held()).toEqual(['SacrificialBow', 'TheStringless'])
    for (const { builds } of played)
      expect(builds.Fischl!.sets).toEqual({ GoldenTroupe: 4 })
  })

  it('are of the very gear a member has, or a build near the best, where the rotation goes by the stats too', async () => {
    const { own, played, wearing, worn } = setup({
      changed: true,
      readsStats: true,
    })
    const plain = ['Slingshot', 'TheStringless'] as const
    const held = () => played.map((p) => p.read.Fischl!.weapon.key)
    const ask = async (itself?: 'gear') => {
      for (const weapon of plain)
        await own.of(wearing(build(weapon, { ThunderingFury: 4 })), { itself })
    }
    await ask('gear')
    await ask('gear')
    expect(held()).toEqual(plain)
    // (tried only: one for both, made for the first, then with all that anyone may have)
    await ask()
    await ask()
    const shared = [...plain, 'TheStringless', 'TheStringless']
    expect(held()).toEqual(shared)
    worn.Fischl = build('Slingshot', { ThunderingFury: 4 })
    await own.of(wearing(build('Slingshot', { ThunderingFury: 4 })))
    expect(held()).toEqual(shared)
    worn.Fischl = build('SongOfStillness', { ThunderingFury: 4 })
    await own.of(wearing(worn.Fischl))
    expect(held()).toEqual([...shared, 'SongOfStillness'])
  })

  it('are of a near build’s own artifacts too, where its stats or its extra hits can tell', async () => {
    const gear = build('Slingshot', { GoldenTroupe: 4 })
    const near = { ...gear, rolls: { hp_: 7 } }
    const more = { ...gear, rolls: { hp_: 9 } }
    // (it answers nothing otherwise that changes the play)
    const asked = { Slingshot: true }
    for (const now of [
      setup({ readsStats: true, asked }),
      setup({ asked: { ...asked, 'Slingshot!': false } }),
      setup({ asked: { ...asked, 'TheStringless!': true } }),
    ]) {
      const { own, played, wearing } = now
      expect(await own.of(wearing(near))).toBeUndefined()
      expect(await own.of(wearing(near), { itself: 'gear' })).toBeUndefined()
      const first = await own.of(wearing(near), { itself: 'build' })
      expect(first).toBeDefined()
      expect(await own.of(wearing(more), { itself: 'build' })).toBe(first)
      expect(played).toHaveLength(1)
      const [{ read, builds }] = played
      expect(builds.Fischl).toMatchObject({
        weapon: gear.weapon,
        sets: gear.sets,
      })
      expect(read.Fischl).toMatchObject(near)
    }
    // (what is worn too, with other stats than it was played with)
    const other = setup({ readsStats: true })
    const own = { ...build('TheStringless'), rolls: { hp_: 7 } }
    const played = await other.own.of(other.wearing(own), { itself: 'build' })
    expect(played).toBeDefined()
    expect(other.played[0].read.Fischl).toMatchObject(own)
    // (what is worn, and gear that nothing asked about, play as they are)
    const worn = setup({ readsStats: true })
    const alike = setup({ asked: { Slingshot: true, 'TheStringless!': false } })
    for (const [{ own, played, wearing }, same] of [
      [worn, build('TheStringless')],
      [alike, near],
    ] as const) {
      expect(await own.of(wearing(same), { itself: 'build' })).toBeUndefined()
      expect(played).toHaveLength(0)
    }
  })

  it('have first what is worn, then all that anyone may', async () => {
    const { own, played, wearing } = setup()
    const sacrificial = build('SacrificialBow')
    const first = await own.of(wearing(sacrificial))
    expect(played[0].candidates.Xiangling!.weapons).toEqual(['TheCatch'])
    expect(played[0].candidates.Fischl!.sets).toEqual(['GoldenTroupe'])
    // (a teammate's other weapon: the search goes on with this play)
    const more = wearing(
      sacrificial,
      build('DragonsBane', { EmblemOfSeveredFate: 4 })
    )
    const second = await own.of(more)
    expect(second).not.toBe(first)
    expect(
      hasCandidates(played[1].candidates, {
        Fischl: structuredClone(FISCHL),
        Xiangling: structuredClone(XIANGLING),
      } as never)
    ).toBe(true)
    expect(await own.of(wearing(sacrificial))).toEqual(second)
    expect(played).toHaveLength(2)
  })

  it('have all that anyone may from the start where the builds are to stay', async () => {
    const { own, played, wearing } = setup()
    const sacrificial = wearing(build('SacrificialBow'))
    const play = await own.of(sacrificial, { toStay: true })
    expect(
      hasCandidates(played[0].candidates, {
        Fischl: structuredClone(FISCHL),
        Xiangling: structuredClone(XIANGLING),
      } as never)
    ).toBe(true)
    expect(await own.of(sacrificial, { searched: 'Fischl' })).toBe(play)
    expect(played).toHaveLength(1)
  })

  it('come with a member’s sets when its search tries them', async () => {
    const { own, played, wearing } = setup()
    await own.of(wearing(build('SacrificialBow')), { searched: 'Fischl' })
    expect(played[0].candidates.Fischl!.sets).toEqual([...FISCHL.sets])
    expect(played[0].candidates.Fischl!.weapons).toEqual(['SacrificialBow'])
  })

  it('leave out the little that is judged roughly, never whole Skills', async () => {
    const { own, played, wearing } = setup()
    const roughly = { Fischl: { weapon: true, sets: true } } as const
    expect(
      await own.of(wearing(build('Slingshot')), { roughly })
    ).toBeUndefined()
    expect(
      await own.of(wearing(build('SacrificialBow')), { roughly })
    ).toBeDefined()
    expect(played).toHaveLength(1)
    const speedy = { weapon: build('Slingshot').weapon }
    expect(own.changesLittle('Fischl', speedy)).toBe(true)
    expect(
      own.changesLittle('Fischl', { weapon: build('SacrificialBow').weapon })
    ).toBe(false)
  })

  it('leave out no part of what is worn: all gear without it shares a play', async () => {
    const { own, played, state, wearing, worn } = setup()
    state.now = {
      ...state.now!,
      gearAnswers: {
        Fischl: { 'GoldenTroupe#4': true, 'NoblesseOblige#4': false },
      },
    }
    const roughly = { Fischl: { sets: true } } as const
    const playOf = (sets: KqmBuild['sets']) =>
      own.of(wearing(build('TheStringless', sets)), {
        roughly,
        searched: 'Fischl',
      })
    const sets = [
      { ThunderingFury: 4 },
      { NoblesseOblige: 2, ThunderingFury: 2 },
    ] as const
    const play = await playOf(sets[0])
    expect(play).toBeDefined()
    expect(await playOf(sets[1])).toBe(play)
    // (what another set adds to it is left out as ever)
    const adding = { NoblesseOblige: 4 }
    expect(await playOf(adding)).toBe(play)
    expect(played).toHaveLength(1)
    expect(sets.map((s) => own.changesLittle('Fischl', { sets: s }))).toEqual([
      false,
      false,
    ])
    expect(own.changesLittle('Fischl', { sets: adding })).toBe(true)
    const kinds = [...sets, adding].map((s) => own.kindOf('Fischl', s))
    expect(new Set(kinds).size).toBe(1)
    expect(own.kindOf('Fischl', worn.Fischl!.sets)).not.toBe(kinds[0])
    const alike = (s: KqmBuild['sets'], rough?: typeof roughly) =>
      own.playAlike('Fischl', { sets: sets[0] }, { sets: s }, rough)
    expect(alike(sets[1])).toBe(true)
    expect(alike(worn.Fischl!.sets, roughly)).toBe(false)
    expect(alike(adding, roughly)).toBe(true)
    expect(alike(adding)).toBe(false)
  })

  it('leave out the little on a rotation played without gear, never whole Skills', async () => {
    const { bare, own, played, state, wearing } = setup()
    bare.value = true
    const speedy = { weapon: build('Slingshot').weapon }
    expect(own.changesLittle('Fischl', speedy)).toBe(false)
    expect(await own.of(wearing(build('Slingshot')))).toBeUndefined()
    expect(await own.of(wearing(build('SacrificialBow')))).toBeDefined()
    expect(played).toHaveLength(1)
    // (what it told of a set says nothing of the rotation with gear)
    own.noteBehind(
      'Fischl',
      { ThunderingFury: 4 },
      { total: 80, deficit: 0 },
      { total: 100, deficit: 0 }
    )
    own.takeIn()
    state.now = { ...state.now! }
    bare.value = false
    expect(own.isFar('Fischl', { ThunderingFury: 4 })).toBe(false)
    expect(own.changesLittle('Fischl', speedy)).toBe(true)
  })

  it('count the little where the gear worn plays as none did: the very same play', async () => {
    const { bare, own, played, wearing } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    bare.value = true
    expect(own.changesLittle('Fischl', speedy)).toBe(false)
    bare.value = false
    expect(own.changesLittle('Fischl', speedy)).toBe(true)
    expect(await own.of(wearing(build('Slingshot')))).toBeDefined()
    expect(played).toHaveLength(1)
  })

  it('are asked for near the best only: by 6% at first, then by what they made of it', () => {
    const { own, state, worn } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    const isNear = (total: number, gained?: number) =>
      own.isNear('Fischl', speedy, worn, total, 100, gained)
    expect(own.factor('Fischl', speedy, worn)).toBeUndefined()
    expect(isNear(95)).toBe(true)
    expect(isNear(93)).toBe(false)
    // (the best is that for its own play: this one's may gain as much, but it never counts less)
    expect(isNear(93, 1.03)).toBe(true)
    expect(isNear(95, 0.9)).toBe(true)
    own.learn('Fischl', speedy, worn, 1.05)
    own.takeIn()
    expect(own.factor('Fischl', speedy, worn)).toBe(1.05)
    expect(isNear(95)).toBe(true)
    expect(isNear(94)).toBe(false)
    expect(isNear(94, 1.03)).toBe(false)
    // (learned on the rotation as it played before: less sure of it)
    state.now = { ...state.now! }
    expect(own.factor('Fischl', speedy, worn)).toBe(1.05)
    expect(isNear(94)).toBe(true)
    expect(isNear(93)).toBe(false)
  })

  it('tell of gear once the searches of a step are over, whichever is over first', () => {
    const speedy = { weapon: build('Slingshot').weapon }
    const fury = { ThunderingFury: 4 } as const
    const told = [
      { factor: 1.05, total: 80 },
      { factor: 1.02, total: 90 },
    ]
    for (const order of [told, [...told].reverse()]) {
      const { own, worn } = setup()
      for (const { factor, total } of order) {
        own.learn('Fischl', speedy, worn, factor)
        own.noteBehind(
          'Fischl',
          fury,
          { total, deficit: 0 },
          { total: 100, deficit: 0 }
        )
        expect(own.factor('Fischl', speedy, worn)).toBeUndefined()
      }
      own.takeIn()
      expect(own.factor('Fischl', speedy, worn)).toBe(1.05)
      expect(own.isFar('Fischl', fury)).toBe(false)
      // (what the next step tells replaces it)
      own.learn('Fischl', speedy, worn, 0.99)
      own.noteBehind(
        'Fischl',
        fury,
        { total: 80, deficit: 0 },
        { total: 100, deficit: 0 }
      )
      own.takeIn()
      expect(own.factor('Fischl', speedy, worn)).toBe(0.99)
      expect(own.isFar('Fischl', fury)).toBe(true)
    }
  })

  it('tell of a member’s gear only while it wears what they were compared with', () => {
    const { own, state, worn } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    own.learn('Fischl', speedy, worn, 1.05)
    own.takeIn()
    state.now = { ...state.now! }
    worn.Xiangling = build('DragonsBane', { EmblemOfSeveredFate: 4 })
    expect(own.factor('Fischl', speedy, worn)).toBe(1.05)
    state.now = { ...state.now }
    worn.Fischl = build('SongOfStillness')
    expect(own.factor('Fischl', speedy, worn)).toBeUndefined()
    expect(own.isNear('Fischl', speedy, worn, 95, 100)).toBe(true)
  })

  it('tell of a member’s gear beside the teammates’ of that play', () => {
    const { own, state, wearing, worn } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    const answers = (xiangling: Record<string, boolean>) =>
      ({
        ...state.now!,
        gearAnswers: { ...state.now!.gearAnswers, Xiangling: xiangling },
      }) as KqmPlayed
    state.now = answers({ DragonsBane: false, Slingshot: false })
    const other = wearing(
      worn.Fischl!,
      build('DragonsBane', { EmblemOfSeveredFate: 4 })
    )
    own.learn('Fischl', speedy, other, 1.02)
    own.takeIn()
    expect(own.factor('Fischl', speedy, other)).toBe(1.02)
    expect(own.factor('Fischl', speedy, worn)).toBeUndefined()
    own.learn('Fischl', speedy, worn, 0.95)
    own.takeIn()
    expect(own.factor('Fischl', speedy, worn)).toBe(0.95)
    // (later plays: relative to the team that this one was played with)
    state.now = answers({ DragonsBane: false })
    expect(own.factor('Fischl', speedy, worn)).toBe(0.95)
    expect(own.factor('Fischl', speedy, other)).toBeUndefined()
    // (a teammate has it now)
    state.now = answers({ DragonsBane: false, Slingshot: true })
    expect(own.factor('Fischl', speedy, worn)).toBeUndefined()
  })

  it('belong to the play now: another one asks again, and that one back finds them', async () => {
    const { own, played, state, wearing } = setup()
    const now = state.now!
    const sacrificial = wearing(build('SacrificialBow'))
    const first = await own.of(sacrificial)
    own.noteBehind(
      'Fischl',
      { ThunderingFury: 4 },
      { total: 80, deficit: 0 },
      { total: 100, deficit: 0 }
    )
    own.takeIn()
    expect(own.isFar('Fischl', { ThunderingFury: 4 })).toBe(true)
    state.now = { ...now }
    // (how far behind the set came is told by the play before)
    expect(own.isFar('Fischl', { ThunderingFury: 4 })).toBe(true)
    expect(await own.of(sacrificial)).not.toBe(first)
    state.now = now
    expect(await own.of(sacrificial)).toBe(first)
    expect(played).toHaveLength(2)
    // (a rotation that isn't played has no other way to go)
    state.now = undefined
    expect(await own.of(sacrificial)).toBeUndefined()
  })

  it('hold for a play that came out the same, with the same answers', async () => {
    const { own, played, state, wearing } = setup()
    const now = state.now!
    const sacrificial = wearing(build('SacrificialBow'))
    const first = await own.of(sacrificial)
    const same = { ...now, gearAnswers: structuredClone(now.gearAnswers) }
    own.sameAs(now, same)
    state.now = same
    expect(await own.of(sacrificial)).toBe(first)
    expect(played).toHaveLength(1)
    const other = {
      ...now,
      gearAnswers: { Fischl: { SacrificialBow: false } },
    } as KqmPlayed
    own.sameAs(same, other)
    state.now = other
    expect(await own.of(sacrificial)).not.toBe(first)
    expect(played).toHaveLength(2)
  })
})
