/**
 * The parser audit's second round (2026-12-10, RP-31 to RP-49): the rewritten parser's own holes
 * and the player's, each pinned. With `rotationParserAudit.test.ts` (the first round).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { everyNthBursts } from '../everyNth'
import type { ParsedRotation, RotationAction, RotationMember } from '../parse'
import { parseRotation, writtenStepTexts } from '../parse'
import { rotationSpans } from '../rotationSpans'
import { rotationWords, wordsRotationText } from '../rotationWords'
import { simulateRotation } from '../simulate'
import type { KitModel } from '../types'

const team = (...keys: CharacterKey[]): RotationMember[] =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const names = team('Bennett', 'Xiangling')
const parse = (text: string, members = names) => parseRotation(text, members)
const actions = (text: string, members = names) =>
  parse(text, members).steps.flatMap((s) => s.actions)
const texts = (text: string, members = names) =>
  actions(text, members).map((a) => a.text)

/** A member whose actions take 10 frames, its Skill on a 5 s cooldown, its Burst 10 s */
const probe = (
  characterKey: CharacterKey,
  act?: KitModel['act']
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act:
    act ??
    ((_c, _s, action) => {
      if (action.kind === 'skill')
        return { frames: 10, cooldown: { key: 'skill', frames: 300 } }
      if (action.kind === 'burst')
        return { frames: 10, cooldown: { key: 'burst', frames: 600 } }
      return { frames: 10 }
    }),
})
const run = (
  rotation: ParsedRotation,
  extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
) =>
  simulateRotation({
    rotation,
    members: ['Bennett', 'Xiangling'],
    elements: { Bennett: 'pyro', Xiangling: 'pyro' },
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits: { Bennett: probe('Bennett'), Xiangling: probe('Xiangling') },
    ...extra,
  })
const played = (text: string, extra?: Parameters<typeof run>[1]) =>
  run(parse(text), extra)
    .actions.filter((a) => a.characterKey === 'Bennett')
    .map((a) => a.text)

