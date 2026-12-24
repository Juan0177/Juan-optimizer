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
}: {
  firstRound?: true
  changed?: true
  asked?: Record<string, boolean>
  readsStats?: true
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
      return { attacks: {}, rotationTime: 10 + played.length }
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

  it('are of the very gear a member has, or a build near the best, where the rotation goes by the stats too', async () => {
    const { own, played, wearing, worn } = setup({
      changed: true,
      readsStats: true,
    })
    const plain = ['Slingshot', 'TheStringless'] as const
    const held = () => played.map((p) => p.read.Fischl!.weapon.key)
    const ask = async (itself?: true) => {
      for (const weapon of plain)
        await own.of(wearing(build(weapon, { ThunderingFury: 4 })), { itself })
    }
    await ask(true)
    await ask(true)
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

  it('are asked for near the best only: by 6% at first, then by what they made of it', () => {
    const { own, state } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    const isNear = (total: number, gained?: number) =>
      own.isNear('Fischl', speedy, total, 100, gained)
    expect(own.factor('Fischl', speedy)).toBeUndefined()
    expect(isNear(95)).toBe(true)
    expect(isNear(93)).toBe(false)
    // (the best is that for its own play: this one's may gain as much, but it never counts less)
    expect(isNear(93, 1.03)).toBe(true)
    expect(isNear(95, 0.9)).toBe(true)
    own.learn('Fischl', speedy, 1.05)
    own.takeIn()
    expect(own.factor('Fischl', speedy)).toBe(1.05)
    expect(isNear(95)).toBe(true)
    expect(isNear(94)).toBe(false)
    expect(isNear(94, 1.03)).toBe(false)
    // (learned on the rotation as it played before: less sure of it)
    state.now = { ...state.now! }
    expect(own.factor('Fischl', speedy)).toBe(1.05)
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
      const { own } = setup()
      for (const { factor, total } of order) {
        own.learn('Fischl', speedy, factor)
        own.noteBehind(
          'Fischl',
          fury,
          { total, deficit: 0 },
          { total: 100, deficit: 0 }
        )
        expect(own.factor('Fischl', speedy)).toBeUndefined()
      }
      own.takeIn()
      expect(own.factor('Fischl', speedy)).toBe(1.05)
      expect(own.isFar('Fischl', fury)).toBe(false)
      // (what the next step tells replaces it)
      own.learn('Fischl', speedy, 0.99)
      own.noteBehind(
        'Fischl',
        fury,
        { total: 80, deficit: 0 },
        { total: 100, deficit: 0 }
      )
      own.takeIn()
      expect(own.factor('Fischl', speedy)).toBe(0.99)
      expect(own.isFar('Fischl', fury)).toBe(true)
    }
  })

  it('tell of a member’s gear only while it wears what they were compared with', () => {
    const { own, state, worn } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    own.learn('Fischl', speedy, 1.05)
    own.takeIn()
    state.now = { ...state.now! }
    worn.Xiangling = build('DragonsBane', { EmblemOfSeveredFate: 4 })
    expect(own.factor('Fischl', speedy)).toBe(1.05)
    state.now = { ...state.now }
    worn.Fischl = build('SongOfStillness')
    expect(own.factor('Fischl', speedy)).toBeUndefined()
    expect(own.isNear('Fischl', speedy, 95, 100)).toBe(true)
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
