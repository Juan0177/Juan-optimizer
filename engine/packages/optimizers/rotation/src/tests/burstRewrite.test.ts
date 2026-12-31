import type { RotationAction } from '@genshin-optimizer/engine/sim'
import { parseRotation, rotationTemplates } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BurstCadence, BurstChoice } from '../burstRewrite'
import {
  BURST_CADENCES,
  rewriteBursts,
  validateInsteadAction,
} from '../burstRewrite'

const team: CharacterKey[] = ['Columbina', 'Illuga', 'Linnea', 'Zibai']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const example =
  'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'
/** A rotation of Zibai's with her Burst as chosen */
const zibai = (text: string, cadence: BurstCadence, instead?: string) =>
  rewriteBursts(text, names, { Zibai: { cadence, instead } })
/** How often each of a text's Bursts comes round, each cadence once */
const everyOf = (text: string) => {
  const bursts = (actions: readonly RotationAction[]): RotationAction[] =>
    actions.flatMap((a) => [
      ...(a.kind === 'burst' ? [a] : []),
      ...bursts(a.otherwise ?? []),
    ])
  return [...new Set(bursts(actionsOf(text)).map(({ every }) => every))]
}
const actionsOf = (text: string) =>
  parseRotation(text, names).steps.flatMap((s) => s.actions)

