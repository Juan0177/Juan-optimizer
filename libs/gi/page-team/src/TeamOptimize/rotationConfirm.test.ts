import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { expect, it } from 'vitest'
import { kqmExactDps } from './rotationConfirm'

it("a KQM result's DPS: its exact time, else its rounded one, else the team's rotation time", () => {
  const of = (played: KqmResult['played']) =>
    ({ after: { total: 600_000 }, played }) as unknown as KqmResult
  expect(
    kqmExactDps(of({ attacks: {}, exactTime: 20, rotationTime: 20.1 }))
  ).toBe(30_000)
  expect(kqmExactDps(of({ attacks: {}, rotationTime: 24 }))).toBe(25_000)
  // (a play without a time of its own: the team's, as the KQM tab shows it; was 0 DPS)
  expect(kqmExactDps(of({ attacks: {} }), 30)).toBe(20_000)
  expect(kqmExactDps(of(undefined), 30)).toBe(20_000)
  expect(kqmExactDps(of(undefined))).toBe(0)
})
