/**
 * The parser audit's third round (2026-12-10, RP-50 to RP-62, the parser's and the player's
 * share): each pinned. With `rotationParserAudit.test.ts` and `rotationParserRound2.test.ts`.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { everyNthBursts } from '../everyNth'
import type { ParsedRotation, RotationAction, RotationMember } from '../parse'
import {
  memberSteps,
  parseRotation,
  stepHead,
  writtenStepTexts,
} from '../parse'
import { rotationSpans } from '../rotationSpans'
import { simulateRotation } from '../simulate'
import type { KitModel } from '../types'

const team = (...keys: CharacterKey[]): RotationMember[] =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const names = team('Bennett', 'Xiangling')
const parse = (text: string, members = names) => parseRotation(text, members)
const actions = (text: string, members = names) =>
  parse(text, members).steps.flatMap((s) => s.actions)
/** An action as the play reads it: kind, optional, its fallback's kinds */
const shape = (a: RotationAction): string =>
  `${a.kind}${a.optional ? '?' : ''}${a.otherwise ? `/${a.otherwise.map(shape).join(',')}` : ''}`
const shapes = (text: string, members = names) =>
  actions(text, members).map(shape)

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

describe('crashes', () => {
  it('RP-50: every nested form stops at the deepest, said, in time linear in its length', () => {
    for (const text of [
      `Bennett ${'2['.repeat(4000)}N1${']'.repeat(4000)}`,
      `Bennett ${'2('.repeat(4000)}N1${')'.repeat(4000)}`,
      `Bennett ${'Q/['.repeat(4000)}N1${']'.repeat(4000)}`,
      `Bennett ${'Q/('.repeat(4000)}N1${')'.repeat(4000)}`,
      `Bennett ${'[Q N1]?/'.repeat(4000)}[N2]`,
    ]) {
      const t = performance.now()
      const parsed = parse(text)
      expect(() => rotationSpans(text, names)).not.toThrow()
      expect(() => writtenStepTexts(text, names)).not.toThrow()
      expect(performance.now() - t).toBeLessThan(2000)
      expect(parsed.warnings.length).toBeGreaterThan(0)
    }
    expect(
      parse(`Bennett ${'2['.repeat(40)}N1${']'.repeat(40)}`).warnings.join(' ')
    ).toContain('too many brackets')
    // (a Burst with fallbacks inside fallbacks: no longer quadratic)
    const t = performance.now()
    parse(`Bennett ${'Q/('.repeat(200)}N1${')'.repeat(200)}`)
    expect(performance.now() - t).toBeLessThan(200)
    // (as deep as a player writes: played)
    expect(actions(`Bennett ${'2['.repeat(7)}N1${']'.repeat(7)}`)).toHaveLength(
      128
    )
  })
})

describe('notes before a name', () => {
  it('RP-51: are painted, said when they are actions, and read by every reader', () => {
    const spans = rotationSpans('(setup) Ben E Q', names)
    expect(spans[0]).toMatchObject({ from: 0, to: 7, kind: 'note' })
    // (each word of the notes a piece: spans are split at spaces)
    const two = rotationSpans('(note 1) (note 2) Ben E', names)
    const notes = two.filter((s) => s.to <= 17)
    expect(notes.map((s) => s.kind)).toEqual(['note', 'note', 'note', 'note'])
    expect([notes[0].from, notes[notes.length - 1].to]).toEqual([0, 17])
    const before = (written: string, name: string) =>
      `${name}: "${written}" is before the name: a step's actions go after it (left out)`
    for (const [text, said] of [
      ['(Q/typo) Ben E', before('(Q/typo)', 'Ben')],
      ['(Q/N2) Ben E', before('(Q/N2)', 'Ben')],
      ['(Q/N2) Bennett E', before('(Q/N2)', 'Bennett')],
      ['Xiangling Q -> (Q/N2) Bennett E', before('(Q/N2)', 'Bennett')],
    ] as const) {
      const parsed = parse(text)
      expect(parsed.steps.at(-1)?.actions.map((a) => a.text)).toEqual(['E'])
      expect(parsed.warnings).toEqual([said])
      const at = text.indexOf('(')
      expect(rotationSpans(text, names).find((s) => s.from === at)?.kind).toBe(
        'unknown'
      )
    }
    // (a note before a whole name is its step's, not one of its own)
    for (const text of [
      '(setup) Bennett E Q',
      '(a) (b) Bennett E Q',
      '(setup)Bennett E Q',
    ]) {
      expect(parse(text).steps).toHaveLength(1)
      expect(parse(text).warnings).toEqual([])
      expect(memberSteps(text, names, 'Bennett')).toEqual(['E Q'])
    }
    expect(parse('(setup) Ben E Q').warnings).toEqual([])
    expect(memberSteps('(setup) Ben E Q', names, 'Bennett')).toEqual(['E Q'])
    expect(stepHead('(setup) Ben E Q', names)).toMatchObject({
      characterKey: 'Bennett',
      rest: 'E Q',
    })
    expect(parse('(setup)Ben E').steps).toEqual([
      {
        characterKey: 'Bennett',
        actions: [{ kind: 'skill', hold: false, text: 'E' }],
      },
    ])
    expect(parse('(setup)Ben E').warnings).toEqual([])
  })
})

