/**
 * Every optional and fallback form of the rotation text, with one rule: a Skill or Burst marked
 * optional plays when it is ready, else its fallback plays (or nothing), never waited for. Ready
 * is its cooldown here; in the energy timeline's replay a Burst short of Energy is not ready
 * either (`energySkips`). Each form is played with its lead ready and not ready, in a copy with
 * and without its Burst (`everyNthBursts`), and with the replay's skips.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { everyNthBursts } from '../../everyNth'
import { kitModels } from '../../kits'
import type { ParsedRotation } from '../../parse'
import { parseRotation, writtenStepTexts } from '../../parse'
import { rotationWords, wordsRotationText } from '../../rotationWords'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'

const SKILL_CD = 300
const BURST_CD = 600
const members: CharacterKey[] = ['Bennett', 'Xiangling']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))

/** A member whose every action takes 10 frames, its Skill on a 5 s cooldown, its Burst 10 s */
const probe = (characterKey: CharacterKey): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(_c, _s, action) {
    if (action.kind === 'skill')
      return { frames: 10, cooldown: { key: 'skill', frames: SKILL_CD } }
    if (action.kind === 'burst')
      return { frames: 10, cooldown: { key: 'burst', frames: BURST_CD } }
    return { frames: 10 }
  },
})
const kits = Object.fromEntries(members.map((m) => [m, probe(m)]))

function play(
  rotation: ParsedRotation,
  extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
) {
  const sim = simulateRotation({
    rotation,
    members,
    elements: { Bennett: 'pyro', Xiangling: 'pyro' },
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits,
    ...extra,
  })
  return {
    sim,
    played: sim.actions
      .filter((a) => a.characterKey === 'Bennett')
      .map((a) => a.text),
  }
}
const parse = (text: string) => parseRotation(text, names)
const played = (text: string, extra?: Parameters<typeof play>[1]) =>
  play(parse(text), extra).played

/**
 * Each form: Bennett's text, what plays when its lead is ready, and when it is not (the same
 * text after one cast of the lead: on cooldown)
 */
const FORMS: {
  form: string
  lead: 'E' | 'Q'
  ready: string[]
  notReady: string[]
}[] = [
  { form: 'E?', lead: 'E', ready: ['E?'], notReady: [] },
  { form: 'Q?', lead: 'Q', ready: ['Q?'], notReady: [] },
  { form: 'E?/N2', lead: 'E', ready: ['E'], notReady: ['N2'] },
  { form: 'Q?/N2', lead: 'Q', ready: ['Q'], notReady: ['N2'] },
  { form: 'Q/N2', lead: 'Q', ready: ['Q'], notReady: ['N2'] },
  { form: 'E/N2', lead: 'E', ready: ['E'], notReady: ['N2'] },
  { form: 'tE/Q', lead: 'E', ready: ['tE'], notReady: ['Q'] },
  { form: 'EQ/E', lead: 'Q', ready: ['E', 'Q?'], notReady: ['E'] },
  { form: 'E/EQ', lead: 'Q', ready: ['E', 'Q?'], notReady: ['E'] },
  { form: 'QE/E', lead: 'Q', ready: ['Q?', 'E'], notReady: ['E'] },
  { form: 'E/QE', lead: 'Q', ready: ['Q?', 'E'], notReady: ['E'] },
  { form: '(Q/N2)', lead: 'Q', ready: ['Q'], notReady: ['N2'] },
  { form: '[Q N1]?', lead: 'Q', ready: ['Q?', 'N1'], notReady: [] },
  {
    form: '[Q N1]?/[N2 N3]',
    lead: 'Q',
    ready: ['Q?', 'N1'],
    notReady: ['N2', 'N3'],
  },
  { form: '[Q N1]?/N2', lead: 'Q', ready: ['Q?', 'N1'], notReady: ['N2'] },
  {
    form: '[Q? N1 : N2 N3]',
    lead: 'Q',
    ready: ['Q?', 'N1'],
    notReady: ['N2', 'N3'],
  },
  { form: '[Q? N1]', lead: 'Q', ready: ['Q?', 'N1'], notReady: [] },
  { form: '[E? N1 : N2]', lead: 'E', ready: ['E?', 'N1'], notReady: ['N2'] },
  { form: '[E N1]?/[N2]', lead: 'E', ready: ['E?', 'N1'], notReady: ['N2'] },
]

