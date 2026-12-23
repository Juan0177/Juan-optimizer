/**
 * When the next action may start: dashes in a row, a walk's own cancels, hitlag that lands on an
 * action's last frame, in a swap or after a cancel, and Attack SPD on Charged Attacks.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { RotationAction } from '../../parse'
import type { ActionResult, KitModel, SimContext } from '../../types'
import { hitsOf, type PlayOptions, play } from '../kit'

const members: CharacterKey[] = ['Bennett', 'Xiangling']

/** A member whose Skill does what `cast` says; every other action is as long as its kind here */
const LENGTH = { normal: 20, dash: 20, jump: 30, burst: 50 } as Record<
  string,
  number
>
type Cast = (
  ctx: SimContext,
  previous?: RotationAction
) => Partial<ActionResult>
const probe = (characterKey: CharacterKey, cast?: Cast): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act: (ctx, _s, action, previous) =>
    action.kind === 'skill'
      ? { frames: 40, ...cast?.(ctx, previous) }
      : { frames: LENGTH[action.kind] ?? 25 },
})
const pause = (frames: number, extendsAction?: true) => ({
  path: ['_marker', 'hitlag'],
  tag: 'skill' as const,
  element: 'physical' as const,
  label: 'pause',
  animationPause: frames,
  ...(extendsAction && { extendsAction }),
})

const starts = (text: string, cast?: Cast, options: PlayOptions = {}) =>
  play(text, members, {
    kits: { Bennett: probe('Bennett', cast), Xiangling: probe('Xiangling') },
    ...options,
  }).actions.map((a) => `${a.text} ${a.start}`)

describe('dashes in a row', () => {
  it('two at once, a third only 90 frames after the second', () => {
    expect(starts('Bennett D D D D')).toEqual(['D 0', 'D 20', 'D 110', 'D 130'])
  })
  it('a dash 48 frames after the last is the first of two again', () => {
    expect(starts('Bennett D W28f D D')).toEqual(['D 0', 'D 48', 'D 68'])
    expect(starts('Bennett D W27f D D')).toEqual(['D 0', 'D 47', 'D 137'])
  })
  it('each member has a count of their own, stopped while they are off the field', () => {
    const dashes = (text: string) =>
      starts(text)
        .filter((a) => a.startsWith('D'))
        .map((a) => +a.slice(2))
    expect(dashes('Bennett D D -> Xiangling D D')).toEqual([0, 20, 52, 72])
    // (Bennett: 20 + 90, and the 84 frames from Xiangling's swap in to his)
    const [, second, , , third] = dashes(
      'Bennett D D -> Xiangling D D W60f -> Bennett D'
    )
    expect(third - second).toBeGreaterThan(90)
  })
  it('an optional dash that would have to wait is left out', () => {
    expect(starts('Bennett D D D? N1')).toEqual(['D 0', 'D 20', 'N1 40'])
  })
  it('Wanderer’s in the air, Mualani’s on Sharky, Mona’s and Ayaka’s are free', () => {
    const longest = (text: string, who: CharacterKey) => {
      const dashes = play(text, [who])
        .actions.filter((a) => a.text === 'D')
        .map((a) => a.start)
      return Math.max(...dashes.slice(1).map((t, i) => t - dashes[i]))
    }
    expect(longest('Wanderer E D D D', 'Wanderer')).toBeLessThan(30)
    expect(longest('Wanderer D D D', 'Wanderer')).toBe(90)
    expect(longest('Mualani E D D D', 'Mualani')).toBeLessThan(30)
    expect(longest('Mualani D D D', 'Mualani')).toBe(90)
    expect(longest('Mona D D D', 'Mona')).toBeLessThan(40)
    expect(longest('KamisatoAyaka D D D', 'KamisatoAyaka')).toBeLessThan(40)
  })
})

describe('Attack SPD', () => {
  const lengths = (who: CharacterKey, speed: number, cons = 0, first = '') => {
    const hastes: KitModel = {
      ...probe('Bennett'),
      onStart: (c) => c.modifyAttackSpeed('test', speed, 6000, who),
    }
    const { actions } = play(`${who} ${first}N1 CA N1`, [who, 'Bennett'], {
      cons: { [who]: cons },
      kits: { ...kitModels, Bennett: hastes },
    })
    const frames = (kind: string) =>
      actions.find((a) => a.text === kind)!.frames
    return { normal: frames('N1'), charged: frames('CA') }
  }

  it.each([
    'Noelle',
    'AratakiItto',
    'Wanderer',
    'Xiangling',
  ] as const)('shortens %s’s Normal Attacks, not their Charged Attack', (who) => {
    const plain = lengths(who, 0)
    const fast = lengths(who, 0.3)
    expect(fast.normal).toBeLessThan(plain.normal)
    expect(fast.charged).toBe(plain.charged)
  })

  it('Wanderer’s C1 is for his Charged Attacks too', () => {
    const at = (cons: number) => lengths('Wanderer', 0, cons, 'E ').charged
    expect(at(1)).toBeLessThan(at(0))
  })
})