describe('the rewritten parser', () => {
  it('RP-31: repeats of nothing take no time and say so', () => {
    for (const body of ['', '(note)', '[]']) {
      const text = `Bennett ${'20['.repeat(7)}${body}${']'.repeat(7)} E`
      const t = performance.now()
      const parsed = parse(text)
      expect(performance.now() - t).toBeLessThan(100)
      expect(parsed.steps[0].actions.map((a) => a.text)).toEqual(['E'])
    }
    expect(parse('Bennett 2[] E').warnings[0]).toContain('nothing to repeat')
  })
  it('RP-32: one word in brackets is a group or a list, not a setting', () => {
    for (const t of [
      '[E]?/[N2]',
      '[Q]?/[N2]',
      '[EQ]?',
      '[tE]?/[N2]',
      '[hE]?/[N2]',
      '[CA]',
      '[EEE]',
    ]) {
      expect(parse(`Bennett ${t}`).warnings).toEqual([])
      expect(actions(`Bennett ${t}`).length).toBeGreaterThan(0)
    }
    expect(texts('Linnea E [E]?/[N2]', team('Linnea'))).toEqual([
      'E',
      '[E]?/[N2]',
    ])
    // (and a setting alone still is none)
    for (const t of ['[movement=4]', '[cancel]', '[recast]'])
      expect(parse(`Bennett E ${t}`).warnings[0]).toContain('is not an action')
    // (its words read back)
    for (const t of ['2x [E]?/[N2]', '[E (note)]', '4[CA]']) {
      const back = wordsRotationText(rotationWords(`Bennett ${t}`, names))
      expect(parse(back).warnings).toEqual([])
      expect(actions(back).length).toBe(actions(`Bennett ${t}`).length)
    }
  })
  it('RP-33: a Skill or Burst alone before "/" takes all of the word after it', () => {
    for (const [t, fallback] of [
      ['E?/N2E', ['N2', 'E']],
      ['Q?/N2Q', ['N2', 'Q']],
      ['E?/N1E', ['N1', 'E']],
    ] as const) {
      expect(parse(`Bennett ${t}`).warnings).toEqual([])
      expect(actions(`Bennett ${t}`)[0].otherwise?.map((a) => a.text)).toEqual(
        fallback
      )
    }
    expect(
      parse('KukiShinobu E?/N2E D N1', team('KukiShinobu')).warnings
    ).toEqual([])
  })
  it('RP-34: a repeat of an optional first action is not a group', () => {
    expect(played('Bennett 2[Q? N1]')).toEqual(['Q?', 'N1', 'N1'])
    expect(played('Bennett E 3[E? N3]')).toEqual(['E', 'N3', 'N3', 'N3'])
  })
  it('RP-36: OUT has the same 60 s at most, and a frame count past any is none', () => {
    const mizuki = team('YumemizukiMizuki')
    expect(actions('YumemizukiMizuki OUT999999f', mizuki)[0].count).toBe(60)
    expect(actions('YumemizukiMizuki OUT9999999999999999f', mizuki)).toEqual([])
  })
  it('RP-37: a bad word after a bracket, a parenthesis or a sign takes nothing before it', () => {
    expect(texts('Bennett E+foo')).toEqual(['E'])
    expect(texts('Bennett [Q N1]?foo')).toEqual(['[Q N1]?', 'N1'])
    expect(texts('Bennett 2[N1]2[N2]')).toEqual(['N1', 'N1', 'N2', 'N2'])
    expect(texts('Bennett E2[N1 CA]')).toEqual(['E', 'N1', 'CA', 'N1', 'CA'])
    expect(texts('Bennett E2(N1 CA)')).toEqual(['E', 'N1', 'CA', 'N1', 'CA'])
    expect(texts('Bennett (note)2[N1]')).toEqual(['N1', 'N1'])
    // (a sign inside a number is the number's: the word is no action)
    expect(
      texts('YumemizukiMizuki OUT1.2.3 OUT-0.5', team('YumemizukiMizuki'))
    ).toEqual([])
  })
  it('RP-38: spans never overlap, a repeated parenthesis too', () => {
    for (const text of [
      'Bennett 2((note) Q / N2)',
      'Bennett 2((Q/N2) / N3)',
      'Bennett (Q/(note) N2) 2((a)(b)E)',
    ]) {
      let at = 0
      for (const s of rotationSpans(text, names)) {
        expect(s.from).toBeGreaterThanOrEqual(at)
        at = s.to
      }
    }
  })
  it('RP-39: spaced numbers after "/" and in repeats, chained and ternary fallbacks', () => {
    expect(actions('Bennett Q/W 1.5')[0].otherwise).toMatchObject([
      { kind: 'wait', count: 1.5 },
    ])
    expect(actions('Bennett Q/N 3')[0].otherwise).toMatchObject([
      { kind: 'normal', count: 3 },
    ])
    expect(actions('Bennett Q/WK 11f')[0].otherwise).toMatchObject([
      { kind: 'wait', walk: true },
    ])
    expect(
      actions('YumemizukiMizuki Q/OUT 0.8', team('YumemizukiMizuki'))[0]
        .otherwise
    ).toMatchObject([{ kind: 'wait', outOfRange: true, count: 0.8 }])
    expect(texts('Bennett 2N 3')).toEqual(['N 3', 'N 3'])
    expect(texts('Bennett 2W 1.5')).toEqual(['W 1.5', 'W 1.5'])
    for (const t of ['Q/W 1.5', 'Q/N 3', 'Q/WK 11f', '2N 3', '2W 1.5'])
      expect(parse(`Bennett ${t}`).warnings).toEqual([])
    // (a group as a group's fallback, with its own)
    const chain = actions('Bennett [Q N1]?/[E N2]?/[N3]')
    expect(parse('Bennett [Q N1]?/[E N2]?/[N3]').warnings).toEqual([])
    expect(chain[0].otherwise?.[0]).toMatchObject({
      kind: 'skill',
      optional: true,
    })
    expect(chain[0].otherwise?.[0].otherwise?.[0]).toMatchObject({
      kind: 'normal',
      count: 3,
    })
    expect(played('Bennett Q E [Q N1]?/[E N2]?/[N3]')).toEqual(['Q', 'E', 'N3'])
    // (a ternary's fallback is after ":")
    expect(parse('Bennett [Q? N1 : N2]/[N3]').warnings[0]).toContain(
      'after ":"'
    )
    expect(
      rotationSpans('Bennett [Q? N1 : N2]/[N3]', names).some(
        (s) => s.kind === 'note'
      )
    ).toBe(true)
    // (spaces around "/" after a glued repeat change nothing)
    expect(texts('Bennett 2Q? / N2')).toEqual(texts('Bennett 2Q?/N2'))
  })
  it('RP-40: Traveler names, names of other scripts, a word with "?" is no name, notes before one', () => {
    const lumine = [
      { characterKey: 'TravelerPyroF' as CharacterKey, name: 'Lumine (Pyro)' },
    ]
    expect(
      parse('Bennett E Lumine E Q', [...names, ...lumine]).steps
    ).toHaveLength(2)
    expect(parse('Lumine E Q', lumine).steps).toHaveLength(1)
    const ying = [
      { characterKey: 'TravelerPyroF' as CharacterKey, name: '荧 (火)' },
    ]
    expect(parse('荧 E Q', ying).steps).toHaveLength(1)
    const yun = [{ characterKey: 'YunJin' as CharacterKey, name: 'Yun Jin' }]
    const parsed = parse('Yun J? N1', yun)
    expect(parsed.steps[0].actions.map((a) => a.kind)).toEqual([
      'jump',
      'normal',
    ])
    expect(parsed.warnings).toHaveLength(1)
    expect(texts('(setup) Ben E Q')).toEqual(['E', 'Q'])
    const hutao = [{ characterKey: 'HuTao' as CharacterKey, name: 'Hu Tao' }]
    expect(parse('Bennett E Tao E', [...names, ...hutao]).steps).toHaveLength(2)
    expect(parse('childe E', team('Tartaglia')).steps).toHaveLength(1)
  })
  it('RP-47: an open bracket in a note closes nothing after it; invisible characters are not spaces', () => {
    const crossed = parse('Bennett E (note [) -> Xiangling Q]')
    expect(crossed.steps.map((s) => s.characterKey)).toEqual([
      'Bennett',
      'Xiangling',
    ])
    expect(actions('Bennett E\u200B?')[0].optional).toBe(true)
    expect(
      actions('Arlecchino CA\u200B[cancel] D', team('Arlecchino'))[0].cancel
    ).toBe(true)
    expect(actions('Bennett N3\u200B[movement=4]')[0].movement).toBe(4)
    // (the writer's colours where the text has them)
    const text = 'Bennett E\u200BQ'
    expect(
      rotationSpans(text, names).map((s) => text.slice(s.from, s.to))
    ).toEqual(['Bennett', 'E\u200BQ'])
  })
  it('RP-48: what is written twice, too far or as no number is said', () => {
    for (const t of [
      'E??',
      'E!!',
      'E?!',
      'Q??',
      'entry[movement=4]',
      'N1[movement=1e308]',
      'N1[movement=500]',
    ])
      expect(parse(`Bennett ${t}`).warnings).toHaveLength(1)
    expect(
      parse('Sandrone CA[beams=1][beams=3]', team('Sandrone')).warnings
    ).toHaveLength(1)
    expect(
      parse('Beidou hE[stacks=0x1]', team('Beidou')).warnings
    ).toHaveLength(1)
    // (a parenthesis plainly a Burst's fallback says what is wrong in it, and is no swap or loop)
    const typo = parse('Bennett E -> Xiangling (Q/typo)')
    expect(typo.loopsTo).toBeUndefined()
    expect(typo.warnings).toHaveLength(1)
    expect(
      parse('Bennett E -> Xiangling (Q/N21) -> Bennett E').warnings
    ).toHaveLength(1)
  })
  it('RP-49: the readout leaves out notes and skipped words at any depth', () => {
    expect(writtenStepTexts('Bennett E banana Q', names)).toEqual(['E Q'])
    expect(writtenStepTexts('Bennett [Q (wait) N1]?', names)).toEqual([
      '[Q N1]?',
    ])
    expect(writtenStepTexts('Bennett W 1.5 N 3 2 [N1 E]', names)).toEqual([
      'W1.5 N3 2[N1 E]',
    ])
  })
})