describe('optional and fallback forms', () => {
  describe.each(FORMS)('$form', ({ form, lead, ready, notReady }) => {
    it('plays its lead when ready', () => {
      expect(played(`Bennett ${form} N4`)).toEqual([...ready, 'N4'])
    })
    it('plays its fallback (or nothing) when not ready, without waiting, then goes on', () => {
      const { sim, played: texts } = play(parse(`Bennett ${lead} ${form} N4`))
      expect(texts).toEqual([lead, ...notReady, 'N4'])
      expect(sim.stallSpans ?? []).toEqual([])
    })
  })

  it('a ternary is the group it stands for', () => {
    for (const [ternary, group] of [
      ['[Q? N1 E : N4 E]', '[Q N1 E]?/[N4 E]'],
      ['[Q? N1 E]', '[Q N1 E]?'],
      ['[E? N1 : N2]', '[E N1]?/[N2]'],
    ])
      for (const prefix of ['', 'Q ', 'E '])
        expect(played(`Bennett ${prefix}${ternary} N3`)).toEqual(
          played(`Bennett ${prefix}${group} N3`)
        )
  })

  it('a ternary after a repeat in the same step (player report: "E 2[N4E] [Q? N1 E : N4 E] N4E")', () => {
    const text = 'Bennett E 2[N4E] [Q? N1 E : N4 E] N4E'
    expect(parse(text).warnings).toEqual([])
    // (the repeat's Skills are on cooldown: only the first E plays, the others are waited for)
    expect(played(text).filter((t) => !t.startsWith('E'))).toEqual([
      'N4',
      'N4',
      'Q?',
      'N1',
      'N4',
    ])
    expect(played(`Bennett Q W0.2 ${text.slice(8)}`)).toContain('N4')
  })

  it.each([
    // (spaces: inside brackets, around "/" and before a group's "?")
    ['Bennett [ Q N1 ]? N4', ['Q?', 'N1', 'N4']],
    ['Bennett Q [ Q N1 ]?/[ N2 ] N4', ['Q', 'N2', 'N4']],
    ['Bennett Q Q? /N2 N4', ['Q', 'N2', 'N4']],
    ['Bennett Q Q?/ N2 N4', ['Q', 'N2', 'N4']],
    ['Bennett Q [Q N1] ? N4', ['Q', 'N4']],
    // (lower case)
    ['Bennett q q?/n2', ['q', 'n2']],
    // (a fallback of two actions, glued)
    ['Bennett Q Q?/N2CA', ['Q', 'N2', 'CA']],
    // (a fallback that is optional itself: played only when ready)
    ['Bennett E E?/Q?', ['E', 'Q?']],
    ['Bennett Q Q?/E?', ['Q', 'E?']],
    ['Bennett E Q E?/Q?', ['E', 'Q']],
    // (a repeat holding an optional action: each copy checks it)
    ['Bennett 2[Q? N1]', ['Q?', 'N1', 'N1']],
    // (a repeated group: each copy a group of its own)
    ['Bennett 2[[Q N1]?/[N2]]', ['Q?', 'N1', 'N2']],
    // (two groups in one step: each decided on its own)
    ['Bennett [Q N1]? [E N2]?', ['Q?', 'N1', 'E?', 'N2']],
    ['Bennett Q [Q N1]? [E N2]?', ['Q', 'E?', 'N2']],
    ['Bennett Q [Q? N1 : N2] E [E? N3 : N4]', ['Q', 'N2', 'E', 'N4']],
    // (a group or ternary as a fallback)
    ['Bennett Q [Q N1]?/[E? N2 : N3]', ['Q', 'E?', 'N2']],
    ['Bennett Q E [Q N1]?/[E? N2 : N3]', ['Q', 'E', 'N3']],
    ['Bennett Q [Q N1]?/[N2 [E N3]?/[N4]]', ['Q', 'N2', 'E?', 'N3']],
    // (the same optional twice: the second is on cooldown)
    ['Bennett Q? Q?', ['Q?']],
  ])('%s', (text, expected) => {
    const rotation = parse(text)
    expect(rotation.warnings).toEqual([])
    const { sim, played: texts } = play(rotation)
    expect(texts).toEqual(expected)
    expect(sim.stallSpans ?? []).toEqual([])
  })

  it('a group whose first action is not a Skill or Burst warns and plays as written', () => {
    const rotation = parse('Bennett [N1 E]?/[N2]')
    expect(rotation.warnings.join(' ')).toMatch(
      /starts with the Skill or Burst/
    )
    expect(play(rotation).played).toEqual(['N1', 'E'])
  })

  it('a written Skill or Burst without "?" waits for its cooldown', () => {
    const { sim, played: texts } = play(parse('Bennett E E N1'))
    expect(texts).toEqual(['E', 'E', 'N1'])
    expect(sim.stallSpans?.[0]?.frames).toBe(SKILL_CD - 10)
  })
})

