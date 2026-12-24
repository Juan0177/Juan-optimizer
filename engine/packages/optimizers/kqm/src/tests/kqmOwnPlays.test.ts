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

/** The rotation as it plays with none of the gear that changes it: what it asked about */
function setup({ firstRound }: { firstRound?: true } = {}) {
  const now = {
    attacks: {},
    rotationTime: 20,
    gearAnswers: {
      Fischl: {
        SacrificialBow: false,
        Slingshot: false,
        'ThunderingFury#4': false,
        'TheStringless!': true,
      },
    },
  } as KqmPlayed
  const worn: Builds = {
    Fischl: build('TheStringless'),
    Xiangling: build('TheCatch', { EmblemOfSeveredFate: 4 }),
  }
  const played: {
    read: Builds
    builds: Builds
    candidates: PlayCandidates
  }[] = []
  const state = { now: now as KqmPlayed | undefined }
  const own = createOwnPlays({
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
  return { own, played, state, wearing, worn }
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
    expect(await own.of(wearing(rolled))).toEqual(first)
    expect(played).toHaveLength(1)
    expect(played[0].builds.Fischl!.weapon.key).toBe('SacrificialBow')
    expect(played[0].builds.Xiangling).toBe(worn.Xiangling)
    const both = build('SacrificialBow', { ThunderingFury: 4 })
    expect((await own.of(wearing(both)))!.id).not.toBe(first!.id)
    expect(played[1].builds.Fischl!.sets).toEqual({ ThunderingFury: 4 })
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
    expect(second!.id).not.toBe(first!.id)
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

  it('are asked for near the best only: by a tenth at first, then by what they made of it', () => {
    const { own } = setup()
    const speedy = { weapon: build('Slingshot').weapon }
    expect(own.factor('Fischl', speedy)).toBeUndefined()
    expect(own.isNear(91, undefined, 100)).toBe(true)
    expect(own.isNear(89, undefined, 100)).toBe(false)
    own.learn('Fischl', speedy, 1.05)
    const factor = own.factor('Fischl', speedy)
    expect(own.isNear(94, factor, 100)).toBe(true)
    expect(own.isNear(93, factor, 100)).toBe(false)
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
    expect(own.isFar('Fischl', { ThunderingFury: 4 })).toBe(true)
    state.now = { ...now }
    expect(own.isFar('Fischl', { ThunderingFury: 4 })).toBe(false)
    expect((await own.of(sacrificial))!.id).not.toBe(first!.id)
    state.now = now
    expect(await own.of(sacrificial)).toEqual(first)
    expect(played).toHaveLength(2)
    // (a rotation that isn't played has no other way to go)
    state.now = undefined
    expect(await own.of(sacrificial)).toBeUndefined()
  })
})