describe('alternatives', () => {
  it('RP-52: a lone "?" Skill or Burst takes all of B; a fallback the same as its lead is said', () => {
    expect(shapes('Bennett Q?/EQ')).toEqual(['burst?/skill,burst'])
    expect(shapes('Bennett E?/QE')).toEqual(['skill?/burst,skill'])
    expect(shapes('Bennett E?/EQ')).toEqual(['skill?/skill,burst'])
    // (without "?": the other Skill or Burst only when ready, as before)
    expect(shapes('Bennett E/EQ')).toEqual(['skill', 'burst?'])
    for (const [text, played] of [
      ['Bennett E E/E N1', ['skill', 'skill', 'normal']],
      ['Bennett E E/tE N1', ['skill', 'skill', 'normal']],
      ['Bennett E tE/E N1', ['skill', 'skill', 'normal']],
      ['Bennett Q/Q', ['burst']],
      ['Bennett (Q/Q)', ['burst']],
    ] as const) {
      const parsed = parse(text)
      expect(parsed.steps[0].actions.map(shape)).toEqual(played)
      expect(parsed.warnings.join(' ')).toContain(
        'its fallback is the same action'
      )
    }
    // (said, and played as it reads: E twice, the second waited for)
    const sim = run(parse('Bennett E E/E N1'))
    expect(sim.warnings.join(' ')).not.toContain('within 30 seconds')
  })
  it('RP-59: a word glued after what closed starts anew', () => {
    for (const [text, played] of [
      ['Bennett 2[N1]Q/N1', ['normal', 'normal', 'burst?/normal']],
      ['Bennett 2[E]Q/E', ['skill', 'skill', 'burst?/skill']],
      [
        'Bennett [Q N1]?/[N2]Q/N2',
        ['burst?/normal', 'normal', 'burst?/normal'],
      ],
      ['Bennett (note)Q/N2', ['burst?/normal']],
      ['Bennett E+Q/N2', ['skill', 'burst?/normal']],
    ] as const) {
      expect(shapes(text)).toEqual(played)
      expect(
        parse(text).warnings.filter((w) => w.includes('gives one'))
      ).toEqual([])
    }
    // (the "/" still goes with the group right before it)
    expect(shapes('Bennett [Q N1]?/[N2]')).toEqual(['burst?/normal', 'normal'])
    expect(shapes('Bennett [Q N1] ? / [N2]')).toEqual([
      'burst?/normal',
      'normal',
    ])
    const glued = 'Mizuki Q/N2 (note), Fischl E?/[Q N1]?/[N2]E?/QE(note [)CA'
    const members = team('YumemizukiMizuki', 'Fischl')
    const shown = writtenStepTexts(glued, members)
    expect(
      parseRotation(`Mizuki ${shown[0]}, Fischl ${shown[1]}`, members).warnings
    ).toEqual([])
  })
})