describe('with a Burst every 2nd rotation', () => {
  const copies = (text: string) => {
    const nth = everyNthBursts(parse(text), { Bennett: 2 })!
    const sim = play(nth.rotation).sim
    const starts = nth.rotation.copies!.map((c) => c.start)
    const bennett = (from: number, to: number) =>
      sim.actions
        .slice(from, to)
        .filter((a) => a.characterKey === 'Bennett')
        .map((a) => a.text)
    return {
      rotation: nth.rotation,
      withBurst: bennett(starts[0], starts[1]),
      without: bennett(starts[1], sim.actions.length),
    }
  }
  it.each([
    ['Bennett E Q -> Xiangling N1', ['E', 'Q'], ['E']],
    ['Bennett E Q? -> Xiangling N1', ['E', 'Q?'], ['E']],
    ['Bennett E Q?/N2 -> Xiangling N1', ['E', 'Q'], ['E', 'N2']],
    ['Bennett E Q/N2 -> Xiangling N1', ['E', 'Q'], ['E', 'N2']],
    ['Bennett E [Q N1]?/[N2] -> Xiangling N1', ['E', 'Q?', 'N1'], ['E', 'N2']],
    ['Bennett E [Q? N1 : N2] -> Xiangling N1', ['E', 'Q?', 'N1'], ['E', 'N2']],
    ['Bennett EQ/E -> Xiangling N1', ['E', 'Q?'], ['E']],
  ])('%s', (text, withBurst, without) => {
    const played = copies(text)
    expect(played.withBurst).toEqual(withBurst)
    expect(played.without).toEqual(without)
  })
  it('leaves out a step with only an optional Burst in it, and counts it', () => {
    const played = copies('Bennett Q? -> Xiangling N1 -> Bennett E')
    expect(played.without).toEqual(['E'])
    expect(played.rotation.omittedOptionalBursts).toEqual({ Bennett: 1 })
  })
})

describe('the energy replay’s skips (a Burst short of Energy, by attempt)', () => {
  const skipped = (text: string, skips: number[], waits?: number[]) =>
    play(parse(text), {
      energySkips: { Bennett: skips },
      ...(waits && { energyWaits: { Bennett: waits } }),
    })
  it.each([
    ['Bennett Q? N4', ['N4']],
    ['Bennett Q?/N2 N4', ['N2', 'N4']],
    ['Bennett [Q N1]?/[N2] N4', ['N2', 'N4']],
    ['Bennett [Q? N1 : N2] N4', ['N2', 'N4']],
    ['Bennett EQ/E N4', ['E', 'N4']],
    // (a Burst played as a fallback is left out too: nothing plays in its place)
    ['Bennett E tE/Q N4', ['E', 'N4']],
    ['Bennett E E?/Q N4', ['E', 'N4']],
  ])('%s: its fallback, or nothing', (text, expected) => {
    const { sim, played: texts } = skipped(text, [0])
    expect(texts).toEqual(expected)
    expect(sim.stallSpans ?? []).toEqual([])
  })
  it('a Burst left out for another reason takes no skip (an empty start\u2019s first rotation)', () => {
    const rotation = {
      ...parse('Bennett Q? N4'),
      opener: parse('Bennett Q? N1').steps,
    }
    const { played: texts } = play(rotation, {
      repeats: 2,
      skipOptionalBursts: 'opener',
      energySkips: { Bennett: [0] },
    })
    // (the setup's Q? left out as an empty start's: the 1st loop's is the replay's attempt 0, left
    // out; the 2nd loop's, attempt 1, plays)
    expect(texts).toEqual(['N4', 'Q?', 'N4'])
  })
  it('never leaves out a written Burst: it is waited for instead', () => {
    expect(skipped('Bennett Q N4', [0]).played).toEqual(['Q', 'N4'])
  })
  it('counts the attempts it left out, for the waits and skips after them', () => {
    const text = 'Bennett Q? W10 Q? W10 Q?'
    const bursts = (skips: number[], waits?: number[]) =>
      skipped(text, skips, waits)
        .sim.actions.filter((a) => a.text === 'Q?')
        .map((a) => a.start)
    const all = bursts([])
    expect(all).toHaveLength(3)
    // (the 2nd left out: the 3rd still plays, its 10 frames sooner)
    expect(bursts([1])).toEqual([all[0], all[2] - 10])
    // (the 1st left out: the wait given to attempt 1 is the 2nd's, not shifted to the 3rd)
    const waited = skipped(text, [0], [0, 30]).sim
    expect(waited.stallSpans?.map((s) => s.frames)).toEqual([30])
    expect(
      waited.actions.filter((a) => a.text === 'Q?').map((a) => a.start)
    ).toEqual([all[1] - 10 + 30, all[2] - 10 + 30])
  })
})

