/**
 * An optional action that isn't ready is left out, and the action before it is cancelled into what
 * plays instead: the same frames as when it had not been written (gcsim's `if .burst.ready`).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { pastOptional } from '../../simNext'
import { simulateRotation } from '../../simulate'
import { flatActions } from '../../timing'
import type { ActionResult, KitModel, SimContext } from '../../types'

const members: CharacterKey[] = ['Bennett', 'Xiangling']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
const parse = (text: string) => parseRotation(text, names)

/** A Skill with a cancel of its own into each action, the Burst's the earliest */
const skill: ActionResult = {
  frames: 40,
  framesInto: { normal: 20, skill: 30, burst: 6, dash: 26, swap: 27, walk: 46 },
}
const probe = (
  characterKey: CharacterKey,
  cast?: (ctx: SimContext) => Partial<ActionResult>
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(ctx, _s, action) {
    if (action.kind === 'skill')
      return {
        ...skill,
        cooldown: { key: 'skill', frames: 300 },
        ...cast?.(ctx),
      }
    if (action.kind === 'burst')
      return { frames: 50, cooldown: { key: 'burst', frames: 600 } }
    return { frames: action.kind === 'normal' ? 25 : 10 }
  },
})

function starts(
  text: string,
  {
    opener,
    cast,
    ...extra
  }: Partial<Parameters<typeof simulateRotation>[0]> & {
    opener?: string
    cast?: (ctx: SimContext) => Partial<ActionResult>
  } = {}
) {
  const sim = simulateRotation({
    rotation: {
      ...parse(text),
      ...(opener && { opener: parse(opener).steps }),
    },
    members,
    elements: { Bennett: 'pyro', Xiangling: 'pyro' },
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits: {
      Bennett: probe('Bennett', cast),
      Xiangling: probe('Xiangling'),
    },
    ...extra,
  })
  return sim.actions.map((a) => `${a.text.replace('?', '')} ${a.start}`)
}