describe('words', () => {
  it('RP-53: a typo ending in n, w or out leaves the repeat after it; a sign keeps the action before it', () => {
    for (const [text, kept] of [
      ['Bennett down 2[N1 CA]', ['N1', 'CA', 'N1', 'CA']],
      ['Bennett spin 3[CA]', ['CA', 'CA', 'CA']],
      ['Bennett bow 2[N1]', ['N1', 'N1']],
      ['Bennett shout 2[N1]', ['N1', 'N1']],
    ] as const) {
      const parsed = parse(text)
      expect(parsed.steps[0].actions.map((a) => a.text)).toEqual(kept)
      expect(parsed.warnings).toHaveLength(1)
    }
    expect(actions('Bennett Q/in 2[N1]').map((a) => a.text)).toEqual([
      'Q?',
      'N1',
      'N1',
    ])
    for (const [text, kept] of [
      ['Bennett E+5', 'E'],
      ['Bennett E-5', 'E'],
      ['Bennett Q.5', 'Q'],
      ['Bennett CA+1', 'CA'],
      ['Bennett E!+2', 'E!'],
      ['Bennett N1+5', 'N1'],
    ] as const)
      expect(actions(text).map((a) => a.text)).toEqual([kept])
    // (a sign inside a wait's number keeps the whole word out, as before)
    const mizuki = team('YumemizukiMizuki')
    for (const text of ['Mizuki OUT1.2.3', 'Mizuki OUT-0.5', 'Mizuki W1.5.5'])
      expect(actions(text, mizuki)).toEqual([])
    // (and a wait's number after a space still is its)
    expect(actions('Bennett Q/W 1.5 E').map((a) => a.text)).toEqual([
      'Q/W 1.5',
      'E',
    ])
    expect(actions('Bennett 2N 3').map((a) => a.text)).toEqual(['N 3', 'N 3'])
    // (OUT takes "1." as W does)
    expect(parse('Mizuki OUT1.', mizuki).warnings).toEqual([])
    expect(actions('Mizuki OUT1.', mizuki)).toMatchObject([
      { kind: 'wait', count: 1, outOfRange: true },
    ])
    expect(parse('Mizuki OUT0.', mizuki).warnings).toEqual([
      'Mizuki: "OUT0." needs a duration, such as OUT0.8 or OUT48f (skipped)',
    ])
  })
  it('RP-60: an element or one word of a nickname is not a member', () => {
    const traveler: RotationMember[] = [
      { characterKey: 'Bennett', name: 'Bennett' },
      { characterKey: 'TravelerPyro', name: 'Lumine (Pyro)' },
    ]
    for (const members of [traveler, team('Bennett', 'TravelerPyro')]) {
      const parsed = parse('Bennett E pyro E', members)
      expect(parsed.steps.map((s) => s.characterKey)).toEqual(['Bennett'])
      expect(parsed.warnings.join(' ')).toContain('"pyro" is not an action')
    }
    for (const element of [
      'cryo',
      'hydro',
      'dendro',
      'electro',
      'anemo',
      'geo',
    ])
      expect(
        parse(`Bennett E ${element} E`, [
          { characterKey: 'Bennett', name: 'Bennett' },
          {
            characterKey:
              `Traveler${element[0].toUpperCase()}${element.slice(1)}` as CharacterKey,
            name: 'Aether',
          },
        ]).steps
      ).toHaveLength(1)
    const xianyun = team('Bennett', 'Xianyun')
    for (const word of ['cloud', 'retainer'])
      expect(parse(`Bennett E ${word} E`, xianyun).steps).toHaveLength(1)
    // (the names still found: displayed name, its words, nicknames, the Traveler)
    expect(
      parse('Bennett E Lumine E Traveler Q', traveler).steps.map(
        (s) => s.characterKey
      )
    ).toEqual(['Bennett', 'TravelerPyro', 'TravelerPyro'])
    expect(
      parse('Bennett E cloud retainer E', xianyun).steps.map(
        (s) => s.characterKey
      )
    ).toEqual(['Bennett', 'Xianyun'])
    const huTao: RotationMember[] = [
      { characterKey: 'Bennett', name: 'Bennett' },
      { characterKey: 'HuTao', name: 'Hu Tao' },
    ]
    expect(
      parse('Bennett E Tao Q', huTao).steps.map((s) => s.characterKey)
    ).toEqual(['Bennett', 'HuTao'])
  })
  it('RP-61: a setting written again replaces the first; "?!" is said once', () => {
    const one = (text: string, characterKey: CharacterKey) =>
      actions(text, team(characterKey))[0]
    expect(
      one('Arlecchino CA[cancel=1][cancel=0] D', 'Arlecchino').cancel
    ).toBe(undefined)
    expect(one('Arlecchino CA[cancel=0][cancel] D', 'Arlecchino').cancel).toBe(
      true
    )
    expect(one('Fischl E[recast=1][recast=0]', 'Fischl').recast).toBe(undefined)
    expect(one('Chasca CA[weakspot=1][weakspot=0]', 'Chasca').weakspot).toBe(
      undefined
    )
    expect(one('Xiao HP[collision=0.5][collision=0]', 'Xiao').collision).toBe(
      undefined
    )
    expect(one('Beidou hE[stacks=1][stacks=9]', 'Beidou').stacks).toBe(
      undefined
    )
    for (const [text, said] of [
      ['Bennett Q?!', '(played as "?")'],
      ['Bennett E?!', '(played as "!")'],
      ['Bennett N1?!', '(played without them)'],
    ] as const) {
      const { warnings } = parse(text)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(said)
    }
    expect(parse('Wanderer D?!', team('Wanderer')).warnings).toHaveLength(1)
    expect(actions('Bennett Q?!')[0]).toMatchObject({ optional: true })
    expect(actions('Bennett Q?!')[0].assumeReset).toBe(undefined)
  })
})

