/**
 * Blocks of whole steps, "{Xiangling Q? -> Bennett E | Bennett N1}": gcsim's `if .x.burst.ready {
 * … } else { … }` across members, decided before any swap by the first "?" Skill or Burst, wherever
 * it is in the block ("{Fischl N1 E? | Fischl N2 Q}": gcsim's "fischl attack:1, skill")
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation, writtenStepTexts } from '../../parse'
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
      sim.swaps.filter((s) => s.to === 'Xiangling').map((s) => s.start)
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
})