describe('an optional action left out: cancelled into what plays instead', () => {
  it.each([
    ['the swap', 'Q E Q? -> Xiangling E', 'Q E -> Xiangling E'],
    ['the next action', 'Q E Q? D N1', 'Q E D N1'],
    ['an optional one that is ready', 'Q E Q? D? N1', 'Q E D N1'],
    ['past two that are not', 'Q E Q? E? D', 'Q E D'],
    ['past a whole group', 'Q E [Q N1 D]? N2', 'Q E N2'],
    ['its fallback', 'Q E Q?/N1 D', 'Q E N1 D'],
    ['a written wait', 'Q E Q? W10f N1', 'Q E W10f N1'],
    ['a walk', 'Q E Q? WK N1', 'Q E WK N1'],
    ['a block', 'Q E Q? -> {Xiangling Q? | Bennett N1}', 'Q E -> Xiangling Q'],
    [
      "a block's other part",
      'Q E Q? -> {Bennett E? | Bennett D} -> Xiangling N1',
      'Q E D -> Xiangling N1',
    ],
    [
      'one in a block, into what follows the block',
      'Q -> {Bennett E? Q? | Bennett N2} -> Xiangling N1',
      'Q E -> Xiangling N1',
    ],
    ['after a written wait', 'Q E W10f Q? N1', 'Q E W10f N1'],
    ['after a written wait, its fallback', 'Q E W10f Q?/D', 'Q E W10f D'],
    [
      'after a written wait, the swap',
      'Q E W10f Q? -> Xiangling N1',
      'Q E W10f -> Xiangling N1',
    ],
  ])('%s', (_, text, without) => {
    expect(starts(`Bennett ${text}`)).toEqual(starts(`Bennett ${without}`))
  })
  it('one that is ready is played, at its own cancel', () => {
    expect(starts('Bennett E Q? -> Xiangling E')).toEqual([
      'E 0',
      'Q 6',
      'E 68',
    ])
  })
  it('the loop goes on with its first action, or past it', () => {
    const loop = (text: string) => starts(text, { repeats: 3 })
    expect(loop('Bennett N1 Q E Q?')).toEqual(loop('Bennett N1 Q E'))
    // (only the first Q is ready: the others left out as the E before them can be cancelled)
    const [first, ...rest] = loop('Bennett Q? D E W300f E')
    expect(first).toBe('Q 0')
    expect(rest.filter((a) => a.startsWith('Q'))).toEqual([
      expect.stringMatching(/^Q /),
    ])
  })
  it("the setup's skipped Bursts, and its last action into the loop's first", () => {
    const run = (opener: string) =>
      starts('Bennett D N1', { opener, skipOptionalBursts: 'opener' })
    expect(run('Bennett E Q? N1')).toEqual(run('Bennett E N1'))
    expect(run('Bennett E Q?')).toEqual(run('Bennett E'))
  })
  it('a Burst short of Energy, and one of another rotation', () => {
    const text = 'Bennett E Q? -> Xiangling E'
    const without = starts('Bennett E -> Xiangling E')
    expect(starts(text, { energySkips: { Bennett: [0] } })).toEqual(without)
    const rotation = parse(text)
    rotation.steps[0].actions[1].onlyShort = true
    expect(starts(text, { rotation })).toEqual(without)
  })
  it('a Skill that takes longer as events come', () => {
    const cast = (ctx: SimContext) => {
      let grown = 0
      ctx.at(15, () => {
        grown = 30
      })
      return {
        framesInto: { ...skill.framesInto, wait: 6 },
        duration: (next) => (next === 'wait' ? 6 : grown),
      } satisfies Partial<ActionResult>
    }
    // (into N1 20 frames and a swap 27 at least, 30 once it has grown)
    for (const [text, without] of [
      ['Bennett Q E Q? N1', 'Bennett Q E N1'],
      ['Bennett Q E Q? -> Xiangling N1', 'Bennett Q E -> Xiangling N1'],
    ])
      expect(starts(text, { cast })).toEqual(starts(without, { cast }))
    expect(starts('Bennett Q E Q? N1', { cast })).toEqual([
      'Q 0',
      'E 50',
      'N1 80',
    ])
    expect(starts('Bennett E W1f N1', { cast })).toEqual(['E 0', 'N1 30'])
  })
  it('a pause of its own while what follows is being decided', () => {
    const cast = (ctx: SimContext) => {
      ctx.hit(4, {
        path: ['_marker', 'hitlag'],
        tag: 'skill',
        element: 'physical',
        label: 'pause',
        animationPause: 9,
        extendsAction: true,
      })
      return {}
    }
    expect(starts('Bennett Q E Q? N1', { cast })).toEqual([
      'Q 0',
      'E 50',
      'N1 79',
    ])
    // (after a written wait too)
    expect(starts('Bennett E W1f N1', { cast })).toEqual(['E 0', 'N1 29'])
  })
  it('frames the user gave the action before it', () => {
    const run = (text: string) => starts(text, { frameOverrides: { 1: 33 } })
    expect(run('Bennett Q E Q? N1')).toEqual(['Q 0', 'E 50', 'N1 83'])
    // (long enough for the Burst to be ready again)
    expect(starts('Bennett Q E Q? N1', { frameOverrides: { 1: 560 } })).toEqual(
      ['Q 0', 'E 50', 'Q 610', 'N1 660']
    )
  })
})

describe('pastOptional', () => {
  const past = (text: string, at: number) => {
    const list = flatActions(parse(text))
    const item = pastOptional(list, at)
    return item ? list.indexOf(item) : item
  }
  it.each([
    ['the next action', 'Bennett E Q? N1', 1, 2],
    ["the next member's", 'Bennett E Q? -> Xiangling E', 1, 2],
    ['past the group it starts', 'Bennett [Q N1 D]? N2', 0, 3],
    ['past an inner group', 'Bennett [Q [E N1]? D]? N2', 0, 4],
    ['the end', 'Bennett E Q?', 1, null],
    [
      'a new block',
      'Bennett E Q? -> {Xiangling Q? | Bennett N1}',
      1,
      undefined,
    ],
    [
      "over its own block's other part",
      'Bennett E -> {Bennett N1 Q? | Bennett N2} -> Xiangling N1',
      2,
      4,
    ],
  ])('%s', (_, text, at, expected) => {
    expect(past(text, at)).toBe(expected)
  })
})
