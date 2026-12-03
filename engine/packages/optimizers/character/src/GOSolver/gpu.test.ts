import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { dynRead, max, prod, sum } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { testing } from './gpu.js'

const { shaderSource } = testing

describe('WebGPU shader', () => {
  // a team's damage sums every attack of a long rotation: Metal rejects an expression nested
  // more than 256 levels, and the search went to the CPU (seconds per search)
  it('computes a long sum or max in steps of at most 64 operands', () => {
    const attacks = Array.from({ length: 300 }, (_, i) =>
      prod(i + 1, dynRead('atk'))
    )
    const src = shaderSource(
      [sum(...attacks), max(...attacks)],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    const statements = src.split(';')
    const most = (re: RegExp) =>
      Math.max(...statements.map((s) => s.match(re)?.length ?? 0))
    expect(most(/\+/g)).toBeLessThanOrEqual(64)
    expect(most(/max\(/g)).toBeLessThanOrEqual(64)
  })

  // a sweep of more than 2^32 matching builds would wrap the count past 0, under the cap, and its
  // overflow (the CPU's turn) would be missed
  it('counts candidates only while under their cap, so the count never wraps', () => {
    const src = shaderSource(
      [prod(2, dynRead('atk')), dynRead('atk')],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    const adds = [...src.matchAll(/atomicAdd\(&CNT\[0\]/g)].map((m) => m.index!)
    expect(adds.length).toBeGreaterThan(0)
    for (const at of adds)
      expect(src.slice(Math.max(0, at - 160), at)).toContain(
        'atomicLoad(&CNT[0]) <= P.cap'
      )
  })

  // its own names (set counts c0…c4, rows w0…w4) must not hide the formula's
  it('names the steps of a long sum apart from its own variables', () => {
    const attacks = Array.from({ length: 400 }, (_, i) =>
      prod(i + 1, dynRead('atk'))
    )
    const src = shaderSource(
      [sum(...attacks), dynRead('atk')],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      { rainbow: 0b111110, maskOffset: 0 },
      0
    )!
    const names = [...src.matchAll(/let (\w+)/g)].map((m) => m[1])
    const steps = names.filter((n) => /^ws\d+$/.test(n))
    const own = new Set(names.filter((n) => !/^ws\d+$/.test(n)))
    expect(steps.length).toBeGreaterThan(4)
    expect(new Set(steps).size).toBe(steps.length)
    expect(steps.filter((n) => own.has(n))).toEqual([])
  })

  it('selects mixed-piece mask dynamically from Params uniforms so pipelines are reusable across set rules', () => {
    const source = (rules: {
      rainbow: number
      noFour?: number
      maskOffset: number
    }) =>
      testing.shaderSource(
        [dynRead('atk')],
        [],
        ['atk'],
        {
          base: {},
          values: Object.fromEntries(
            allArtifactSlotKeys.map((slot) => [slot, []])
          ) as never,
        },
        undefined,
        rules,
        0
      )!
    const twoTwo = source({
      rainbow: 0b111111,
      noFour: 0b111100,
      maskOffset: 0,
    })
    const same = source({
      rainbow: 0b11,
      noFour: 0b11,
      maskOffset: 42,
    })
    expect(twoTwo).toContain(
      'let rbm = select(P.noFour, P.rainbow, max(max(c0, c1), max(max(c2, c3), c4)) >= 4u);'
    )
    expect(twoTwo).toContain('(((rbm >> rb)')
    expect(twoTwo).toBe(same)
  })

  it('uses direct monotone scaling for constant-factor interval products', () => {
    const src = shaderSource(
      [prod(2.5, dynRead('atk'))],
      [],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    expect(src).not.toContain('min(min(')
    expect(src).toContain('2.5*h0')
    // only the high end is checked
    expect(src).not.toContain('2.5*l0')
  })
})
