/**
 * The rotation parser audit's findings, by id (RP-01 to RP-62): every nested, glued, repeated and
 * malformed form the audit found, read, played and read back as decided.
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { burstCycle, everyNthBursts } from '../../everyNth'
import type {
  ParsedRotation,
  RotationAction,
  RotationMember,
} from '../../parse'
import {
  memberSteps,
  parseRotation,
  playedText,
  stepHead,
  swapRotationMembers,
  writtenStepTexts,
} from '../../parse'
import { rotationSpans } from '../../rotationSpans'
import { MOST_STEP_ACTIONS, stepSyntax } from '../../rotationSyntax'
import { rotationWords, wordsRotationText } from '../../rotationWords'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'

/**
 * The rotation parser read one way everywhere (`stepSyntax`): the play, the writer's colours, a
 * rotation search's words, the readout and member swaps. Cases from a deep audit of the parser
 * (2026-12-10, RP-01 to RP-30), each pinned, and properties over a corpus of rotations: nothing
 * throws, spans stay in order and in bounds, a piece is marked unknown exactly when it is skipped,
 * parsing is deterministic, and the words read back play the same.
 */
describe('RP-01 to RP-30', () => {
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
    parse(text, members).steps.map((s) => [
      s.characterKey,
      s.actions.map(shape),
    ])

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
        expect(
          parsed.warnings.filter((w) => w.includes('at most'))
        ).toHaveLength(1)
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
      expect(parse('Xiao HP[collision=5]', xiao).warnings[0]).toContain(
        '0 to 1'
      )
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
    it("CA[ground] is Ganyu's only, =0 off", () => {
      const ganyu = team('Ganyu')
      expect(actions('Ganyu CA[ground]', ganyu)[0].ground).toBe(true)
      expect(actions('Ganyu C[ground]', ganyu)[0].ground).toBe(true)
      expect(actions('Ganyu CA[ ground = 1 ]', ganyu)[0].ground).toBe(true)
      expect(actions('Ganyu CA[ground=0]', ganyu)[0].ground).toBeUndefined()
      expect(parse('Ganyu CA[ground] C[ground=0]', ganyu).warnings).toEqual([])
      expect(
        actions('Fischl CA[ground]', team('Fischl'))[0].ground
      ).toBeUndefined()
      expect(
        parse('Fischl CA[ground]', team('Fischl')).warnings.join()
      ).toMatch(/only Ganyu/)
      for (const text of ['Ganyu N1[ground]', 'Ganyu CA[ground=2]']) {
        expect(actions(text, ganyu)[0].ground).toBeUndefined()
        expect(parse(text, ganyu).warnings.join()).toMatch(
          /not one of its settings/
        )
      }
    })
    it('CA[ground] in a repeat, a group and a fallback', () => {
      const ganyu = team('Ganyu')
      const grounds = (text: string) =>
        actions(text, ganyu).map((a) => [
          a.kind,
          !!a.ground,
          a.otherwise?.map((o) => !!o.ground),
        ])
      expect(grounds('Ganyu 3[CA[ground]]')).toEqual(
        Array(3).fill(['charged', true, undefined])
      )
      expect(grounds('Ganyu 2[CA[ground] CA]').map((a) => a[1])).toEqual([
        true,
        false,
        true,
        false,
      ])
      expect(grounds('Ganyu Q?/CA[ground]')).toEqual([['burst', false, [true]]])
      for (const text of ['Ganyu 3[CA[ground]]', 'Ganyu Q?/CA[ground]'])
        expect(parse(text, ganyu).warnings).toEqual([])
    })
    it('CA[ground] with [weakspot], either order: no weak point (said)', () => {
      const ganyu = team('Ganyu')
      for (const text of [
        'Ganyu CA[ground][weakspot]',
        'Ganyu CA[weakspot][ground]',
      ]) {
        const [action] = actions(text, ganyu)
        expect([action.ground, action.weakspot]).toEqual([true, undefined])
        expect(parse(text, ganyu).warnings.join()).toMatch(/no weak point/)
      }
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
      const traveler = [
        { characterKey: 'TravelerPyro' as const, name: 'Lumine' },
      ]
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
      expect(actions('Bennett E -> Xiangling -> Bennett Q')[1].kind).toBe(
        'swap'
      )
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
        swapRotationMembers(
          'Nobody E Q -> Odette E -> Odette',
          team('Odette'),
          [{ from: 'Odette', name: 'Kazuha', part: 'hE Q' }]
        )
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
      expect(playedText(parse('Bennett [E! N1]?').steps[0].actions[0])).toBe(
        'E!'
      )
      expect(playedText(parse('Bennett [Q N1]?').steps[0].actions[0])).toBe(
        'Q?'
      )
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
})

/**
 * The parser audit's second round (2026-12-10, RP-31 to RP-49): the rewritten parser's own holes
 * and the player's, each pinned. With `rotationParserAudit.test.ts` (the first round).
 */
describe('RP-31 to RP-49', () => {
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
        expect(parse(`Bennett E ${t}`).warnings[0]).toContain(
          'is not an action'
        )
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
        expect(
          actions(`Bennett ${t}`)[0].otherwise?.map((a) => a.text)
        ).toEqual(fallback)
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
      expect(actions('YumemizukiMizuki OUT9999999999999999f', mizuki)).toEqual(
        []
      )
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
      expect(played('Bennett Q E [Q N1]?/[E N2]?/[N3]')).toEqual([
        'Q',
        'E',
        'N3',
      ])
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
        {
          characterKey: 'TravelerPyroF' as CharacterKey,
          name: 'Lumine (Pyro)',
        },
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
      expect(parse('Bennett E Tao E', [...names, ...hutao]).steps).toHaveLength(
        2
      )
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
      const loop = run(
        parse('Bennett Q?/N2 -> Xiangling Q W11 E -> Xiangling'),
        {
          repeats: 2,
        }
      )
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
        for (const a of all(actions(`Bennett ${t}`)))
          expect(a.text).toBeTruthy()
    })
  })
})

