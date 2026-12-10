/**
 * The rotation parser read one way everywhere (`stepSyntax`): the play, the writer's colours, a
 * rotation search's words, the readout and member swaps. Cases from a deep audit of the parser
 * (2026-12-10, RP-01 to RP-30), each pinned, and properties over a corpus of rotations: nothing
 * throws, spans stay in order and in bounds, a piece is marked unknown exactly when it is skipped,
 * parsing is deterministic, and the words read back play the same.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { burstCycle, everyNthBursts } from '../everyNth'
import type { ParsedRotation, RotationAction, RotationMember } from '../parse'
import {
  parseRotation,
  playedText,
  swapRotationMembers,
  writtenStepTexts,
} from '../parse'
import { rotationSpans } from '../rotationSpans'
import { MOST_STEP_ACTIONS, stepSyntax } from '../rotationSyntax'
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

/** A member whose every action takes 10 frames, its Skill on a 5 s cooldown, its Burst 10 s */
const probe = (characterKey: CharacterKey): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(_c, _s, action) {
    if (action.kind === 'skill')
      return { frames: 10, cooldown: { key: 'skill', frames: 300 } }
    if (action.kind === 'burst')
      return { frames: 10, cooldown: { key: 'burst', frames: 600 } }
    return { frames: 10 }
  },
})
const played = (rotation: ParsedRotation) =>
  simulateRotation({
    rotation,
    members: ['Bennett', 'Xiangling'],
    elements: { Bennett: 'pyro', Xiangling: 'pyro' },
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits: { Bennett: probe('Bennett'), Xiangling: probe('Xiangling') },
  })
    .actions.filter((a) => a.characterKey === 'Bennett')
    .map((a) => a.text)

/** What an action plays, how it is written aside ("tE" = "E"), its fallback and group too */
function shape(a: RotationAction): unknown {
  return {
    kind: a.kind,
    hold: !!a.hold,
    count: a.count,
    from: a.from,
    optional: !!a.optional,
    reset: !!a.assumeReset,
    group: a.group !== undefined,
    inGroup: a.inGroup !== undefined,
    otherwise: a.otherwise?.map(shape),
    settings: [
      a.stacks,
      a.recast,
      a.beams,
      a.bullets,
      a.spins,
      a.final,
      a.cancel,
      a.weakspot,
      a.height,
      a.collision,
      a.movement,
      a.walk,
      a.outOfRange,
    ],
  }
}
const shapes = (text: string, members = names) =>
  parse(text, members).steps.map((s) => [s.characterKey, s.actions.map(shape)])

describe('crashes and freezes', () => {
  it('RP-01: repeats inside repeats are capped per step, with one warning', () => {
    for (const text of [
      'Bennett 20[20[20[20[N1]]]]',
      'Bennett 20[20[20[20[20[20[20[N1]]]]]]]',
      'Bennett 20[20N1]',
    ]) {
      const parsed = parse(text)
      const n = parsed.steps[0].actions.length
      expect(n).toBeLessThanOrEqual(MOST_STEP_ACTIONS)
      expect(n).toBeGreaterThan(0)
      expect(parsed.warnings.filter((w) => w.includes('at most'))).toHaveLength(
        1
      )
    }
    // (up to the cap, every copy)
    expect(actions('Bennett 10[10[N1]]')).toHaveLength(100)
    expect(parse('Bennett 10[10[N1]]').warnings).toEqual([])
  })
  it('RP-02: a wait or time out of range is 60 s at most', () => {
    expect(actions('Bennett W999999999')[0].count).toBe(60)
    expect(parse('Bennett W999999999').warnings[0]).toContain('at most 60 s')
    const mizuki = team('YumemizukiMizuki')
    expect(actions('YumemizukiMizuki OUT100000000', mizuki)[0].count).toBe(60)
    expect(actions('Bennett W60')[0].count).toBe(60)
    expect(parse('Bennett W60 W3600f').warnings).toEqual([])
  })
  it('RP-04: deep nesting and unclosed parentheses are linear, no stack overflow', () => {
    const deep = `Bennett ${'[Q '.repeat(5000)}N1${']?'.repeat(5000)}`
    expect(() => parse(deep)).not.toThrow()
    expect(
      parse(deep).warnings.some((w) => w.includes('too many brackets'))
    ).toBe(true)
    const open = `Bennett ${'('.repeat(40000)}E`
    const t = performance.now()
    expect(() => parse(open)).not.toThrow()
    expect(() => rotationSpans(open, names)).not.toThrow()
    expect(performance.now() - t).toBeLessThan(500)
  })
})