describe('the player', () => {
  it('RP-41: a Burst played as a fallback is left out on cooldown, never waited for', () => {
    for (const text of [
      'Bennett Q E tE/Q N1',
      'Bennett Q E E?/Q N1',
      'Bennett Q E [E N1]?/[Q] N1',
      'Bennett Q E [E N1]?/[Q N2] N1',
    ]) {
      const sim = run(parse(text))
      expect(sim.stallSpans ?? []).toEqual([])
      expect(sim.actions.filter((a) => a.text === 'Q')).toHaveLength(1)
    }
  })
  it('RP-42: "E!" a Sacrificial weapon resets is played, and the loop back checks its own member', () => {
    const gear = {
      Bennett: { weapon: 'SacrificialSword' as const, refinement: 5 },
    }
    for (const text of ['Bennett E [E! N1]?/[N2]', 'Bennett E E!/N2']) {
      const sim = run(parse(text), { gear })
      expect(sim.actions.map((a) => a.text)).not.toContain('N2')
      expect([...(sim.notes ?? [])].join(' ')).not.toContain(
        'cooldown was not over'
      )
    }
    // (repeated: Bennett's Burst is ready again by the second rotation's start)
    const loop = run(parse('Bennett Q?/N2 -> Xiangling Q W11 E -> Xiangling'), {
      repeats: 2,
    })
    const bennett = loop.actions
      .filter((a) => a.characterKey === 'Bennett')
      .map((a) => a.text)
    expect(bennett).toEqual(['Q', 'Q'])
  })
  it('RP-43: a Burst on cooldown takes no Energy skip of a later one', () => {
    const sim = run(parse('Bennett Q Q? W12 Q?'), {
      energySkips: { Bennett: [1] },
    })
    expect(
      sim.actions
        .filter((a) => a.characterKey === 'Bennett' && /Q/.test(a.text))
        .map((a) => a.text)
    ).toEqual(['Q'])
  })
  it('RP-44: a group whose first action fails plays none of it; the look-ahead runs nothing early', () => {
    const failing = probe('Bennett', (_c, _s, action) =>
      action.kind === 'burst'
        ? { frames: 0, failed: 'Burst failed' }
        : { frames: 10 }
    )
    const sim = run(parse('Bennett [Q E N1]?/[N2]'), {
      kits: { Bennett: failing, Xiangling: probe('Xiangling') },
    })
    expect(sim.actions.map((a) => a.text)).not.toContain('N1')
    // (an event at 35 f, after N1's 40-frame cancel into Q, is not run before N2 starts at 10 f)
    const seen: number[] = []
    let fired = -1
    const timed = probe('Bennett', (ctx, _s, action) => {
      if (action.kind === 'normal' && action.count === 1) {
        ctx.at(25, () => {
          fired = ctx.now
        })
        return { frames: 40, framesInto: { burst: 40, normal: 10 } }
      }
      if (action.kind === 'burst')
        return { frames: 10, cooldown: { key: 'burst', frames: 600 } }
      seen.push(fired)
      return { frames: 10 }
    })
    run(parse('Bennett Q N1 Q?/N2'), {
      kits: { Bennett: timed, Xiangling: probe('Xiangling') },
    })
    expect(seen).toEqual([-1])
    // (a group's own Burst counts once in a copy without it)
    const copies = everyNthBursts(parse('Bennett [Q Q?]? -> Xiangling E'), {
      Bennett: 2,
    })!
    expect(copies.rotation.omittedOptionalBursts).toEqual({ Bennett: 1 })
  })
  it('RP-49: a fallback note names its fallback once', () => {
    const sim = run(parse('Bennett Q [Q N1]?/[E? N2 : N3]'))
    const note = [...(sim.notes ?? [])].find((n) =>
      n.includes('was played when it was not ready')
    )
    expect(note).toBeDefined()
    expect(note).not.toMatch(/N2 : N3\] N2/)
  })
})

describe('shape helpers', () => {
  it('every action has its text', () => {
    const all = (list: RotationAction[]): RotationAction[] =>
      list.flatMap((a) => [a, ...all(a.otherwise ?? [])])
    for (const t of [
      'E [Q [E N1]?/[N2]]?/[N3]',
      'EQ/EN4 2[[Q N1]?/[N2]]',
      '(Q / N2 CA) [Q? N1 : N2]',
    ])
      for (const a of all(actions(`Bennett ${t}`))) expect(a.text).toBeTruthy()
  })
})
