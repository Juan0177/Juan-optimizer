/**
 * The rotation parser audit's findings in the rotation search and Burst scenarios (2026-12-10:
 * RP-08, RP-35, RP-45, RP-46, RP-56, RP-58), each pinned: every rewrite and edit reads back as
 * the parser reads it, with no new warning.
 */
import type {
  RotationAction,
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { rotationPlan } from '../rotationDiversity'
import {
  allRotationEdits,
  fieldAttacks,
  fieldHits,
  hasBurst,
  rotationEdits,
} from '../rotationEdits'
import { cadenceMoves, funnelMoves, stallMoves } from '../rotationMacroEdits'
import { splitTails, tunedWaits, wrapRepeats } from '../rotationMesoEdits'
import { withoutBursts } from '../rotationOpenerSearch'
import type { BurstCadence } from '../rotationScenarios'
import {
  detectBurstMembers,
  rewriteBurstRotation,
  validateInsteadAction,
} from '../rotationScenarios'
import { wordActions } from '../rotationWordParts'

const team = (...keys: CharacterKey[]): RotationMember[] =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const bennett = team('Bennett', 'Xiangling', 'Sucrose', 'Fischl')
/** An action as the play reads it: kind, optional, its fallback's kinds */
const shape = (a: RotationAction): string =>
  `${a.kind}${a.optional ? '?' : ''}${a.otherwise ? `/${a.otherwise.map(shape).join(',')}` : ''}`
const play = (text: string, members = bennett) => {
  const { steps, warnings } = parseRotation(text, members)
  return {
    steps: steps.map(
      (s) => `${s.characterKey}:${s.actions.map(shape).join(' ')}`
    ),
    warnings,
  }
}
const rewrite = (text: string, cadence: BurstCadence, instead?: string) =>
  rewriteBurstRotation(text, bennett, {
    Bennett: { cadence, ...(instead !== undefined && { instead }) },
  })
const steps = (text: string, members = bennett) => rotationWords(text, members)
const texts = (moves: RotationWordStep[][]) => moves.map(wordsRotationText)

describe('Burst scenarios', () => {
  it('RP-08: every form the parser reads as a Burst is found, and a chosen fallback reads back whole', () => {
    for (const text of [
      'Bennett E/EQ',
      'Bennett QE/E',
      'Bennett E/QE',
      'Bennett [Q N1]/[N2]',
      'Bennett 2[[Q N1]?/[N2]]',
      'Bennett Q[movement=4]',
      'Bennett E?/Q',
      'Bennett [E? N1 : Q]',
      'Bennett [E [Q N1]?/[N2]]?/[N3]',
    ])
      expect(
        detectBurstMembers(text, bennett).map((m) => m.characterKey)
      ).toEqual(['Bennett'])
    expect(
      detectBurstMembers('Fischl E[recast]Q', bennett).map(
        (m) => m.characterKey
      )
    ).toEqual(['Fischl'])
    const beidou = team('Beidou')
    expect(detectBurstMembers('Beidou hE[stacks=1]Q', beidou)).toHaveLength(1)
    // (spaced forms rewrite cleanly)
    expect(play(rewrite('Bennett [Q N1]? / [N2 N3]', 1)).warnings).toEqual([])
    expect(rewrite('Bennett Q? / N2', 1)).toBe('Bennett Q')
    // (a fallback the check accepts is played as written)
    for (const instead of ['N1 2[N2 CA]', 'W1 2N2', '[E? N1 : N2]']) {
      expect(validateInsteadAction('Bennett', 'Bennett', instead).valid).toBe(
        true
      )
      const text = rewrite('Bennett E Q', 2, instead)
      expect(play(text).warnings).toEqual([])
      const alone = play(`Bennett ${instead}`).steps[0].split(':')[1]
      expect(play(text).steps[0]).toBe(
        `Bennett:skill burst?/${alone.replace(/ /g, ',')}`
      )
    }
    expect(validateInsteadAction('Zibai', 'Zibai', 'E -> Zibai Q').valid).toBe(
      false
    )
  })
  it('RP-35: single brackets, written fallbacks, "!" and nested Bursts kept at every cadence', () => {
    const itto = team('AratakiItto')
    for (const cadence of [0, 1, 2, 3] as const)
      expect(
        rewriteBurstRotation('AratakiItto E Q 4[CA]', itto, {
          AratakiItto: { cadence },
        })
      ).toContain('4[CA]')
    for (const [text, cadence, out] of [
      ['Bennett [E Q]?/[N2]', 1, 'Bennett [E Q]?/[N2]'],
      ['Bennett [E Q]?/[N2]', 0, 'Bennett [E]?/[N2]'],
      ['Bennett [Q E]?/[N2]', 2, 'Bennett [Q E]?/[N2]'],
      ['Bennett [Q? N1 : N2]', 2, 'Bennett [Q? N1 : N2]'],
      ['Bennett [E! Q : N2]', 0, 'Bennett [E! : N2]'],
      ['Bennett [Q E Q?]?/[N2]', 1, 'Bennett Q E Q'],
      ['Bennett E Q/N4', 2, 'Bennett E Q/N4'],
    ] as const) {
      expect(rewrite(text, cadence)).toBe(out)
      expect(play(out).warnings).toEqual([])
    }
  })
  it("RP-56: a Burst in a Skill's fallback is rewritten in place, its own fallback with it", () => {
    for (const [cadence, out] of [
      [1, 'Bennett E?/[Q N1]'],
      [2, 'Bennett E?/[Q N1]?/[N2]'],
      [3, 'Bennett E?/[Q N1]?/[N2]'],
      [0, 'Bennett E?'],
    ] as const) {
      const text = rewrite('Bennett E?/[Q N1]?/[N2]', cadence)
      expect(text).toBe(out)
      expect(play(text).warnings).toEqual([])
    }
    expect(texts([withoutBursts(steps('Bennett E?/[Q N1]?/[N2]'))])).toEqual([
      'Bennett E?/N2',
    ])
    expect(texts([withoutBursts(steps('Bennett E?/Q/N2'))])).toEqual([
      'Bennett E?/N2',
    ])
    // (the chosen fallback where the Burst is: "E?/Q" every 2nd, N2 without it)
    expect(rewrite('Bennett E?/Q', 2, 'N2')).toBe('Bennett E?/Q/N2')
    // (its display text names the group once)
    const [lead] = parseRotation('Bennett E?/[Q N1]?/[N2]', bennett).steps[0]
      .actions
    expect(lead.text).toBe('E?/[Q N1]?/[N2]')
    // (a "/" glued after a group is its own: the Burst there rewritten)
    expect(rewrite('Bennett [E N1]?/[N2]Q/N2', 0)).toBe('Bennett [E N1]?/[N2]')
  })
})

describe('the rotation search', () => {
  it('RP-45: edits keep groups, settings and "CA[cancel] D" whole, and count what is played', () => {
    for (const text of [
      'Bennett 2[[Q N1]?/[N2]]',
      'Bennett 2[W 1.5 N3[movement = 4]]',
    ])
      for (const edit of texts(
        rotationEdits(steps(text), {}, allRotationEdits)
      ))
        expect(play(edit).warnings).toEqual([])
    const arle = team('Arlecchino')
    const uncancelled = (edit: string) =>
      parseRotation(edit, arle).warnings.some((w) => w.includes('cancels it'))
    for (const edit of texts(
      rotationEdits(
        steps('Arlecchino 2[CA[cancel] D]', arle),
        {},
        allRotationEdits
      )
    ))
      expect(uncancelled(edit)).toBe(false)
    for (const tail of splitTails(['2[CA[cancel] D]']))
      expect(uncancelled(`Arlecchino ${tail.join(' ')}`)).toBe(false)
    for (const tail of splitTails(['2[[Q N1]?/[N2]]']))
      expect(play(`Bennett ${tail.join(' ')}`).warnings).toEqual([])
    const yae = ['EEE', '[Q? N3 N3 : N3 N3 N3]']
    expect(fieldAttacks(yae)).toBe(2)
    expect(fieldHits(yae)).toBe(6)
    expect([
      fieldHits(['N3-4']),
      fieldHits(['N1-6']),
      fieldHits(['N7']),
    ]).toEqual([2, 6, 7])
    for (const word of ['EQ/E', 'E/EQ', 'tE/Q'])
      expect(hasBurst([word])).toBe(true)
    for (const wrapped of wrapRepeats(Array(21).fill('N1')))
      for (const w of wrapped) expect(w).not.toMatch(/^2[1-9]\[|^[3-9]\d\[/)
    expect(tunedWaits(['W.5', 'N1']).length).toBeGreaterThan(0)
  })
  it('RP-46: the opener without Bursts, cadence moves, funnels and plans read Bursts as the parser does', () => {
    expect(
      texts([
        withoutBursts(
          steps(
            'Bennett EQ/E -> Xiangling Q/N4 -> Sucrose [Q N1]?/[N2] -> Fischl E?/Q'
          )
        ),
      ])
    ).toEqual(['Bennett E -> Xiangling N4 -> Sucrose N2 -> Fischl E?'])
    const none = withoutBursts(
      steps('Bennett 2[N1 Q] -> Xiangling E/EQ -> Sucrose [Q? N1 : N2]')
    )
    expect(
      none.flatMap((s) =>
        parseRotation(wordsRotationText([s]), bennett).steps.flatMap((x) =>
          x.actions.filter((a) => a.kind === 'burst')
        )
      )
    ).toEqual([])
    expect(
      texts(cadenceMoves(steps('Bennett E Q[movement=4]'), undefined))
    ).toContain('Bennett E Q[movement=4]?')
    expect(texts(cadenceMoves(steps('Bennett E Q/N4'), undefined))).toContain(
      'Bennett E Q'
    )
    expect(
      texts(
        cadenceMoves(
          steps('Bennett E [Q? N1 : N2] -> Xiangling EQ/E'),
          undefined
        )
      ).length
    ).toBeGreaterThan(0)
    expect(rotationPlan(steps('Bennett EQ/E'))).toBe('Bennett|Bennett:Q?')
    expect(rotationPlan(steps('Bennett Q/N2'))).toBe('Bennett|Bennett:Q?')
    expect(rotationPlan(steps('Bennett [Q N1]?/[N2]'))).toBe(
      'Bennett|Bennett:Q?'
    )
    expect(rotationPlan(steps('Bennett E Q'))).toBe('Bennett|Bennett:Q')
  })
  it("RP-58: words are read as their member's, and no move makes a Skill optional twice", () => {
    expect(wordActions(['E[recast]'], 'Fischl')[0].recast).toBe(true)
    expect(wordActions(['CA[cancel] D'], 'Arlecchino')[0].cancel).toBe(true)
    expect(wordActions(['OUT0.8'], 'YumemizukiMizuki')).toMatchObject([
      { kind: 'wait', outOfRange: true },
    ])
    expect(wordActions(['C3F'], 'Mavuika')[0]).toMatchObject({
      spins: 3,
      final: true,
    })
    expect(wordActions(['hE[stacks=1]'], 'Beidou')[0].stacks).toBe(1)
    expect(wordActions(['CA[beams=2]'], 'Sandrone')[0].beams).toBe(2)
    const funnel = texts(
      funnelMoves(
        steps('Fischl E[recast] -> Bennett E?/Q -> Xiangling Q'),
        [
          {
            characterKey: 'Xiangling',
            cost: 0.1,
            batteries: ['Fischl', 'Bennett'],
            missesOwn: false,
          },
        ],
        { order: false, visits: true, actions: false }
      )
    )
    expect(funnel).toEqual([])
    for (const action of ['E?', 'E!', 'E?/Q'])
      expect(
        stallMoves(steps(`Bennett ${action} -> Xiangling Q`), [
          { characterKey: 'Bennett', action, seconds: 2 },
        ])
      ).toEqual([])
    expect(
      texts(
        stallMoves(steps('Bennett E -> Xiangling Q'), [
          { characterKey: 'Bennett', action: 'E', seconds: 2 },
        ])
      )
    ).toEqual(['Bennett E? -> Xiangling Q'])
  })
})