/**
 * The parser audit's third round (2026-12-10, RP-50 to RP-62, the parser's and the player's
 * share): each pinned. With `rotationParserAudit.test.ts` and `rotationParserRound2.test.ts`.
 */
describe('RP-50 to RP-62', () => {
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
        parse(`Bennett ${'2['.repeat(40)}N1${']'.repeat(40)}`).warnings.join(
          ' '
        )
      ).toContain('too many brackets')
      // (a Burst with fallbacks inside fallbacks: no longer quadratic)
      const t = performance.now()
      parse(`Bennett ${'Q/('.repeat(200)}N1${')'.repeat(200)}`)
      expect(performance.now() - t).toBeLessThan(200)
      // (as deep as a player writes: played)
      expect(
        actions(`Bennett ${'2['.repeat(7)}N1${']'.repeat(7)}`)
      ).toHaveLength(128)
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
      const noteBefore = (written: string, name: string) =>
        `${name}: "${written}" is before the name: a step's actions go after it (left out)`
      for (const [text, said] of [
        ['(Q/typo) Ben E', noteBefore('(Q/typo)', 'Ben')],
        ['(Q/N2) Ben E', noteBefore('(Q/N2)', 'Ben')],
        ['(Q/N2) Bennett E', noteBefore('(Q/N2)', 'Bennett')],
        ['Xiangling Q -> (Q/N2) Bennett E', noteBefore('(Q/N2)', 'Bennett')],
      ] as const) {
        const parsed = parse(text)
        expect(parsed.steps.at(-1)?.actions.map((a) => a.text)).toEqual(['E'])
        expect(parsed.warnings).toEqual([said])
        const at = text.indexOf('(')
        expect(
          rotationSpans(text, names).find((s) => s.from === at)?.kind
        ).toBe('unknown')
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
      expect(shapes('Bennett [Q N1]?/[N2]')).toEqual([
        'burst?/normal',
        'normal',
      ])
      expect(shapes('Bennett [Q N1] ? / [N2]')).toEqual([
        'burst?/normal',
        'normal',
      ])
      const glued = 'Mizuki Q/N2 (note), Fischl E?/[Q N1]?/[N2]E?/QE(note [)CA'
      const members = team('YumemizukiMizuki', 'Fischl')
      const shown = writtenStepTexts(glued, members)
      expect(
        parseRotation(`Mizuki ${shown[0]}, Fischl ${shown[1]}`, members)
          .warnings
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
      expect(
        one('Arlecchino CA[cancel=0][cancel] D', 'Arlecchino').cancel
      ).toBe(true)
      expect(one('Fischl E[recast=1][recast=0]', 'Fischl').recast).toBe(
        undefined
      )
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
        expect(actions(`Bennett [Q ${note} N1]?`)[0].text).toBe(
          `[Q ${note} N1]?`
        )
    })
    it('RP-62: a cancelled Charged Attack with no dash after it is painted as left out', () => {
      const arle = team('Arlecchino')
      const spans = rotationSpans('Arlecchino CA[cancel]', arle)
      expect(spans.find((s) => s.from === 11)?.kind).toBe('unknown')
      expect(
        rotationSpans('Arlecchino CA[cancel] D', arle).find(
          (s) => s.from === 11
        )?.kind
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
        sim.actions
          .filter((a) => a.characterKey === 'Varesa')
          .map((a) => a.text)
      ).toEqual(['Q'])
      expect(sim.swaps?.filter((s) => s.to === 'Varesa')).toHaveLength(1)
    })
  })
})