describe('readouts', () => {
  it('RP-54: the readout reads back as played: a dropped fallback takes its "/", notes keep words glued', () => {
    for (const [text, shown] of [
      ['Bennett [Q N1]?/[banana] E', '[Q N1]? E'],
      ['Bennett Q / banana E', 'Q? E'],
      ['Bennett 2[banana] E', 'E'],
      ['Bennett Q / banana', 'Q?'],
      ['Bennett Q/N2(note)CA', 'Q/N2CA'],
      ['Bennett N2/N3', 'N2'],
      ['Bennett [Q (wait) N1]? banana E', '[Q N1]? E'],
      ['Bennett [Q? N1 : banana]', '[Q? N1]'],
      ['Bennett N1(note)2[N2]', 'N1 2[N2]'],
    ] as const) {
      const [written] = writtenStepTexts(text, names)
      expect(written).toBe(shown)
      // (read again, it plays the same)
      expect(shapes(`Bennett ${written}`)).toEqual(shapes(text))
    }
    for (const note of ['(out 2 s)', '(w 2 s)', '(n 3 hits)'])
      expect(actions(`Bennett [Q ${note} N1]?`)[0].text).toBe(`[Q ${note} N1]?`)
  })
  it('RP-62: a cancelled Charged Attack with no dash after it is painted as left out', () => {
    const arle = team('Arlecchino')
    const spans = rotationSpans('Arlecchino CA[cancel]', arle)
    expect(spans.find((s) => s.from === 11)?.kind).toBe('unknown')
    expect(
      rotationSpans('Arlecchino CA[cancel] D', arle).find((s) => s.from === 11)
        ?.kind
    ).toBe('action')
    // (said once, by the same reading)
    expect(parse('Arlecchino CA[cancel]', arle).warnings).toEqual([
      'Arlecchino: "CA[cancel]": a dash or jump cancels it, as "CA[cancel] D" (played as a plain Charged Attack)',
    ])
    expect(
      actions('Arlecchino 2[D CA[cancel]]', arle).map((a) => a.cancel)
    ).toEqual([undefined, true, undefined, undefined])
  })
})

