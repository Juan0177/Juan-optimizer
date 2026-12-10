import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  energyFromRotation,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  everyNthBursts,
  parseRotation,
  rotationTemplates,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import {
  buildRotationScenarios,
  detectBurstMembers,
  rankScenarioResults,
  rewriteBurstRotation,
  validateInsteadAction,
  withScenarioBurstEvery,
} from '../rotationScenarios'

const team: CharacterKey[] = ['Columbina', 'Illuga', 'Linnea', 'Zibai']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const example =
  'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 Q N4 E N4 E N4 E N4 E'

describe('rotationScenarios', () => {
  it('detects only members who burst, preserving order and existing /alt fallbacks', () => {
    const detected = detectBurstMembers(example, names)
    expect(detected.map((d) => d.characterKey)).toEqual([
      'Columbina',
      'Illuga',
      'Zibai',
    ])
    expect(detected.every((d) => d.baselineCadence === 1)).toBe(true)

    const withAlt = detectBurstMembers(
      'Columbina E Q? -> Illuga E Q -> Linnea E -> Zibai E N1 Q/N4 N4 E N4 E N4 E N4 E',
      names
    )
    // (a "Q?" is inferred every 2nd; one set every rotation, on its Burst chip, is that)
    expect(withAlt.find((d) => d.characterKey === 'Columbina')).toMatchObject({
      optionalInText: true,
      baselineCadence: 2,
      defaultCadences: [1, 2],
    })
    expect(
      detectBurstMembers(
        'Columbina E Q? -> Illuga E Q -> Zibai E N1 Q/N4 N4 E',
        names,
        { Columbina: 1 }
      ).find((d) => d.characterKey === 'Columbina')
    ).toMatchObject({ baselineCadence: 1, defaultCadences: [1, 2] })
    expect(withAlt.find((d) => d.characterKey === 'Zibai')).toMatchObject({
      optionalInText: true,
      defaultInstead: 'N4',
      defaultCadences: [1, 2],
    })
  })

  it('rewrites rotations cleanly for Every, Every 2nd (with or without fallback), Skip, and compact EQ', () => {
    // Zibai Every 2nd with N4 fallback, Columbina Every 2nd with no fallback
    expect(
      rewriteBurstRotation(example, names, {
        Columbina: { cadence: 2 },
        Illuga: { cadence: 1 },
        Zibai: { cadence: 2, instead: 'N4' },
      })
    ).toBe(
      'Columbina E Q -> Illuga E Q -> Linnea E -> Zibai E N1 Q/N4 N4 E N4 E N4 E N4 E'
    )

    // A fallback of several actions in brackets: all of it, never glued into another action
    // ("N1 2[N2 CA]" is not "N12[N2CA]")
    expect(
      rewriteBurstRotation(example, names, {
        Zibai: { cadence: 2, instead: 'N2 CA' },
      })
    ).toContain('Zibai E N1 Q/[N2 CA] N4 E')
    for (const instead of ['N1 2[N2 CA]', 'W1 2N2', '[E? N1 : N2]', 'N2 CA']) {
      const text = rewriteBurstRotation(example, names, {
        Zibai: { cadence: 2, instead },
      })
      expect(parseRotation(text, names).warnings).toEqual([])
      const zibai = parseRotation(text, names).steps.find(
        (s) => s.characterKey === 'Zibai'
      )!
      const q = zibai.actions.find((a) => a.kind === 'burst')!
      expect(q.otherwise?.length).toBeGreaterThan(1)
    }

    // Skip replaces Q directly with fallback (or removes Q / empty step cleanly)
    expect(
      rewriteBurstRotation(example, names, {
        Columbina: { cadence: 0 },
        Zibai: { cadence: 0, instead: 'N4' },
      })
    ).toBe(
      'Columbina E -> Illuga E Q -> Linnea E -> Zibai E N1 N4 N4 E N4 E N4 E N4 E'
    )

    // Compact EQ splits cleanly when skipping Q
    expect(
      rewriteBurstRotation(
        'Columbina EQ -> Illuga Q -> Linnea E -> Columbina',
        names,
        {
          Columbina: { cadence: 0 },
          Illuga: { cadence: 0 },
        }
      )
    ).toBe('Columbina E -> Linnea E -> Columbina')

    // Every (1) clears Q? / Q/N4 back to mandatory Q
    expect(
      rewriteBurstRotation('Columbina E Q? -> Zibai E N1 Q/N4 N4 E', names, {
        Columbina: { cadence: 1 },
        Zibai: { cadence: 1, instead: 'N4' },
      })
    ).toBe('Columbina E Q -> Zibai E N1 Q N4 E')
  })

  it('reads a Burst leading a group or a ternary, and rewrites it in the form it was written', () => {
    const text =
      'Columbina E [Q N1]?/[N2] -> Illuga [Q? N1 E : N4 E] -> Linnea E [E Q]?/[N2] -> Zibai E N4'
    const detected = detectBurstMembers(text, names)
    expect(
      detected.map((m) => [m.characterKey, m.optionalInText, m.defaultInstead])
    ).toEqual([
      ['Columbina', true, 'N2'],
      ['Illuga', true, 'N4 E'],
      ['Linnea', false, ''],
    ])
    const rewrite = (cadence: 0 | 1 | 2) =>
      rewriteBurstRotation(
        text,
        names,
        Object.fromEntries(
          detected.map((m) => [
            m.characterKey,
            { cadence, instead: m.defaultInstead },
          ])
        )
      )
    expect(rewrite(1)).toBe(
      'Columbina E Q N1 -> Illuga Q N1 E -> Linnea E [E Q]?/[N2] -> Zibai E N4'
    )
    expect(rewrite(2)).toBe(
      'Columbina E [Q N1]?/[N2] -> Illuga [Q? N1 E : N4 E] -> Linnea E [E Q]?/[N2] -> Zibai E N4'
    )
    expect(rewrite(0)).toBe(
      'Columbina E N2 -> Illuga N4 E -> Linnea E [E]?/[N2] -> Zibai E N4'
    )
    for (const cadence of [0, 1, 2] as const)
      expect(parseRotation(rewrite(cadence), names).warnings).toEqual([])
  })

  it('reads every Burst form the parser reads, and rewrites each so it reads back cleanly', () => {
    const forms = [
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
    ]
    for (const form of forms) {
      const text = `Zibai E ${form} N4`
      expect(
        detectBurstMembers(text, names).map((m) => m.characterKey)
      ).toEqual(['Zibai'])
      for (const cadence of [0, 1, 2, 3] as const) {
        const rewritten = rewriteBurstRotation(text, names, {
          Zibai: { cadence, instead: 'N4' },
        })
        expect(parseRotation(rewritten, names).warnings).toEqual([])
      }
    }
    const one = (text: string, cadence: 0 | 1 | 2, instead?: string) =>
      rewriteBurstRotation(text, names, { Zibai: { cadence, instead } })
    // (a repeat's own brackets, a group's fallback: never doubled)
    expect(one('Zibai E 4[CA] Q', 1)).toBe('Zibai E 4[CA] Q')
    expect(one('Zibai E [E Q]?/[N2]', 0)).toBe('Zibai E [E]?/[N2]')
    expect(one('Zibai E [E Q]?/[N2]', 1)).toBe('Zibai E [E Q]?/[N2]')
    // (every rotation: the Bursts inside a Burst's group too; a Skill keeps its "!")
    expect(one('Zibai [Q E Q?]?/[N2]', 1)).toBe('Zibai Q E Q')
    expect(one('Zibai [E! Q : N2]', 0)).toBe('Zibai [E! : N2]')
    expect(one('Zibai E E?/Q', 0)).toBe('Zibai E E?')
    expect(one('Zibai EQ/EN4', 2, 'N4')).toBe('Zibai E Q/N4')
  })

  it('keeps every built-in template clean whatever the cadence', () => {
    for (const template of rotationTemplates) {
      const members = template.members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      }))
      if (parseRotation(template.text, members).warnings.length) continue
      const bursting = detectBurstMembers(template.text, members)
      for (const cadence of [0, 1, 2] as const) {
        const rewritten = rewriteBurstRotation(
          template.text,
          members,
          Object.fromEntries(
            bursting.map((m) => [
              m.characterKey,
              { cadence, instead: m.defaultInstead },
            ])
          )
        )
        expect([
          template.id,
          parseRotation(rewritten, members).warnings,
        ]).toEqual([template.id, []])
        // (no Charged Attack or other action lost but the Bursts and their fallbacks)
        const count = (t: string) =>
          parseRotation(t, members)
            .steps.flatMap((s) => s.actions)
            .filter((a) => a.kind === 'charged').length
        if (cadence === 1) expect(count(rewritten)).toBe(count(template.text))
      }
    }
  })

  it('validates fallback actions accurately', () => {
    expect(validateInsteadAction('Zibai', 'Zibai', '').valid).toBe(true)
    expect(validateInsteadAction('Zibai', 'Zibai', 'N4').valid).toBe(true)
    expect(validateInsteadAction('Zibai', 'Zibai', 'N2 CA').valid).toBe(true)
    expect(validateInsteadAction('Zibai', 'Zibai', 'banana').valid).toBe(false)
    // (one step of the member's own: no arrow, no other member)
    expect(validateInsteadAction('Zibai', 'Zibai', 'E -> Zibai Q').valid).toBe(
      false
    )
    expect(validateInsteadAction('Zibai', 'Zibai', 'N1 2[N2 CA]').valid).toBe(
      true
    )
  })

  it('builds Cartesian scenarios with distinct ER requirements for Columbina & Zibai cadences', () => {
    const { scenarios, totalCount, truncated } = buildRotationScenarios({
      baseText: example,
      names,
      configs: [
        { characterKey: 'Columbina', cadences: [1, 2], instead: '' },
        { characterKey: 'Illuga', cadences: [1], instead: '' },
        { characterKey: 'Zibai', cadences: [1, 2], instead: 'N4' },
      ],
      baselineBurstEvery: { Columbina: 1, Illuga: 1, Zibai: 1 },
    })

    expect(totalCount).toBe(4)
    expect(truncated).toBe(false)
    expect(scenarios).toHaveLength(4)
    expect(scenarios[0].isBaseline).toBe(true)

    // Simulate all 4 scenarios and confirm ER drops significantly when bursting every 2nd rotation
    const erByScenario = scenarios.map((sc) => {
      const parsed = parseRotation(sc.text, names)
      const nth = everyNthBursts(parsed, sc.burstEvery)
      const loops = nth?.loops ?? 1
      const sim = simulateRotation({
        rotation: nth?.rotation ?? parsed,
        members: team,
        elements: Object.fromEntries(
          team.map((m) => [m, getCharEle(m)])
        ) as never,
        constellations: {},
        repeats: 4,
        keep: 'last2',
      })
      const counted = 2 * loops
      const rotTime = sim.frames / 60 / counted
      const energy = energyFromRotation(sim, team, counted, {})
      const calc = withScenarioBurstEvery(
        withRotationEnergy(
          defaultEnergyCalculator(team, rotTime),
          team,
          energy
        ),
        sc.burstEvery,
        true
      )
      const targets = calculateEnergyRecharge(team, calc).targets
      const zibaiNormals =
        sim.hits.filter((h) => h.characterKey === 'Zibai' && h.tag === 'normal')
          .length / counted
      const zibaiBursts =
        sim.hits.filter((h) => h.characterKey === 'Zibai' && h.tag === 'burst')
          .length / counted
      return {
        id: sc.id,
        rotTime,
        targets,
        zibaiNormals,
        zibaiBursts,
      }
    })

    const bothEvery = erByScenario.find(
      (x) => x.id.includes('Columbina:1') && x.id.includes('Zibai:1')
    )!
    const both2nd = erByScenario.find(
      (x) => x.id.includes('Columbina:2') && x.id.includes('Zibai:2')
    )!
    // Off-field solo-Hydro Columbina's ER drops sharply on Every 2nd rotation
    expect(both2nd.targets.Columbina!).toBeLessThan(
      bothEvery.targets.Columbina!
    )
    // Zibai's ER never increases, every 2nd Burst is skipped, and N4 fallback adds Normal hits
    expect(both2nd.targets.Zibai!).toBeLessThanOrEqual(bothEvery.targets.Zibai!)
    expect(both2nd.zibaiBursts).toBeLessThan(bothEvery.zibaiBursts)
    expect(both2nd.zibaiNormals).toBeGreaterThan(bothEvery.zibaiNormals)
  })

  it('keeps the written baseline when the ER calculator marks a written Burst unused', () => {
    const baseText = 'Columbina E Q -> Zibai E N4 Q N4 E Q'
    const { scenarios } = buildRotationScenarios({
      baseText,
      names,
      configs: [
        { characterKey: 'Columbina', cadences: [1], instead: '' },
        { characterKey: 'Zibai', cadences: [1, 0], instead: 'N4' },
      ],
      baselineBurstEvery: { Columbina: 1, Zibai: 0 },
    })
    expect(scenarios.filter((s) => s.isBaseline)).toMatchObject([
      { id: 'current', text: baseText },
    ])
    const skip = scenarios.find((s) => s.choices.Zibai?.cadence === 0)
    expect(skip?.isBaseline).toBe(false)
    expect(skip?.text).toBe('Columbina E Q -> Zibai E N4 N4 N4 E N4')
  })

  it('does not reuse the baseline when a chosen alternate Burst action is different', () => {
    const baseText = 'Zibai E N4 Q/N4'
    const { scenarios } = buildRotationScenarios({
      baseText,
      names,
      configs: [{ characterKey: 'Zibai', cadences: [2], instead: 'N1' }],
      baselineBurstEvery: { Zibai: 2 },
    })
    expect(scenarios).toMatchObject([
      { text: baseText, isBaseline: true },
      { text: 'Zibai E N4 Q/N1', isBaseline: false },
    ])
  })

  it('ranks feasible scenarios strictly above unmet ones and by descending DPS', () => {
    const ranked = rankScenarioResults([
      { id: 'unmet-high', dps: 150000, unmetCount: 1 },
      { id: 'ok-low', dps: 110000, unmetCount: 0 },
      { id: 'ok-best', dps: 125000, unmetCount: 0 },
      { id: 'errored', dps: 0, unmetCount: 0, error: 'failed' },
    ])
    expect(ranked.map((r) => r.id)).toEqual([
      'ok-best',
      'ok-low',
      'unmet-high',
      'errored',
    ])
  })
})