describe('a written walk', () => {
  it('starts at the walk cancel of the action before it', () => {
    const cast: Cast = () => ({ framesInto: { normal: 12, walk: 33 } })
    expect(starts('Bennett E WK N1', cast)).toEqual(['E 0', 'N1 34'])
    expect(starts('Bennett E W1f N1', cast)).toEqual(['E 0', 'N1 13'])
  })
  it('without one, when the whole action is over', () => {
    const cast: Cast = () => ({ framesInto: { normal: 12 } })
    expect(starts('Bennett E WK N1', cast)).toEqual(['E 0', 'N1 41'])
  })
  it('is what the next action follows: a windup from standing still is back', () => {
    const before: (string | undefined)[] = []
    const cast: Cast = (_, previous) => {
      before.push(
        previous && `${previous.kind}${previous.walk ? ' (walk)' : ''}`
      )
      return {}
    }
    starts('Bennett E N1 E N1 W5f E N1 WK5f E', cast)
    // (5 frames after the Normal Attack is over: idle)
    expect(before).toEqual([undefined, 'normal', undefined, 'wait (walk)'])
  })
  it.each([
    ['Varka', 'N1 CA'],
    ['Sandrone', 'CA N1'],
    ['Vodyanitsa', 'CA N1'],
  ] as const)('%s: %s starts as from idle', (who, string) => {
    const length = (text: string) => {
      const { actions } = play(text, [who])
      return actions.at(-1)!.start - actions.at(-2)!.start
    }
    expect(length(`${who} N1 WK5f ${string}`)).toBe(length(`${who} ${string}`))
  })
  it("Sandrone's Charged Attack: 25 frames longer than right after a Normal Attack", () => {
    const length = (text: string) => {
      const { actions } = play(text, ['Sandrone'])
      return actions.at(-1)!.start - actions.at(-2)!.start
    }
    expect(length('Sandrone N1 WK5f CA N1') - length('Sandrone N1 CA N1')).toBe(
      25
    )
  })
})

describe('hitlag and the end of an action', () => {
  it('on its last frame still holds it', () => {
    const cast: Cast = (ctx) => {
      ctx.hit(12, pause(9, true))
      return { framesInto: { normal: 12 } }
    }
    expect(starts('Bennett E N1', cast)).toEqual(['E 0', 'N1 21'])
  })
  it('a frame later it holds the next one', () => {
    const cast: Cast = (ctx) => {
      ctx.hit(13, pause(9))
      return { framesInto: { normal: 12 } }
    }
    expect(starts('Bennett E N1 N1', cast)).toEqual(['E 0', 'N1 12', 'N1 41'])
  })
  it('in a swap does not hold the swap, nor the next member', () => {
    const cast: Cast = (ctx) => {
      ctx.hit(20, pause(9))
      return { framesInto: { swap: 12 } }
    }
    expect(starts('Bennett E -> Xiangling N1 N1', cast)).toEqual([
      'E 0',
      'N1 24',
      'N1 44',
    ])
  })
  it('off the field pauses only the enemy', () => {
    const cast: Cast = (ctx) => {
      ctx.hit(60, pause(9))
      return { framesInto: { swap: 12 } }
    }
    expect(starts('Bennett E -> Xiangling N1 N1 N1 N1', cast)).toEqual([
      'E 0',
      'N1 24',
      'N1 44',
      'N1 64',
      'N1 84',
    ])
  })
  it('two at the same time last as long as the longer one', () => {
    const cast: Cast = (ctx) => {
      ctx.hit(10, pause(9, true))
      ctx.hit(12, pause(9, true))
      return { framesInto: { normal: 20 } }
    }
    // (9 frames, then the 2 more the second one lasts)
    expect(starts('Bennett E N1', cast)).toEqual(['E 0', 'N1 31'])
  })
})

describe('a Normal Attack that a Burst follows', () => {
  const rain = (frames: number, then: string) => {
    const attacker: KitModel = {
      ...probe('Bennett'),
      act: (_c, _s, { kind }) => ({ frames: kind === 'normal' ? frames : 20 }),
    }
    const sim = play(
      `Xingqiu Q -> Bennett N1 ${then}`,
      ['Xingqiu', 'Bennett'],
      { kits: { ...kitModels, Bennett: attacker } }
    )
    return new Set(hitsOf(sim, 'Xingqiu', 'burst.dmg').map((h) => h.t)).size
  }
  // (Raincutter looks 7 frames into Bennett's Normal Attack, then every 60 frames)
  it.each([
    'D',
    'E',
    'W2',
  ])('still counts on its last frame, not a frame later (then %s)', (then) => {
    expect(rain(67, `${then} W2`)).toBe(2)
    expect(rain(66, `${then} W2`)).toBe(1)
  })
})
