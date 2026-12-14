/**
 * Blocks of whole steps, "{Xiangling Q? -> Bennett E | Bennett N1}": gcsim's `if .x.burst.ready {
 * … } else { … }` across members, decided before any swap by the first "?" Skill or Burst, wherever
 * it is in the block ("{Fischl N1 E? | Fischl N2 Q}": gcsim's "fischl attack:1, skill")
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { Cooldowns } from '../../cooldowns'
import {
  memberSteps,
  parseRotation,
  swapRotationMembers,
  writtenStepTexts,
} from '../../parse'
import { namedCharacters } from '../../rotationOutsiders'
import { rotationSpans } from '../../rotationSpans'
import { names, play } from '../kit'

const team: CharacterKey[] = ['HuTao', 'Yelan', 'Mona', 'Fischl']
const played = (sim: ReturnType<typeof play>, who: CharacterKey) =>
  sim.actions.filter((a) => a.characterKey === who).map((a) => a.text)

describe('blocks', () => {
  it('read as steps of their members, each action tagged with the block and its part', () => {
    const members = names(['Xiangling', 'Bennett', 'HuTao'])
    const text =
      'Xiangling E -> {Xiangling Q? -> Bennett E | Bennett N1} -> HuTao E'
    const { steps, warnings } = parseRotation(text, members)
    expect(warnings).toEqual([])
    expect(steps.map((s) => s.characterKey)).toEqual([
      'Xiangling',
      'Xiangling',
      'Bennett',
      'Bennett',
      'HuTao',
    ])
    const [, q, e, n1, last] = steps.map((s) => s.actions[0])
    expect(q.blockLead).toBe(q.blocks?.[0].id)
    expect([q, e, n1, last].map((a) => a.blocks?.[0]?.branch)).toEqual([
      'then',
      'then',
      'else',
      undefined,
    ])
    expect(writtenStepTexts(text, members)).toEqual(['E', 'Q?', 'E', 'N1', 'E'])
  })

  it('coloured as their steps: members and actions inside, braces and "|" as separators', () => {
    const members = names(['Xiangling', 'Bennett'])
    const text = 'Bennett E -> {Xiangling Q? -> Bennett E | Bennett N1}'
    const spans = rotationSpans(text, members)
    const kinds = (kind: string) =>
      spans
        .filter((sp) => sp.kind === kind)
        .map((sp) => text.slice(sp.from, sp.to))
    expect(kinds('member')).toEqual([
      'Bennett',
      'Xiangling',
      'Bennett',
      'Bennett',
    ])
    expect(kinds('separator')).toEqual(['->', '{', '->', '|', '}'])
    expect(kinds('unknown')).toEqual([])
  })

  it('a condition coloured as one, its steps as steps: nothing unknown', () => {
    const members = names(['Xiangling', 'Bennett'])
    const text =
      '{if .element.t0.pyro: Xiangling E | Bennett N1} -> {while f() < 600: Bennett N1}'
    const spans = rotationSpans(text, members)
    const kinds = (kind: string) =>
      spans
        .filter((sp) => sp.kind === kind)
        .map((sp) => text.slice(sp.from, sp.to))
    expect(kinds('condition')).toEqual([
      'if .element.t0.pyro:',
      'while f() < 600:',
    ])
    expect(kinds('member')).toEqual(['Xiangling', 'Bennett', 'Bennett'])
    expect(kinds('unknown')).toEqual([])
  })

  it('without a "?" Skill or Burst: said, and played as written without its "|" part', () => {
    const members = names(['Xiangling', 'Bennett'])
    const { steps, warnings } = parseRotation(
      '{Xiangling Q -> Bennett E | Bennett N1}',
      members
    )
    expect(steps.map((s) => s.actions[0].text)).toEqual(['Q', 'E'])
    expect(warnings[0]).toMatch(/a block is decided by a Skill or Burst/)
  })

  it('a gate after an attack: "{Fischl N1 E? | Fischl N2 Q}" alternates as gcsim\'s ready check', () => {
    const sim = play(
      'Yelan E Q -> {Fischl N1 E? | Fischl N2 Q} -> Mona E Q N1 -> HuTao E 3[N2 WK N2 CA D] 4[N2 CA D] N1 CA D N2 CA J',
      team,
      { cons: { HuTao: 1, Mona: 4, Fischl: 6 }, repeats: 6, swapFrames: 12 }
    )
    // (Fischl's Skill has a 25 s cooldown: ready every other rotation of ~18 s)
    expect(played(sim, 'Fischl').join(' ')).toBe(
      'N1 E? N2 Q N1 E? N2 Q N1 E? N2 Q'
    )
    // Hu Tao's Skill 346 frames after Yelan's Burst every rotation, as kqmsim plays the config
    const q = sim.actions.filter(
      (a) => a.characterKey === 'Yelan' && a.text === 'Q'
    )
    const e = sim.actions.filter(
      (a) => a.characterKey === 'HuTao' && a.text === 'E'
    )
    expect(e.map((a, k) => a.start - q[k].start)).toEqual([
      346, 346, 346, 346, 346, 346,
    ])
  })

  it('a gate of another member not ready: no swap to it, the part after "|" played', () => {
    const sim = play(
      'Bennett E -> {Xiangling Q? -> Bennett N1 | Bennett N2} -> Xiangling E',
      ['Bennett', 'Xiangling'],
      { repeats: 2 }
    )
    // (Xiangling's Burst: 20 s cooldown, so only the first pass plays it)
    expect(sim.actions.map((a) => `${a.characterKey[0]}:${a.text}`)).toEqual([
      'B:E',
      'X:Q?',
      'B:N1',
      'X:E',
      'B:E',
      'B:N2',
      'X:E',
    ])
    expect(
      (sim.swaps ?? []).filter((s) => s.to === 'Xiangling').map((s) => s.start)
    ).toHaveLength(3)
  })

  it("nested: an inner block decided only inside the outer one's part", () => {
    const members = names(['Bennett', 'Xiangling'])
    const { steps, warnings } = parseRotation(
      '{Bennett E? -> {Xiangling Q? | Xiangling N1} | Bennett N2}',
      members
    )
    expect(warnings).toEqual([])
    const chains = steps.map((s) =>
      (s.actions[0].blocks ?? []).map((b) => b.branch).join('/')
    )
    expect(chains).toEqual(['then', 'then/then', 'then/else', 'else'])
    const sim = play(
      'Bennett N1 -> {Bennett E? -> {Xiangling Q? | Xiangling N1} | Bennett N2} -> Xiangling E',
      ['Bennett', 'Xiangling'],
      { repeats: 2 }
    )
    expect(sim.actions.map((a) => `${a.characterKey[0]}:${a.text}`)).toEqual([
      'B:N1',
      'B:E?',
      'X:Q?',
      'X:E',
      'B:N1',
      'B:N2',
      'X:E',
    ])
  })

  describe('conditions', () => {
    const seq = (sim: ReturnType<typeof play>) =>
      sim.actions.map((a) => `${a.characterKey[0]}:${a.text}`)

    it('"{if …: …}": a gcsim condition read in the fight as the block starts', () => {
      // (Bennett's Skill: 5 s cooldown, so ready on the first pass only)
      const ready = play(
        'Bennett N1 -> {if .bennett.skill.ready: Bennett E | Bennett N2}',
        ['Bennett'],
        { repeats: 2 }
      )
      expect(seq(ready)).toEqual(['B:N1', 'B:E', 'B:N1', 'B:N2'])
      // (the frame now: f())
      const late = play(
        'Bennett N1 -> {if f() < 30: Bennett N2 | Bennett N3}',
        ['Bennett'],
        { repeats: 2 }
      )
      expect(seq(late)).toEqual(['B:N1', 'B:N2', 'B:N1', 'B:N3'])
    })

    it('reads the enemy\'s aura: ".element.t0.pyro"', () => {
      const sim = play(
        'Bennett E W0.5 -> {if .element.t0.pyro: Xingqiu E | Xingqiu N1}',
        ['Bennett', 'Xingqiu'],
        { repeats: 1 }
      )
      // (read once the Skill's hit has landed: at its earliest cancel there is no Pyro yet, as in gcsim)
      expect(seq(sim)).toEqual(['B:E', 'X:E'])
      const dry = play(
        'Bennett N1 -> {if .element.t0.pyro: Xingqiu E | Xingqiu N1}',
        ['Bennett', 'Xingqiu'],
        { repeats: 1 }
      )
      expect(seq(dry)).toEqual(['B:N1', 'X:N1'])
    })

    it('"{while …: …}": its steps again while the condition holds, read at each round\'s earliest cancel', () => {
      const sim = play(
        '{while f() < 100: Bennett N1} -> Bennett E',
        ['Bennett'],
        {
          repeats: 1,
        }
      )
      const n1 = sim.actions.filter((a) => a.text === 'N1')
      expect(n1.length).toBeGreaterThan(2)
      // (each round starts before frame 100, and the next would have)
      expect(n1.every((a) => a.start < 100)).toBe(true)
      expect(sim.actions.at(-1)?.text).toBe('E')
      expect(sim.actions.at(-1)!.start).toBeGreaterThanOrEqual(100 - 30)
    })

    it('a "while" that never stops: cut after 60 s in a row (or 1000 rounds), said', () => {
      const sim = play('{while 1: Bennett N1} -> Bennett E', ['Bennett'], {
        repeats: 1,
      })
      const n1 = sim.actions.filter((a) => a.text === 'N1')
      expect(n1.length).toBeGreaterThan(50)
      expect(n1.at(-1)!.start).toBeLessThanOrEqual(60 * 60 + 60)
      expect(sim.warnings.some((w) => /in a row/.test(w))).toBe(true)
      expect(sim.actions.at(-1)?.text).toBe('E')
    })

    it('a "while" round that takes no time (its actions fail) is left at once, said', () => {
      // (Itto's Saichimonji Slash cannot follow itself: the Charged Attacks fail once his stacks are out)
      const sim = play(
        'AratakiItto N1 Q E -> {while !.itto.skill.ready: AratakiItto CA} -> AratakiItto N1',
        ['AratakiItto'],
        { repeats: 1 }
      )
      expect(sim.warnings.some((w) => /took no time/.test(w))).toBe(true)
      expect(sim.actions.at(-1)?.text).toBe('N1')
    })

    it("fields it can't read count as 0 and are noted; a condition that does not read is said", () => {
      const sim = play(
        '{if .bennett.stam > 50: Bennett E | Bennett N1}',
        ['Bennett'],
        { repeats: 1 }
      )
      expect(seq(sim)).toEqual(['B:N1'])
      expect(
        [...sim.notes].some((n) => /\.bennett\.stam not read/.test(n))
      ).toBe(true)
      const members = names(['Bennett'])
      expect(
        parseRotation(
          '{if .bennett.skill.ready Bennett E}',
          members
        ).warnings.some((w) => /needs ":" after its condition/.test(w))
      ).toBe(true)
      expect(
        parseRotation('{if .a.b ++ : Bennett E}', members).warnings[0]
      ).toMatch(/is not a gcsim condition/)
    })

    it('lookahead does not mutate cooldown queues or reaction timelines, and sees hits before the block', () => {
      const cds = new Cooldowns(() => 1)
      cds.spend('Bennett.skill', 0, 115)
      expect(cds.readyAt('Bennett.skill', 100)).toBe(115)
      expect(cds.readyAtWith('Bennett.skill', 120, [])).toBe(120)
      expect(cds.readyAt('Bennett.skill', 100)).toBe(115)

      const base = play('Bennett E -> Xingqiu E', ['Bennett', 'Xingqiu'], {
        repeats: 1,
        auraTimeline: true,
      })
      const withIf = play(
        'Bennett E -> {if .element.t0.pyro: Xingqiu E | Xingqiu N1}',
        ['Bennett', 'Xingqiu'],
        { repeats: 1, auraTimeline: true }
      )
      expect(withIf.auras).toEqual(base.auras)
      expect(seq(withIf)).toEqual(['B:E', 'X:E'])

      // Clorinde N3 grants BoL >= 1 before the block condition reads it (no wait needed)
      const bolIf = play(
        'Clorinde E N3 -> {if .clorinde.bolratio >= 1: Clorinde E | Clorinde N1}',
        ['Clorinde'],
        { repeats: 1 }
      )
      expect(seq(bolIf)).toEqual(['C:E', 'C:N3', 'C:E'])
      const bolWhile = play(
        'Clorinde E N3 -> {while .clorinde.bolratio >= 1: Clorinde E}',
        ['Clorinde'],
        { repeats: 1 }
      )
      expect(seq(bolWhile)).toEqual(['C:E', 'C:N3', 'C:E'])
    })

    it('keeps while-loop lookahead bounded, resets nested while state, and respects custom cooldown keys', () => {
      const withWhile = play(
        '{while f() < 120: {if .bennett.skill.ready: Bennett E | Bennett N1}} -> {Xiangling Q? | Xiangling N1} -> {Xiangling Q? | Xiangling N2}',
        ['Bennett', 'Xiangling'],
        { repeats: 1, energySkips: { Xiangling: [0] } }
      )
      expect(played(withWhile, 'Xiangling')).toEqual(['N1', 'Q?'])
      expect(withWhile.skippedOptionalBursts).toHaveLength(1)

      const nested = play(
        '{while f() < 4000: {while f() % 1800 < 200: Bennett N1} -> Bennett W30}',
        ['Bennett'],
        { repeats: 1 }
      )
      expect(nested.warnings).toEqual([])

      for (const ck of ['KaedeharaKazuha', 'Arlecchino'] as const) {
        const sim = play(
          `${ck} N1 -> {while .${ck.toLowerCase()}.skill.ready: ${ck} E} -> ${ck} N2`,
          [ck],
          { repeats: 1 }
        )
        expect(sim.actions.filter((a) => a.text === 'E')).toHaveLength(1)
        expect(sim.warnings).toEqual([])
      }
    })

    it('honors skipOptionalBursts and energySkips for "{if .x.burst.ready}"', () => {
      const opt = play(
        '{if .bennett.burst.ready: Bennett Q | Bennett N1}',
        ['Bennett'],
        { repeats: 1, skipOptionalBursts: true }
      )
      expect(seq(opt)).toEqual(['B:N1'])
      const skip = play(
        '{if .bennett.burst.ready: Bennett Q | Bennett N1}',
        ['Bennett'],
        { repeats: 1, energySkips: { Bennett: [0] } }
      )
      expect(seq(skip)).toEqual(['B:N1'])
    })

    it('handles manualShards inside fallback and Mualani PU without walk cancel', () => {
      const fallbackPu = play(
        'Xiangling E W2 -> Zhongli E W1 Q?/PU[cryo] D',
        ['Xiangling', 'Zhongli'],
        { repeats: 1 }
      )
      expect(
        fallbackPu.hits.filter((h) => h.label === 'Crystallize shield')
      ).toHaveLength(0)

      const plain = play('Mualani E -> Mualani N1', ['Mualani'], { repeats: 1 })
      const withPu = play('Mualani E PU -> Mualani N1', ['Mualani'], {
        repeats: 1,
      })
      expect(withPu.actions[0].frames).toBe(plain.actions[0].frames)
    })

    it('guards deep block nesting, quoted condition delimiters, extra bars, emoji slicing, and member helpers', () => {
      const members = names(['Bennett', 'Xiangling', 'Sucrose'])
      const deep = `${'{'.repeat(3000)}Bennett E${'}'.repeat(3000)}`
      expect(parseRotation(deep, members).warnings).toEqual([
        'blocks nested too deeply (skipped)',
      ])
      expect(() => rotationSpans(deep, members)).not.toThrow()
      expect(namedCharacters(deep, members, members)).toEqual([])

      const quoted = '{if "a:b|c}" == "a:b|c}": Bennett E}'
      expect(parseRotation(quoted, members).warnings).toEqual([])

      const extraBar = '{if f() > 0: Bennett E | Bennett N1 | Bennett N2}'
      expect(
        rotationSpans(extraBar, members)
          .filter((s) => s.kind === 'unknown')
          .map((s) => extraBar.slice(s.from, s.to))
      ).toContain('|')

      const whileBar = '{while f() < 60: Bennett N1 | Bennett E}'
      expect(
        rotationSpans(whileBar, members)
          .filter((s) => s.kind === 'unknown')
          .map((s) => whileBar.slice(s.from, s.to))
      ).toContain('|')

      const blockText = '{Xiangling Q? -> Bennett E | Bennett N1}'
      expect(memberSteps(blockText, members, 'Bennett')).toEqual(['E', 'N1'])
      expect(
        swapRotationMembers('{Xiangling Q? -> Bennett E}', members, [
          { from: 'Bennett', name: 'Sucrose', part: 'E' },
        ])
      ).toBe('{Xiangling Q? -> Sucrose E}')

      const emoji = '{Bennett E? (🔥) | Xiangling E}'
      expect(
        namedCharacters(emoji, names(['Bennett']), members).map(
          (c) => c.characterKey
        )
      ).toEqual(['Bennett', 'Xiangling'])
    })
  })
})