describe("rewriteBursts: a rotation with members' Bursts used as often as chosen", () => {
  it('changes only the Bursts of the members chosen', () => {
    expect(
      rewriteBursts(example, names, {
        Columbina: { cadence: 2 },
        Illuga: { cadence: 1 },
        Zibai: { cadence: 2, instead: 'N4' },
      })
    ).toBe(
      'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 Q/N4 N4 E N4 E N4 E N4 E'
    )
    expect(
      rewriteBursts(example, names, {
        Columbina: { cadence: 0 },
        Zibai: { cadence: 0, instead: 'N4' },
      })
    ).toBe(
      'Columbina E -> Illuga E Q -> Linnea E -> Zibai E N1 N4 N4 E N4 E N4 E N4 E'
    )
    expect(
      rewriteBursts('Columbina E Q? -> Zibai E N1 Q/N4 N4 E', names, {
        Columbina: { cadence: 1 },
        Zibai: { cadence: 1, instead: 'N4' },
      })
    ).toBe('Columbina E Q -> Zibai E N1 Q N4 E')
  })

  it('takes how often a Burst was written for off it, and leaves an action’s', () => {
    const text = 'Zibai E[every=3] N1 Q[every=2]/N4 [Q?[every=2] E : N2]'
    expect(zibai(text, 1)).toBe('Zibai E[every=3] N1 Q Q E')
    expect(zibai(text, 2)).toBe('Zibai E[every=3] N1 Q/N4 [Q? E : N2]')
    expect(zibai(text, 0)).toBe('Zibai E[every=3] N1 N4 N2')
  })

  it('says how often in the text for who has no ER calculator to set it on', () => {
    const said = (text: string, cadence: BurstCadence, instead?: string) =>
      rewriteBursts(text, names, { Zibai: { cadence, instead, isSaid: true } })
    expect(said('Zibai E Q N4', 2)).toBe('Zibai E Q[every=2] N4')
    expect(said('Zibai E Q[every=2] N4', 3, 'N2')).toBe(
      'Zibai E Q[every=3]/N2 N4'
    )
    expect(said('Zibai E Q[every=2]/N2 N4', 1)).toBe('Zibai E Q N4')
    expect(said('Zibai E Q N4', 0)).toBe('Zibai E N4')
    expect(said('Zibai [Q N1]?/[N2] N4', 2)).toBe(
      'Zibai [Q[every=2] N1]?/[N2] N4'
    )
    expect(said('Zibai [Q?[every=3] N1 : N2] N4', 2)).toBe(
      'Zibai [Q?[every=2] N1 : N2] N4'
    )
    expect(said('{Zibai Q? N4 Q | Illuga E} -> Linnea E', 2, 'N1')).toBe(
      '{Zibai Q?[every=2] N4 Q[every=2]/N1 | Illuga E} -> Linnea E'
    )
    for (const form of [
      ...['Q', 'Q?', 'Q?/N2', 'E?/Q', 'QE/E', 'Q[movement=4]', '2[Q N1]'],
      ...['[Q N1]/[N2]', '[Q N1]?', '[Q? N1 : N2]', '[E? N1 : Q]'],
      ...['[E [Q N1]?/[N2]]?/[N3]'],
    ])
      for (const start of ['Zibai E', '{Zibai'])
        for (const cadence of [2, 3] as const) {
          const end = start.startsWith('{') ? ' | Illuga E} -> Linnea E' : ''
          const written = `${start} ${form} N4${end}`
          if (parseRotation(written, names).warnings.length) continue
          const text = said(written, cadence)
          expect([text, parseRotation(text, names).warnings]).toEqual([
            text,
            [],
          ])
          expect([text, everyOf(text)]).toEqual([text, [cadence]])
        }
  })

  it('keeps how long a Skill waits, and a Burst used in every rotation waits for nothing', () => {
    expect(zibai('Zibai E?1 Q?1 N4', 1)).toBe('Zibai E?1 Q N4')
    expect(zibai('Zibai [E Q N1]?1/[N4] N2', 2, 'N3')).toBe(
      'Zibai [E Q/N3 N1]?1/[N4] N2'
    )
    expect(zibai('Zibai [E?20f Q : N4] N2', 0)).toBe('Zibai [E?20f : N4] N2')
    expect(zibai('Zibai E?1/Q N2', 0, 'N3')).toBe('Zibai E?1/N3 N2')
  })

  it('keeps notes, line breaks and separators as they are written', () => {
    const text = `# opener is below
Columbina E Q -> Illuga EQ   # snapshot first
  > Linnea E
  > Zibai E N1 Q N4, E`
    expect(
      rewriteBursts(text, names, {
        Illuga: { cadence: 0 },
        Zibai: { cadence: 3, instead: 'N2 CA' },
      })
    ).toBe(`# opener is below
Columbina E Q -> Illuga E   # snapshot first
  > Linnea E
  > Zibai E N1 Q/[N2 CA] N4, E`)
  })

  it('never glues a word to the ones beside it', () => {
    expect(zibai('Zibai EQN3', 2, 'N4')).toBe('Zibai E Q/N4 N3')
    expect(zibai('Zibai EQN3', 0)).toBe('Zibai E N3')
    expect(zibai('Zibai EQN3', 0, 'N2 CA')).toBe('Zibai E N2 CA N3')
    expect(zibai('Zibai EQN3', 1)).toBe('Zibai EQN3')
  })

  it('leaves out a visit that was only the Burst, and loops back to whoever plays first', () => {
    expect(
      rewriteBursts('Illuga Q -> Columbina EQ -> Linnea E -> Illuga', names, {
        Columbina: { cadence: 0 },
        Illuga: { cadence: 0 },
      })
    ).toBe('Columbina E -> Linnea E -> Columbina')
    expect(zibai('Zibai Q', 0)).toBe('')
  })

  it('a fallback of several actions is one, played whole', () => {
    expect(zibai(example, 2, 'N2 CA')).toContain('Zibai E N1 Q/[N2 CA] N4 E')
    for (const instead of ['N1 2[N2 CA]', 'W1 2N2', '[E? N1 : N2]', 'N2 CA']) {
      const text = zibai(example, 2, instead)
      expect(parseRotation(text, names).warnings).toEqual([])
      const burst = actionsOf(text).find(
        (a) => a.kind === 'burst' && a.otherwise
      )
      expect(burst?.otherwise?.length).toBeGreaterThan(1)
    }
  })

  it('what is written for a skipped Burst stays, unless something else or nothing is chosen', () => {
    for (const [cadence, own, chosen, nothing] of [
      [1, 'Zibai E Q', 'Zibai E Q', 'Zibai E Q'],
      [2, 'Zibai E Q/N4', 'Zibai E Q/N1', 'Zibai E Q'],
      [3, 'Zibai E Q/N4', 'Zibai E Q/N1', 'Zibai E Q'],
      [0, 'Zibai E N4', 'Zibai E N1', 'Zibai E'],
    ] as const) {
      expect(zibai('Zibai E Q/N4', cadence)).toBe(own)
      expect(zibai('Zibai E Q/N4', cadence, 'N1')).toBe(chosen)
      expect(zibai('Zibai E Q/N4', cadence, '')).toBe(nothing)
    }
    // (each Burst its own)
    expect(zibai('Zibai E Q/N4 E Q/N2', 0)).toBe('Zibai E N4 E N2')
  })

  it('a Burst leading a group or a ternary keeps the form it is written in', () => {
    const text =
      'Columbina E [Q N1]?/[N2] -> Illuga [Q? N1 E : N4 E] -> Linnea E [E Q]?/[N2] -> Zibai E N4'
    const all = (cadence: BurstCadence) =>
      rewriteBursts(
        text,
        names,
        Object.fromEntries(team.map((k) => [k, { cadence }]))
      )
    expect(all(1)).toBe(
      'Columbina E Q N1 -> Illuga Q N1 E -> Linnea E [E Q]?/[N2] -> Zibai E N4'
    )
    expect(all(2)).toBe(text)
    expect(all(0)).toBe(
      'Columbina E N2 -> Illuga N4 E -> Linnea E [E]?/[N2] -> Zibai E N4'
    )
    for (const cadence of BURST_CADENCES)
      expect(parseRotation(all(cadence), names).warnings).toEqual([])
  })

  it('reads every Burst form the parser reads, and writes each so it reads back cleanly', () => {
    for (const form of [
      'E/EQ',
      'QE/E',
      'E/QE',
      'EQ/EN4',
      '[Q N1]/[N2]',
      '[Q N1]? / [N2 N3]',
      '2[[Q N1]?/[N2]]',
      'Q[movement=4]',
      'E?/Q',
      '[E? N1 : Q]',
      '[E [Q N1]?/[N2]]?/[N3]',
      'Q?/(N2 CA)',
      '[Q E Q?]?/[N2]',
      '[E! Q : N2]',
    ])
      for (const cadence of BURST_CADENCES)
        for (const instead of [undefined, '', 'N4']) {
          const text = zibai(`Zibai E ${form} N4`, cadence, instead)
          expect([text, parseRotation(text, names).warnings]).toEqual([
            text,
            [],
          ])
        }
    // (a repeat's own brackets, a group's fallback: never doubled)
    expect(zibai('Zibai E 4[CA] Q', 1)).toBe('Zibai E 4[CA] Q')
    expect(zibai('Zibai E [E Q]?/[N2]', 0)).toBe('Zibai E [E]?/[N2]')
    expect(zibai('Zibai E [E Q]?/[N2]', 1)).toBe('Zibai E [E Q]?/[N2]')
    // (every rotation: the Bursts inside a Burst's group too; a Skill keeps its "!")
    expect(zibai('Zibai [Q E Q?]?/[N2]', 1)).toBe('Zibai Q E Q')
    expect(zibai('Zibai [E! Q : N2]', 0)).toBe('Zibai [E! : N2]')
    expect(zibai('Zibai E E?/Q', 0)).toBe('Zibai E E?')
    expect(zibai('Zibai EQ/EN4', 2, 'N4')).toBe('Zibai E Q/N4')
  })

  describe('a block', () => {
    const block =
      'Columbina E -> {Zibai Q? N4 -> Illuga E | Illuga E Q} -> Linnea E'
    it('its Burst decides: every rotation, its first part; never, the other', () => {
      expect(zibai(block, 1)).toBe(
        'Columbina E -> Zibai Q N4 -> Illuga E -> Linnea E'
      )
      expect(zibai(block, 0)).toBe('Columbina E -> Illuga E Q -> Linnea E')
    })
    it('its Burst decides: every Nth, it still does', () => {
      expect(zibai(block, 2)).toBe(block)
      expect(zibai(block, 3, 'N2')).toBe(block)
    })
    it("another member's Bursts in it change in place", () => {
      expect(rewriteBursts(block, names, { Illuga: { cadence: 0 } })).toBe(
        'Columbina E -> {Zibai Q? N4 -> Illuga E | Illuga E} -> Linnea E'
      )
    })
    it('a Skill decides: the Burst beside it changes as anywhere', () => {
      const bySkill = '{Zibai E? Q? | Illuga E} -> Linnea E'
      expect(zibai(bySkill, 2, 'N1')).toBe(
        '{Zibai E? Q/N1 | Illuga E} -> Linnea E'
      )
      expect(zibai(bySkill, 0)).toBe('{Zibai E? | Illuga E} -> Linnea E')
    })
    it('reads back cleanly at every cadence', () => {
      for (const text of [block, '{Zibai E? Q? | Illuga E Q} -> Linnea E'])
        for (const cadence of BURST_CADENCES)
          for (const key of ['Zibai', 'Illuga'] as const) {
            const next = rewriteBursts(text, names, { [key]: { cadence } })
            expect([next, parseRotation(next, names).warnings]).toEqual([
              next,
              [],
            ])
          }
    })
  })

  it('keeps every built-in template clean, and all of its other actions', () => {
    for (const template of rotationTemplates) {
      const members = template.members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      }))
      if (parseRotation(template.text, members).warnings.length) continue
      const read = (text: string) => parseRotation(text, members)
      const others = (text: string) =>
        read(text)
          .steps.flatMap((s) => s.actions)
          .filter((a) => a.kind !== 'burst' && a.group === undefined)
          .filter((a) => a.inGroup === undefined && !a.blocks).length
      for (const cadence of BURST_CADENCES) {
        const text = rewriteBursts(
          template.text,
          members,
          Object.fromEntries(
            template.members.map((k): [CharacterKey, BurstChoice] => [
              k,
              { cadence },
            ])
          )
        )
        expect([template.id, cadence, read(text).warnings]).toEqual([
          template.id,
          cadence,
          [],
        ])
        if (cadence === 1)
          expect(others(text)).toBeGreaterThanOrEqual(others(template.text))
      }
    }
  })
})

describe('validateInsteadAction', () => {
  it('takes one step of the member, and says why not', () => {
    for (const instead of ['', 'N4', 'N2 CA', 'N1 2[N2 CA]', 'E?/N2'])
      expect(validateInsteadAction('Zibai', 'Zibai', instead)).toEqual({
        valid: true,
      })
    for (const instead of ['banana', 'E -> Zibai Q', 'N4 -> '])
      expect(validateInsteadAction('Zibai', 'Zibai', instead)).toMatchObject({
        valid: false,
        error: expect.any(String),
      })
  })
})