describe('the player', () => {
  /** Bennett's Skill cancels into a Skill at 20 frames, into anything else at 10 */
  const cancels = probe('Bennett', (_c, _s, action) =>
    action.kind === 'skill'
      ? {
          frames: 20,
          framesInto: { skill: 20, normal: 10 },
          cooldown: { key: 'skill', frames: 300 },
        }
      : { frames: 10 }
  )
  const gear = {
    Bennett: { weapon: 'SacrificialSword' as const, refinement: 5 },
  }
  const starts = (text: string) =>
    run(parse(text), {
      gear,
      kits: { Bennett: cancels, Xiangling: probe('Xiangling') },
    })
      .actions.filter((a) => a.characterKey === 'Bennett')
      .map((a) => `${a.text}@${a.start}`)
  it('RP-55: a Skill its Sacrificial weapon is taken to reset waits for the Skill cancel', () => {
    expect(starts('Bennett E E!/N2')).toEqual(starts('Bennett E E!'))
    expect(starts('Bennett E E!/N2')).toEqual(['E@0', 'E!@20'])
    // (no Sacrificial weapon: its fallback, at the Normal Attack's cancel)
    expect(
      run(parse('Bennett E E!/N2'), {
        kits: { Bennett: cancels, Xiangling: probe('Xiangling') },
      })
        .actions.filter((a) => a.characterKey === 'Bennett')
        .map((a) => `${a.text}@${a.start}`)
    ).toEqual(['E@0', 'N2@10'])
  })
  it('RP-55: "E?/N2" is decided at the fallback\'s cancel, with what is known then', () => {
    // (a cooldown reset landing after that point is not foreseen, as gcsim decides at the first
    // frame another action can start)
    const resetLate = probe('Bennett', (ctx, _s, action) => {
      if (action.kind !== 'skill') return { frames: 10 }
      ctx.at(15, () => ctx.setCooldown('skill', 0))
      return {
        frames: 20,
        framesInto: { skill: 20, normal: 10 },
        cooldown: { key: 'skill', frames: 300 },
      }
    })
    const played = run(parse('Bennett E E?/N2'), {
      kits: { Bennett: resetLate, Xiangling: probe('Xiangling') },
    })
      .actions.filter((a) => a.characterKey === 'Bennett')
      .map((a) => `${a.text}@${a.start}`)
    expect(played).toEqual(['E@0', 'N2@10'])
  })
  it("RP-57: a short Burst's member keeps its step in copies without the full Burst, swapped to only when it plays", () => {
    for (const [text, every] of [
      ['Bennett E -> Varesa Q -> Bennett N1', { Varesa: 2 }],
      ['Bennett E -> Varesa [Q N1]? -> Bennett N1', { Varesa: 2 }],
      ['Bennett E -> Flins Q -> Bennett N1', { Flins: 2 }],
    ] as const) {
      const members = team('Bennett', 'Varesa', 'Flins')
      const copies = everyNthBursts(parse(text, members), every)!
      expect(copies.rotation.steps).toHaveLength(6)
      expect(copies.rotation.steps[4].actions[0].onlyShort).toBe(true)
    }
    // (a member with no short Burst: its Burst-only step still left out)
    expect(
      everyNthBursts(parse('Bennett E -> Xiangling Q -> Bennett N1'), {
        Xiangling: 2,
      })!.rotation.steps
    ).toHaveLength(5)
    // (its full Burst in that copy: no swap to it for nothing)
    const members = team('Bennett', 'Varesa')
    const copies = everyNthBursts(
      parse('Bennett E -> Varesa Q -> Bennett N1', members),
      { Varesa: 2 }
    )!
    const varesa: KitModel = {
      ...probe('Varesa'),
      shortBurstVariant: 'apex',
      variant: () => ({ key: 'full', label: 'Full' }),
    }
    const sim = simulateRotation({
      rotation: copies.rotation,
      members: ['Bennett', 'Varesa'],
      elements: { Bennett: 'pyro', Varesa: 'pyro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Bennett: probe('Bennett'), Varesa: varesa },
    })
    expect(
      sim.actions.filter((a) => a.characterKey === 'Varesa').map((a) => a.text)
    ).toEqual(['Q'])
    expect(sim.swaps?.filter((s) => s.to === 'Varesa')).toHaveLength(1)
  })
})
