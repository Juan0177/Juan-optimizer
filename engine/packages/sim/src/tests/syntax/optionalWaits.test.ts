/**
 * "Q?1", "E?30f": an optional action waits up to that long for it to be ready and is left out only
 * then; one whose cooldown is longer is left out at once. The same in every form a "?" has.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { everyNthBursts } from '../../everyNth'
import { parseRotation } from '../../parse'
import { rotationWords, wordsRotationText } from '../../rotationWords'
import { simulateRotation } from '../../simulate'
import { flatActions } from '../../timing'
import type { KitModel } from '../../types'

const members: CharacterKey[] = ['Bennett', 'Xiangling']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
const parse = (text: string) => parseRotation(text, names)
const read = (text: string) => {
  const { steps, warnings } = parse(`Bennett ${text}`)
  return { actions: steps.flatMap((s) => s.actions), warnings }
}

/** Every action takes 10 frames; the Skill has a 5 s cooldown, the Burst 10 s */
const probe = (
  characterKey: CharacterKey,
  readyAt?: KitModel['actionReadyAt']
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  ...(readyAt && { actionReadyAt: readyAt }),
  act(_c, _s, action) {
    if (action.kind === 'skill')
      return { frames: 10, cooldown: { key: 'skill', frames: 300 } }
    if (action.kind === 'burst')
      return { frames: 10, cooldown: { key: 'burst', frames: 600 } }
    return { frames: 10 }
  },
})
type Options = Partial<Parameters<typeof simulateRotation>[0]> & {
  opener?: string
  readyAt?: KitModel['actionReadyAt']
}
function play(text: string, { opener, readyAt, ...extra }: Options = {}) {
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
      Bennett: probe('Bennett', readyAt),
      Xiangling: probe('Xiangling'),
    },
    ...extra,
  })
  return {
    actions: sim.actions.map((a) => `${a.text} ${a.start}`),
    waited: (sim.stallSpans ?? []).map((s) => s.frames),
    sim,
  }
}

describe('reading how long a "?" waits', () => {
  it.each([
    ['Q?1', 1],
    ['Q?0.5', 0.5],
    ['Q?.5', 0.5],
    ['Q?2s', 2],
    ['Q?30f', 0.5],
    ['q?1', 1],
    ['E?1', 1],
    ['hE?1', 1],
    ['D?1', 1],
    ['Q?0', undefined],
    ['Q?', undefined],
    ['Q?1[movement=4]', 1],
    ['Q[movement=4]?1', 1],
    ['Q?1/N3', 1],
    ['Q?1/[N3 CA]', 1],
    ['Q/N3', undefined],
    ['[Q N1]?1', 1],
    ['[Q N1]?1/[N3]', 1],
    ['[Q?1 N1 : N3]', 1],
    ['[Q?1 N1]', 1],
    ['[E N1]?30f/N2', 0.5],
  ])('%s', (text, patience) => {
    const { actions, warnings } = read(text)
    expect(warnings).toEqual([])
    const [lead, ...rest] = actions
    expect(lead.optional).toBe(true)
    expect(lead.patience).toBe(patience)
    expect(rest.some((a) => a.patience !== undefined)).toBe(false)
  })

  it('a number that belongs to what follows stays its own', () => {
    for (const text of ['E?2[N1 CA]', 'E? 2[N1 CA]', 'E?2(N1 CA)']) {
      const { actions, warnings } = read(text)
      expect(warnings).toEqual([])
      expect(actions.map((a) => a.text)).toEqual(['E?', 'N1', 'CA', 'N1', 'CA'])
      expect(actions[0].patience).toBeUndefined()
    }
  })

  it('one at most: "E!" waits for nothing, a very long one is cut with a warning', () => {
    expect(read('E!').actions[0].patience).toBeUndefined()
    const long = read('Q?900')
    expect(long.actions[0].patience).toBe(60)
    expect(long.warnings).toHaveLength(1)
  })

  it('it survives the rotation words and a copy without the Burst', () => {
    for (const form of ['Q?1', 'Q?1/N3', '[Q N1]?30f/[N3]', '[Q?1 N1 : N3]']) {
      const text = `Bennett E ${form} N2 -> Xiangling E`
      const again = wordsRotationText(rotationWords(text, names))
      expect(flatActions(parse(again))).toEqual(flatActions(parse(text)))
      const copies = everyNthBursts(parse(text), { Bennett: 2 }, 2)
      expect(copies).toBeTruthy()
    }
  })
})