describe('groups, ternaries and alternatives', () => {
  it('RP-03: a group inside a group plays only its own branch', () => {
    // (Q ready, E on cooldown after the first E: the inner fallback N2 only, never N1)
    expect(played(parse('Bennett E [Q [E N1]?/[N2]]?/[N3]'))).toEqual([
      'E',
      'Q?',
      'N2',
    ])
    expect(played(parse('Bennett E [Q? [E? N1 : N2] : N3]'))).toEqual([
      'E',
      'Q?',
      'N2',
    ])
    // (both ready: the whole of it)
    expect(played(parse('Bennett [Q [E N1]?/[N2]]?/[N3]'))).toEqual([
      'Q?',
      'E?',
      'N1',
    ])
    // (the outer Burst on cooldown: its fallback, nothing of the inner group)
    expect(played(parse('Bennett Q [Q [E N1]?/[N2]]?/[N3] N4'))).toEqual([
      'Q',
      'N3',
      'N4',
    ])
  })
  it('RP-05: glued alternatives keep their fallback and their optional Burst', () => {
    expect(shapes('Bennett EQ/EN4')).toEqual(shapes('Bennett E Q/N4'))
    expect(shapes('Bennett E!/N2')[0][1]).toMatchObject([
      {
        kind: 'skill',
        optional: true,
        reset: true,
        otherwise: [{ kind: 'normal', count: 2 }],
      },
    ])
    expect(shapes('Bennett EQ?/N2')).toEqual(shapes('Bennett E Q?/N2'))
    expect(shapes('Bennett N1Q?/N2')).toEqual(shapes('Bennett N1 Q?/N2'))
    expect(shapes('Bennett tEQ/E')).toEqual(shapes('Bennett tE Q?'))
    expect(shapes('Bennett EQ/tE')).toEqual(shapes('Bennett E Q?'))
    expect(shapes('Bennett 2Q?/N2')).toEqual(shapes('Bennett Q?/N2 Q?/N2'))
    expect(shapes('Bennett 2EQ/E')).toEqual(shapes('Bennett E Q? E Q?'))
    expect(shapes('Bennett Q?/(N2 CA)')).toEqual(shapes('Bennett Q?/[N2 CA]'))
    expect(shapes('Bennett Q?[movement=4]/N2')[0][1]).toMatchObject([
      { kind: 'burst', optional: true, otherwise: [{ kind: 'normal' }] },
    ])
    expect(
      shapes('Wanderer D?[movement=4]/CA', team('Wanderer'))[0][1]
    ).toMatchObject([
      { kind: 'dash', optional: true, otherwise: [{ kind: 'charged' }] },
    ])
    // (the forms "/" always had)
    expect(shapes('Bennett QE/E')).toEqual(shapes('Bennett Q? E'))
    expect(shapes('Bennett E/QE')).toEqual(shapes('Bennett Q? E'))
    expect(shapes('Bennett E/EQ')).toEqual(shapes('Bennett E Q?'))
    for (const t of [
      'EQ/EN4',
      'E!/N2',
      'EQ?/N2',
      'tEQ/E',
      '2Q?/N2',
      'Q?/(N2 CA)',
    ])
      expect(parse(`Bennett ${t}`).warnings).toEqual([])
  })
  it('RP-05: what "/" cannot give is said, and played as its first', () => {
    const parsed = parse('Bennett EN1Q/EN2')
    expect(parsed.warnings[0]).toContain('one Skill or Burst a fallback')
    expect(texts('Bennett EN1Q/EN2')).toEqual(['E', 'N1', 'Q'])
    // ("N2/N3": the first, the rest a note, as always)
    expect(texts('Bennett N2/N3')).toEqual(['N2'])
    expect(parse('Bennett N2/N3').warnings).toEqual([])
  })
  it('RP-12: a repeated ternary or group repeats all of it', () => {
    expect(played(parse('Bennett 2[Q? N1 : N2]'))).toEqual(['Q?', 'N1', 'N2'])
    expect(played(parse('Bennett 2[Q N1]?/[N2]'))).toEqual(['Q?', 'N1', 'N2'])
    expect(parse('Bennett 2[Q? N1 : N2] 2[Q N1]?/[N2]').warnings).toEqual([])
    // (a repeat's own brackets only repeat)
    expect(played(parse('Bennett 2[Q? N1]'))).toEqual(['Q?', 'N1', 'N1'])
    // (nothing glued after a repeat joins its last action)
    for (const t of ['2[N1]2', '2[W1]f']) {
      expect(texts(`Bennett ${t}`)).not.toContain('N12')
      expect(texts(`Bennett ${t}`)).not.toContain('W1f')
      expect(parse(`Bennett ${t}`).warnings).toHaveLength(1)
    }
  })
  it('RP-13: a fallback in parentheses takes all of it', () => {
    expect(played(parse('Bennett Q (Q / N2 CA)'))).toEqual(['Q', 'N2', 'CA'])
    expect(played(parse('Bennett (Q / N2 CA)'))).toEqual(['Q'])
    // (glued: up to the next space; CA after it is its own)
    expect(played(parse('Bennett Q Q?/N2 CA'))).toEqual(['Q', 'N2', 'CA'])
    expect(played(parse('Bennett Q?/N2 CA'))).toEqual(['Q', 'CA'])
  })
  it('RP-15: slashes with nothing before or after are said once', () => {
    for (const t of [
      '/banana',
      '///',
      'Q?/',
      '[Q N1]?/',
      '[Q N1]?/[N2]/[N3]',
      'Q?/banana',
      'E /',
    ])
      expect(parse(`Bennett ${t}`).warnings).toHaveLength(1)
    expect(texts('Bennett [Q N1]?/[N2]/[N3]').length).toBe(2)
  })
  it('RP-17: a cancelled Charged Attack needs a dash or jump after it, in fallbacks too', () => {
    const arle = team('Arlecchino')
    for (const t of [
      'Q [Q N1]?/[CA[cancel]]',
      'Q?/CA[cancel]',
      '[Q? N1 : CA[cancel]]',
      'CA[cancel] D?',
    ]) {
      const parsed = parse(`Arlecchino ${t}`, arle)
      expect(
        parsed.warnings.some((w) => w.includes('a dash or jump cancels it'))
      ).toBe(true)
      const all = (list: RotationAction[]): RotationAction[] =>
        list.flatMap((a) => [a, ...all(a.otherwise ?? [])])
      expect(all(parsed.steps[0].actions).some((a) => a.cancel)).toBe(false)
    }
    expect(
      parse('Arlecchino CA[cancel] D [Q N1]?/[CA[cancel] J]', arle).warnings
    ).toEqual([])
  })
  it('RP-18: a ternary leads with any optional Skill, Burst or dash', () => {
    const beidou = team('Beidou')
    expect(shapes('Beidou [hE[stacks=1]? N1 : N2]', beidou)).toEqual(
      shapes('Beidou [hE[stacks=1] N1]?/[N2]', beidou)
    )
    for (const [t, members] of [
      ['Beidou [hE[stacks=1]? N1 : N2]', beidou],
      ['Fischl [E[recast]? N1 : N2]', team('Fischl')],
      ['Bennett [Q[movement=4]? N1 : N2]', names],
      ['Bennett [E! N1 : N2]', names],
      ['Bennett [Q?N1 : N2]', names],
      ['Wanderer [D? N1 : CA]', team('Wanderer')],
      ['Wanderer [D N1]?/[CA]', team('Wanderer')],
      ['Bennett [Q? N1 : N2]?', names],
    ] as const) {
      const parsed = parse(t, members)
      expect(parsed.warnings).toEqual([])
      expect(parsed.steps[0].actions[0].group).toBeDefined()
      expect(parsed.steps[0].actions[0].otherwise).toHaveLength(1)
    }
    // ("?" is what makes it one)
    expect(parse('Bennett [Q N1 : N2]').warnings[0]).toContain(
      'written with "?"'
    )
  })
  it('RP-26: parsing is deterministic, group ids per rotation', () => {
    const text = 'Bennett [Q N1]?/[N2] -> Xiangling [E? N1 : N2] [Q N1]?'
    expect(JSON.stringify(parse(text))).toBe(JSON.stringify(parse(text)))
    const ids = actions(text).flatMap((a) =>
      a.group === undefined ? [] : [a.group]
    )
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('words, notes and characters', () => {
  it('RP-10: separators inside notes and brackets do not split steps', () => {
    for (const note of [
      '(wait, then swap)',
      '(Q > N3)',
      '(E -> Q)',
      '(tap - hold)',
      '(a; b)',
      '(line1\nline2)',
    ]) {
      const parsed = parse(`Bennett E ${note} -> Xiangling Q`)
      expect(parsed.warnings).toEqual([])
      expect(parsed.steps.map((s) => s.actions.map((a) => a.text))).toEqual([
        ['E'],
        ['Q'],
      ])
    }
    // (an unclosed one does not hide the steps after it)
    expect(parse('Bennett E (note -> Xiangling Q').steps).toHaveLength(2)
  })
  it('RP-11: spaced frame waits and walks', () => {
    expect(actions('Bennett W 15f')[0]).toMatchObject({
      kind: 'wait',
      count: 15 / 60,
    })
    expect(actions('Bennett W 90f')[0]).toMatchObject({
      kind: 'wait',
      count: 1.5,
    })
    expect(actions('Bennett WK 11f')[0]).toMatchObject({
      kind: 'wait',
      walk: true,
      count: 11 / 60,
    })
    for (const t of ['W 15f', 'W 90f', 'WK 11f', 'WK 25f', 'W 1.5', 'N 3'])
      expect(parse(`Bennett ${t}`).warnings).toEqual([])
  })
  it('RP-19: a stray sign is left out alone, an unknown word whole', () => {
    expect(texts('Bennett E+Q')).toEqual(['E', 'Q'])
    expect(texts('Bennett E+N3+CA')).toEqual(['E', 'N3', 'CA'])
    expect(texts('Bennett E-Q E.Q')).toEqual(['E', 'Q', 'E', 'Q'])
    for (const word of ['delay', 'cancel', 'dash', 'jump', 'W1e5', 'Qx']) {
      expect(texts(`Bennett ${word}`)).toEqual([])
      expect(parse(`Bennett ${word}`).warnings).toEqual([
        `Bennett: "${word}" is not an action (skipped)`,
      ])
    }
    expect(texts('Danica entryE', team('Danica'))).toEqual([])
    expect(parse('Bennett E !!! Q').warnings).toEqual([
      'Bennett: "!!!" is not an action (skipped)',
    ])
  })
  it('RP-20: settings in any order, checked, and OUT glued or spaced', () => {
    const xiao = team('Xiao')
    expect(parse('Xiao HP[collision=.]', xiao).warnings).toHaveLength(1)
    expect(parse('Xiao HP[collision=5]', xiao).warnings[0]).toContain('0 to 1')
    expect(actions('Xiao HP[collision=0.5]', xiao)[0].collision).toBe(0.5)
    const mavuika = team('Mavuika')
    expect(
      parse('Mavuika C3F[weakspot] C3[beams=2]', mavuika).warnings
    ).toHaveLength(2)
    const mizuki = team('YumemizukiMizuki')
    expect(texts('YumemizukiMizuki OUT0.8E', mizuki)).toEqual(['OUT0.8', 'E'])
    expect(actions('YumemizukiMizuki OUT 0.8', mizuki)[0]).toMatchObject({
      outOfRange: true,
      count: 0.8,
    })
    expect(
      actions('Sandrone CA[movement=4][beams=2]', team('Sandrone'))[0]
    ).toMatchObject({ beams: 2, movement: 4 })
    expect(
      actions('Beidou hE[movement=4][stacks=1]', team('Beidou'))[0]
    ).toMatchObject({ stacks: 1, movement: 4 })
    expect(actions('Beidou hE?[stacks=1]', team('Beidou'))[0]).toMatchObject({
      stacks: 1,
      optional: true,
    })
    expect(actions('Fischl E?[recast]', team('Fischl'))[0]).toMatchObject({
      recast: true,
      optional: true,
    })
    expect(actions('Beidou hE[stacks=1]!', team('Beidou'))[0]).toMatchObject({
      stacks: 1,
      assumeReset: true,
    })
    expect(actions('Bennett E[movement=4]!')[0]).toMatchObject({
      movement: 4,
      assumeReset: true,
    })
    for (const [t, members] of [
      ['Sandrone CA[movement=4][beams=2]', team('Sandrone')],
      ['Beidou hE?[stacks=1] hE[stacks=1]!', team('Beidou')],
      ['Fischl E?[recast] E[recast]!', team('Fischl')],
    ] as const)
      expect(parse(t, members).warnings).toEqual([])
    expect(parse('Bennett N0[movement=4]').warnings).toHaveLength(1)
  })
  it('RP-25: KQM and player spellings', () => {
    expect(shapes('Bennett 2x[N1 CA] 2×[N1 CA]')).toEqual(
      shapes('Bennett 2[N1 CA] 2[N1 CA]')
    )
    expect(actions('Bennett N3–4')[0]).toMatchObject({ count: 2, from: 3 })
    expect(actions('Bennett N3-N4')[0]).toMatchObject({ count: 2, from: 3 })
    for (const t of [
      'Bennett E --> Xiangling Q',
      'Bennett E ==> Xiangling Q',
      'Bennett E ⇒ Xiangling Q',
    ]) {
      expect(parse(t).warnings).toEqual([])
      expect(parse(t).steps).toHaveLength(2)
    }
    expect(parse('Bennett E (outer (inner)) Q').warnings).toEqual([])
    expect(parse('(setup) Bennett E Q').warnings).toEqual([])
    expect(texts('(setup) Bennett E Q')).toEqual(['E', 'Q'])
  })
  it('RP-29: invisible spaces and full-width characters', () => {
    expect(texts('Bennett E\u200BQ')).toEqual(['E', 'Q'])
    expect(parse('Bennett E （note） Q').warnings).toEqual([])
    expect(texts('Bennett ２[N1 E]')).toEqual(['N1', 'E', 'N1', 'E'])
    expect(texts('Bennett Ｅ Ｑ')).toEqual(['E', 'Q'])
    // (the writer's colours sit where the text has them)
    const text = 'Bennett Ｅ\u200BＱ\u3000N2'
    for (const s of rotationSpans(text, names))
      expect(s.to).toBeLessThanOrEqual(text.length)
  })
  it('RP-30: gcsim flags off with =0', () => {
    expect(
      actions('Arlecchino CA[early_cancel=0]', team('Arlecchino'))[0].cancel
    ).toBeUndefined()
    expect(
      actions('Arlecchino CA[weakspot=0]', team('Arlecchino'))[0].weakspot
    ).toBeUndefined()
    expect(
      actions('Fischl E[recast=0]', team('Fischl'))[0].recast
    ).toBeUndefined()
    for (const t of [
      'Arlecchino CA[early_cancel=0] CA[weakspot=0] CA[early_cancel=1] D',
    ])
      expect(parse(t, team('Arlecchino')).warnings).toEqual([])
    expect(
      parse('Fischl E[recast=0] E[recast=1]', team('Fischl')).warnings
    ).toEqual([])
  })
})

describe('members', () => {
  it('RP-09: two letters and an action are not a name', () => {
    for (const [text, key] of [
      ['Ya E Q', 'YaeMiko'],
      ['Qi Q', 'Qiqi'],
      ['Ke Q E', 'Keqing'],
      ['Su C E', 'Sucrose'],
      ['Ka E Q', 'Kaeya'],
      ['Kl E Q', 'Klee'],
      ['No E Q', 'Noelle'],
    ] as const) {
      const parsed = parse(text, team(key, 'Bennett'))
      expect(parsed.steps).toEqual([])
      expect(parsed.loopsTo).toBeUndefined()
      expect(parsed.warnings[0]).toContain('no team member')
    }
    // (names of several words, word for word, and their starts)
    const kazuha = [
      { characterKey: 'KaedeharaKazuha' as const, name: 'Kaedehara Kazuha' },
    ]
    expect(texts('Kaedehara Kazuha E Q', kazuha)).toEqual(['E', 'Q'])
    expect(texts('Kaedehara Kaz E Q', kazuha)).toEqual(['E', 'Q'])
    expect(texts('Yae Miko E Q', team('YaeMiko'))).toEqual(['E', 'Q'])
    expect(texts('Hu Tao E Q', team('HuTao'))).toEqual(['E', 'Q'])
    expect(texts('Yae E Q', team('YaeMiko'))).toEqual(['E', 'Q'])
  })
  it('RP-16: signs before a name are not part of it', () => {
    for (const sign of ['!!!', '@#$', '+', '/']) {
      const spans = rotationSpans(`Bennett E ${sign} Xiangling Q`, names)
      expect(
        spans.some(
          (s) =>
            s.kind === 'member' &&
            s.characterKey === 'Xiangling' &&
            s.to - s.from === 9
        )
      ).toBe(true)
      expect(spans.filter((s) => s.kind === 'member')).toHaveLength(2)
    }
    expect(
      parse('!!! Bennett E Q').steps[0].actions.map((a) => a.text)
    ).toEqual(['E', 'Q'])
  })
  it('RP-24: nickname starts, Traveler, members listed twice', () => {
    expect(parse('tsar E', team('Anastasya')).steps).toHaveLength(1)
    expect(parse('kazu E', team('KaedeharaKazuha')).steps).toHaveLength(1)
    expect(parse('mik E', team('YaeMiko')).steps).toHaveLength(1)
    const traveler = [{ characterKey: 'TravelerPyro' as const, name: 'Lumine' }]
    expect(
      parse('Bennett E Traveler E Q', [...names, ...traveler]).steps
    ).toHaveLength(2)
    expect(parse('Bennett E Q', [...names, ...names]).steps).toHaveLength(1)
  })
  it('RP-22: a step whose words are all left out is neither a swap nor the loop back', () => {
    const trailing = parse('Bennett E -> Xiangling banana')
    expect(trailing.loopsTo).toBeUndefined()
    expect(trailing.steps).toHaveLength(1)
    const middle = parse('Bennett banana -> Xiangling E')
    expect(middle.steps.map((s) => s.characterKey)).toEqual(['Xiangling'])
    expect(parse('Bennett E -> Bennett -> Nobody').loopsTo).toBe('Bennett')
    // (a name alone mid-rotation still swaps in; notes alone still loop back)
    expect(actions('Bennett E -> Xiangling -> Bennett Q')[1].kind).toBe('swap')
    expect(parse('Bennett E -> Xiangling Q -> Bennett (loop)').loopsTo).toBe(
      'Bennett'
    )
  })
  it('RP-21: member swaps measure steps by their actions', () => {
    const sk = team('Sandrone', 'Odette')
    const swap = [
      {
        from: 'Sandrone' as const,
        name: 'Varesa',
        part: 'E Q P',
        longest: true,
      },
    ]
    for (const text of [
      'Sandrone E (a very long note about timing and aura and particles) -> Odette E -> Sandrone Q 3[N2CA] -> Sandrone',
      'Sandrone E Q N1 -> Odette E -> Sandrone EN1EN4EN4QEN2E -> Sandrone',
      'Sandrone E Q N1 -> Odette E -> Sandrone 3(N2 CA) -> Sandrone',
    ])
      expect(swapRotationMembers(text, sk, swap)).toBe(
        'Odette E -> Varesa E Q P -> Odette'
      )
    expect(
      swapRotationMembers(
        'Odette E -> Mitya -> Sandrone Q -> Odette',
        team('Odette', 'Mitya', 'Sandrone'),
        [{ from: 'Mitya', name: 'Bennett', part: 'E Q' }]
      )
    ).toBe('Odette E -> Bennett E Q -> Sandrone Q -> Odette')
    expect(
      swapRotationMembers(
        'Odette E -> Mitya E -> Odette (loop)',
        team('Odette', 'Mitya'),
        [{ from: 'Odette', name: 'Kazuha', part: 'hE Q' }]
      )
    ).toBe('Kazuha hE Q -> Mitya E -> Kazuha')
    expect(
      swapRotationMembers('Nobody E Q -> Odette E -> Odette', team('Odette'), [
        { from: 'Odette', name: 'Kazuha', part: 'hE Q' },
      ])
    ).toBe('Nobody E Q -> Kazuha hE Q -> Kazuha')
  })
})

describe('the readers that share the parse', () => {
  it('RP-07: every-Nth copies drop a skipped Burst group, and follow fallback Bursts', () => {
    const group = everyNthBursts(parse('Bennett [Q E N1]? -> Xiangling N1'), {
      Bennett: 2,
    })!
    expect(group.rotation.steps.map((s) => s.characterKey)).toEqual([
      'Bennett',
      'Xiangling',
      'Xiangling',
    ])
    expect(group.rotation.omittedOptionalBursts).toEqual({ Bennett: 1 })
    const fallback = parse('Bennett E E?/Q -> Xiangling N1')
    expect(burstCycle(fallback, { Bennett: 2 })).toBe(2)
    const copies = everyNthBursts(fallback, { Bennett: 2 })!
    expect(copies.rotation.steps[2].actions[1].otherwise?.[0].onlyShort).toBe(
      true
    )
    expect(
      copies.rotation.steps[0].actions[1].otherwise?.[0].onlyShort
    ).toBeUndefined()
  })
  it('RP-14: the writer colours what the parser reads', () => {
    const members = [...names, ...team('Sandrone')]
    const kinds = (text: string) =>
      rotationSpans(text, members).map(
        (s) => `${s.kind}:${text.slice(s.from, s.to)}`
      )
    for (const text of [
      'Bennett [Q N1]? / [N2 N3]',
      'Bennett [Q N1] ?',
      'Bennett 2[N3[movement=4] E]',
      'Bennett 2[[Q N1]?/[N2 N3]]',
      'Bennett 2 [N1 E]',
      'Bennett W 1.5',
      'Bennett N 3',
      'Sandrone CA[beams = 2]',
      'Bennett N3[movement = 4]',
    ]) {
      expect(parse(text, members).warnings).toEqual([])
      expect(kinds(text).filter((k) => k.startsWith('unknown'))).toEqual([])
    }
    expect(kinds('Bennett (Q/N2)bad')).toEqual([
      'member:Bennett',
      'action:(Q/N2)',
      'unknown:bad',
    ])
    expect(
      kinds('Bennett E (unclosed note').filter((k) => k.startsWith('unknown'))
        .length
    ).toBeGreaterThan(0)
    expect(kinds('Bennett (outer (inner)) E')).toEqual([
      'member:Bennett',
      'note:(outer',
      'note:(inner))',
      'action:E',
    ])
    expect(kinds('Bennett WK WK11f')).toEqual([
      'member:Bennett',
      'wait:WK',
      'wait:WK11f',
    ])
    expect(kinds('Bennett N2 / N3')).toEqual([
      'member:Bennett',
      'action:N2',
      'note:/',
      'note:N3',
    ])
    expect(kinds('Bennett /garbage')).toEqual([
      'member:Bennett',
      'unknown:/garbage',
    ])
  })
  it('RP-23: words are whole actions and groups, glued actions apart', () => {
    const words = (text: string, members = names) =>
      rotationWords(text, members)[0].words
    expect(words('Bennett [Q N1]? / [N2 N3]')).toEqual(['[Q N1]?/[N2 N3]'])
    expect(words('Bennett [Q N1] ?')).toEqual(['[Q N1]?'])
    expect(words('Bennett Q? / N2')).toEqual(['Q?/N2'])
    expect(words('Bennett 2 [N1 E]')).toEqual(['2[N1 E]'])
    expect(words('Fischl E[recast]Q', team('Fischl'))).toEqual([
      'E[recast]',
      'Q',
    ])
    expect(words('Beidou hE[stacks=1]Q', team('Beidou'))).toEqual([
      'hE[stacks=1]',
      'Q',
    ])
    expect(words('Bennett Q[movement=4]E')).toEqual(['Q[movement=4]', 'E'])
  })
  it('RP-27: the readout shows actions as written without notes; a lead keeps its "!"', () => {
    expect(
      writtenStepTexts('Bennett E (wait for aura) -> Xiangling Q', names)
    ).toEqual(['E', 'Q'])
    expect(writtenStepTexts('Bennett [Q N1]? / [N2 N3]', names)).toEqual([
      '[Q N1]?/[N2 N3]',
    ])
    expect(playedText(parse('Bennett [E! N1]?').steps[0].actions[0])).toBe('E!')
    expect(playedText(parse('Bennett [Q N1]?').steps[0].actions[0])).toBe('Q?')
    expect(playedText(parse('Bennett Q/N3').steps[0].actions[0])).toBe('Q')
  })
})

/** Rotations of every form, for the properties below */
const CORPUS = [
  'Bennett E Q N1 -> Xiangling N1 Q N1 E D -> Bennett',
  'Bennett E 2[N4E] [Q? N1 : N4] E N4E -> Xiangling E Q?',
  'Bennett tE/Q -> Xiangling QE -> Bennett [Q EEE]?/[N3 N3 N3]',
  'Bennett 4N5CD 2x(N1 CA) (Q / N3C)E 2 (N1CE) (hold position)',
  'Bennett E [Q [E N1]?/[N2]]?/[N3] -> Xiangling [E? Q/N3 : N2]',
  'Bennett EQ/EN4 E!/N2 N1Q?/N2 2Q?/N2 QE/E E/QE -> Xiangling E/EQ',
  'Bennett W1.5 W 15f WK WK11f N3-4 N3–4 HP[collision=0.5] J -> Xiangling swap',
  'Bennett E+Q delay N0 [N1 : N2] /x ) ] : ? Xx -> Nobody E -> Bennett',
  'Bennett 2[Q? N1 : N2] 3[[Q N1]?/[N2 N3]] [Q? N1 : N2]? -> Xiangling (wait, then swap) E',
  'Bennett Ｅ\u200BＱ\u3000N2，Xiangling （note） ２[N1 E]',
  'Bennett 20[20[20[N1]]] W999 [[[[[[[[[[[[[[Q]?]?]?]?]?]?]?]?]?]?]?]?]?]? (((((E',
  'Bennett E (note -> Xiangling Q --> Bennett ==> Xiangling ⇒ Bennett',
]

describe('properties over a corpus', () => {
  it('never throws; spans in order, in bounds, apart, and unknown exactly where skipped', () => {
    for (const text of CORPUS) {
      expect(() => parse(text)).not.toThrow()
      const spans = rotationSpans(text, names)
      let at = 0
      for (const s of spans) {
        expect(s.from).toBeGreaterThanOrEqual(at)
        expect(s.to).toBeGreaterThan(s.from)
        expect(s.to).toBeLessThanOrEqual(text.length)
        at = s.to
      }
    }
    // (in a step naming its member: an unknown piece for each skipped problem, no other)
    for (const rest of [
      'E+Q delay N0',
      '/x ) ] : ? Xx',
      '(Q/N2)bad E (unclosed',
      'N2/N3 [N1 : N2] W.',
    ]) {
      const syntax = stepSyntax(rest, 'Bennett')
      const errors = syntax.nodes.filter((n) => n.type === 'error').length
      expect(errors).toBe(syntax.problems.filter((p) => p.skipped).length)
      const unknown = rotationSpans(`Bennett ${rest}`, names).filter(
        (s) => s.kind === 'unknown'
      ).length
      expect(unknown).toBe(errors)
    }
  })
  it('random text never throws and keeps spans in bounds', () => {
    const pieces = [
      'E',
      'Q',
      '?',
      '!',
      '/',
      '[',
      ']',
      '(',
      ')',
      ':',
      ' ',
      'N',
      '3',
      '2',
      'x',
      '->',
      'W',
      'f',
      'CA',
      'Bennett',
      'Xiangling',
      '\u200B',
      'Ｅ',
      '=',
      'movement',
      ',',
    ]
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
    for (let k = 0; k < 2000; k++) {
      const text = Array.from(
        { length: 1 + (next() % 30) },
        () => pieces[next() % pieces.length]
      ).join('')
      expect(() => parse(`Bennett ${text}`)).not.toThrow()
      const spans = rotationSpans(`Bennett ${text}`, names)
      for (const s of spans) expect(s.to).toBeLessThanOrEqual(text.length + 8)
      expect(() => rotationWords(`Bennett ${text}`, names)).not.toThrow()
      expect(() => writtenStepTexts(`Bennett ${text}`, names)).not.toThrow()
    }
  })
  it("a rotation's words, written back, play the same", () => {
    for (const text of CORPUS) {
      const back = wordsRotationText(rotationWords(text, names))
      const strip = (t: string) =>
        parse(t)
          .steps.filter((s) => s.actions.some((a) => a.kind !== 'swap'))
          .map((s) => s.actions.map(shape))
      if (parse(text).warnings.length) continue
      expect(strip(back)).toEqual(strip(text))
    }
    // (and the forms the words rewrite)
    for (const t of [
      '[Q N1]? / [N2 N3]',
      '(Q / N2 CA)',
      '2[Q N1]?/[N2]',
      'EQ/EN4',
      '4N5CD',
      '[Q? N1 : N2]',
      'Q?/(N2 CA)',
    ])
      expect(
        shapes(wordsRotationText(rotationWords(`Bennett ${t}`, names)))
      ).toEqual(shapes(`Bennett ${t}`))
  })
  it('the readout lines up with the parsed steps', () => {
    for (const text of CORPUS)
      expect(writtenStepTexts(text, names)).toHaveLength(
        parse(text).steps.length
      )
  })
})