describe('the written steps a readout shows (the writer’s text, step by step)', () => {
  it.each([
    'Bennett E 2[N4E] [Q? N1 E : N4 E] N4E -> Xiangling Q?/N1 -> Bennett',
    'Bennett [Q N1]?/[N2 N3] E! -> Xiangling E tE/Q EQ/E',
    'Bennett E -> Xiangling -> Bennett Q (a note) -> Nobody E -> Bennett',
    'Bennett 3[N3 CA] W1.5 -> Xiangling [E? N1 : N2] [Q N1]? -> Xiangling',
    'Bennett (Q/N2) -> Xiangling N1',
  ])('%s', (text) => {
    const written = writtenStepTexts(text, names)
    const { steps } = parse(text)
    // (one for each step played, in its order, the member's own actions as written)
    expect(written).toHaveLength(steps.length)
    written.forEach((w, i) =>
      expect(
        parseRotation(
          `${steps[i].characterKey} ${w}`,
          names
        ).steps[0].actions.map((a) => a.text)
      ).toEqual(steps[i].actions.map((a) => a.text))
    )
  })
  it('keeps a group, a ternary, a repeat and "E!" as written', () => {
    expect(
      writtenStepTexts(
        'Bennett E 2[N4E] [Q? N1 E : N4 E] E! -> Xiangling [Q N1]?/[N2 N3]',
        names
      )
    ).toEqual(['E 2[N4E] [Q? N1 E : N4 E] E!', '[Q N1]?/[N2 N3]'])
  })
})

describe('the rest of the paths a rotation takes', () => {
  const CORPUS = [
    'Bennett E 2[N4E] [Q? N1 E : N4 E] N4E -> Xiangling Q?/N1 -> Bennett',
    'Bennett [Q N1]?/[N2 N3] E! -> Xiangling E tE/Q EQ/E',
    'Bennett Q [Q N1]?/[E? N2 : N3] -> Xiangling 2[[Q N1]?/[N2]] E/QE',
    'Bennett E (Q/N2) -> Xiangling [E Q]?/[N2 N2] D?/CA',
  ]
  it.each(
    CORPUS
  )('a rotation search\u2019s words give the same rotation back: %s', (text) => {
    const again = wordsRotationText(rotationWords(text, names))
    expect(parse(again).warnings).toEqual([])
    expect(played(again)).toEqual(played(text))
  })
  it('a plain alternative, spaced or not, plays its first ("N2 / N3")', () => {
    expect(played('Bennett N2 / N3 N1')).toEqual(['N2', 'N1'])
    expect(played('Bennett N2/N3 N1')).toEqual(['N2', 'N1'])
  })
  it('Wanderer\u2019s "D?/CA": a dash only with Descent in Windfavored, else the Charged Attack', () => {
    const members: CharacterKey[] = ['Wanderer']
    const sim = simulateRotation({
      rotation: parseRotation('Wanderer N1 D?/CA N1', [
        { characterKey: 'Wanderer', name: 'Wanderer' },
      ]),
      members,
      elements: { Wanderer: 'anemo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Wanderer: kitModels.Wanderer! },
    })
    expect(sim.actions.map((a) => a.text)).toEqual(['N1', 'CA', 'N1'])
    expect(sim.stallSpans ?? []).toEqual([])
  })
})