/** Each form: what plays when its lead comes in time, and when it does not */
const FORMS: { form: string; ready: string[]; not: string[] }[] = [
  { form: 'Q?1', ready: ['Q?1'], not: [] },
  { form: 'Q?1/N2', ready: ['Q'], not: ['N2'] },
  { form: '[Q N1]?1', ready: ['Q?1', 'N1'], not: [] },
  { form: '[Q N1]?1/[N2 N3]', ready: ['Q?1', 'N1'], not: ['N2', 'N3'] },
  { form: '[Q?1 N1 : N2]', ready: ['Q?1', 'N1'], not: ['N2'] },
  { form: '[Q?60f N1]', ready: ['Q?60f', 'N1'], not: [] },
]
const texts = (actions: string[]) => actions.map((a) => a.split(' ')[0])

describe.each(FORMS)('$form', ({ form, ready, not }) => {
  it('ready: played at once', () => {
    const { actions, waited } = play(`Bennett N1 ${form} N4`)
    expect(texts(actions)).toEqual(['N1', ...ready, 'N4'])
    expect(waited).toEqual([])
  })
  it('ready within the time: waited for', () => {
    // (the Burst's 600 frames are over 60 frames after the wait)
    const { actions, waited } = play(`Bennett Q W530f ${form} N4`)
    expect(texts(actions)).toEqual(['Q', ...ready, 'N4'])
    expect(actions[1]).toBe(`${ready[0]} 600`)
    expect(waited).toEqual([60])
  })
  it('a longer cooldown: left out at once', () => {
    const { actions, waited } = play(`Bennett Q W529f ${form} N4`)
    expect(texts(actions)).toEqual(['Q', ...not, 'N4'])
    expect(actions[1]).toBe(`${not[0] ?? 'N4'} 539`)
    expect(waited).toEqual([])
  })
  it('a resource that comes in time, and one that does not', () => {
    const at =
      (frame: number): KitModel['actionReadyAt'] =>
      (ctx, _s, a) =>
        a.kind !== 'burst' || ctx.now >= frame ? ctx.now : ctx.now + 1
    const comes = play(`Bennett N1 ${form} N4`, { readyAt: at(50) })
    expect(texts(comes.actions)).toEqual(['N1', ...ready, 'N4'])
    expect(comes.waited).toEqual([40])
    const never = play(`Bennett N1 ${form} N4`, { readyAt: at(9999) })
    expect(texts(never.actions)).toEqual(['N1', ...not, 'N4'])
    expect(never.actions[1]).toBe(`${not[0] ?? 'N4'} 70`)
    expect(never.waited).toEqual([60])
  })
  it('one short of Energy, or a Burst the first rotation goes without: left out at once', () => {
    const text = `Bennett N1 ${form} N4`
    for (const extra of [
      { energySkips: { Bennett: [0] } },
      { skipOptionalBursts: true },
    ] as Options[]) {
      const { actions, waited } = play(text, extra)
      expect(texts(actions)).toEqual(['N1', ...not, 'N4'])
      expect(waited).toEqual([])
    }
  })
})

describe('Skills, dashes, blocks', () => {
  it('a Skill waits the same', () => {
    expect(play('Bennett E W240f E?1 N1').actions).toEqual([
      'E 0',
      'E?1 300',
      'N1 310',
    ])
    expect(play('Bennett E W229f E?1 N1').actions).toEqual(['E 0', 'N1 239'])
  })
  it('a block is decided by whether its lead comes in time', () => {
    const block = '{Bennett Q?1 N1 | Bennett N3} -> Xiangling N2'
    expect(texts(play(`Bennett Q W530f -> ${block}`).actions)).toEqual(
      expect.arrayContaining(['Q?1', 'N1', 'N2'])
    )
    const late = texts(play(`Bennett Q W500f -> ${block}`).actions)
    expect(late).toContain('N3')
    expect(late).not.toContain('Q?1')
  })
  it('one a Sacrificial weapon is taken to reset keeps its mark', () => {
    expect(read('E!/N2').actions[0].text).toBe('E!/N2')
    expect(play('Bennett E!/N2').actions[0]).toBe('E! 0')
  })
  it('what is left of the time goes with the action, for its Energy', () => {
    const { sim } = play('Bennett Q W560f Q?1 N1')
    expect(sim.actions[1].patience).toBe(30)
    expect(play('Bennett Q? N1').sim.actions[0].patience).toBeUndefined()
  })
  it('every rotation of a loop decides for itself', () => {
    // (a rotation of 580 frames: the Burst's 600 are over 20 frames after it comes up)
    const loop = play('Bennett Q?1 W570f', { repeats: 4 })
    expect(loop.actions).toEqual(['Q?1 0', 'Q?1 600', 'Q?1 1200', 'Q?1 1800'])
    expect(loop.waited).toEqual([20, 20, 20])
  })
})
