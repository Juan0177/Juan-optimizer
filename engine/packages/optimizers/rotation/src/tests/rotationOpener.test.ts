import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { allRotationEdits } from '../rotationEdits'
import {
  openerPlan,
  searchOpeners,
  withoutBursts,
} from '../rotationOpenerSearch'
import type { RotationScorer } from '../rotationSearchPool'
import type { OpenerPlay } from '../rotationSearchScore'

const names = (['Bennett', 'Xiangling'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const text = 'Bennett E Q -> Xiangling Q E N3 -> Bennett'

/** (Xiangling's Skill first in the opener funnels her particles: 105; a dash warns) */
const scorer =
  (plays: OpenerPlay[]): RotationScorer =>
  async (texts, _stop, opener) => {
    plays.push(opener!)
    return texts.map(
      (): RotationScore => ({
        dps: opener!.text.startsWith('Xiangling E') ? 105 : 100,
        time: 20,
        er: {},
        warnings: /\bD\b/.test(opener!.text) ? ['dash'] : [],
      })
    )
  }

describe('a rotation’s opener', () => {
  it('without its Bursts when none is written, a step that was only one left out', () => {
    const steps = rotationWords(
      'Bennett Q -> Xiangling E Q N3 -> Bennett',
      names
    )
    expect(wordsRotationText(withoutBursts(steps))).toBe('Xiangling E N3')
  })
  it('searched for, the rotation kept: a better one found, one that warns left out', async () => {
    const plays: OpenerPlay[] = []
    const result = await searchOpeners({
      text,
      opener: '',
      members: names,
      score: scorer(plays),
      estimate: (s) => s.dps,
      kinds: allRotationEdits,
      deadline: Date.now() + 60_000,
    })
    expect(result?.from).toBe('Bennett E -> Xiangling E N3')
    expect(result?.best).toMatch(/^Xiangling E/)
    expect(result?.gain).toBeCloseTo(0.05)
    expect(result?.best).not.toMatch(/\bD\b/)
    expect(plays.every((p) => p.text !== '' && !p.counted)).toBe(true)
  })
  it('counted from the start: from the rotation as it plays first, counted as the first rotation', async () => {
    const plays: OpenerPlay[] = []
    const result = await searchOpeners({
      text,
      opener: '',
      counted: true,
      fromLoop: true,
      members: names,
      score: scorer(plays),
      estimate: (s) => s.dps,
      kinds: allRotationEdits,
      deadline: Date.now() + 60_000,
    })
    expect(result?.from).toBe('Bennett E Q -> Xiangling Q E N3')
    expect(result?.best).toMatch(/^Xiangling E/)
    expect(plays.every((p) => p.counted)).toBe(true)
  })
  it('counted from the start with a short opener written: it also grows into a whole first rotation', async () => {
    const plays: OpenerPlay[] = []
    // (only a first rotation that plays the loop's turns after the opener scores higher)
    const score: RotationScorer = async (texts, _stop, opener) => {
      plays.push(opener!)
      return texts.map(
        (): RotationScore => ({
          dps: /Xiangling Q E N3/.test(opener!.text) ? 110 : 100,
          time: 20,
          er: {},
          warnings: [],
        })
      )
    }
    const tried: string[] = []
    const result = await searchOpeners({
      text,
      opener: 'Bennett E',
      counted: true,
      fromLoop: true,
      members: names,
      score,
      estimate: (s) => s.dps,
      kinds: allRotationEdits,
      deadline: Date.now() + 60_000,
      onTrying: (o) => tried.push(o),
    })
    expect(result?.from).toBe('Bennett E')
    // (each opener played is shown as it plays)
    expect(tried).toEqual(plays.map((p) => p.text))
    expect(plays.map((p) => p.text)).toContain(
      'Bennett E -> Bennett E Q -> Xiangling Q E N3'
    )
    expect(plays.map((p) => p.text)).toContain(
      'Bennett E Q -> Xiangling Q E N3'
    )
    expect(result?.gain).toBeCloseTo(0.1)
    expect(plays.every((p) => p.counted)).toBe(true)
  })
  it('counted from the start with a setup written: it also tries whole first rotations, counted (turning the opener counted)', async () => {
    const plays: OpenerPlay[] = []
    const score: RotationScorer = async (texts, _stop, opener) => {
      plays.push(opener!)
      return texts.map(
        (): RotationScore => ({
          dps:
            opener!.counted && /Xiangling Q E N3/.test(opener!.text)
              ? 110
              : 100,
          time: 20,
          er: {},
          warnings: [],
        })
      )
    }
    const result = await searchOpeners({
      text,
      opener: 'Bennett E',
      counted: false,
      fromLoop: true,
      members: names,
      score,
      estimate: (s) => s.dps,
      kinds: allRotationEdits,
      deadline: Date.now() + 60_000,
    })
    expect(plays[0]).toEqual({ text: 'Bennett E', counted: false })
    expect(plays).toContainEqual({
      text: 'Bennett E -> Bennett E Q -> Xiangling Q E N3',
      counted: true,
    })
    // (the setup's own changes stay a setup)
    expect(
      plays.filter((p) => !p.counted).every((p) => p.text.startsWith('Bennett'))
    ).toBe(true)
    expect(result?.bestCounted).toBe(true)
    expect(result?.gain).toBeCloseTo(0.1)
  })
  it('the steady pace: a setup is only searched from itself', async () => {
    const plays: OpenerPlay[] = []
    await searchOpeners({
      text,
      opener: 'Bennett E',
      members: names,
      score: scorer(plays),
      estimate: (s) => s.dps,
      kinds: allRotationEdits,
      deadline: Date.now() + 60_000,
    })
    expect(plays.every((p) => !p.counted)).toBe(true)
    expect(plays.map((p) => p.text)).not.toContain(
      'Bennett E Q -> Xiangling Q E N3'
    )
  })
})

describe('when a search looks for a better opener', () => {
  const first6 = { edits: {}, rotations: 6 }
  it('counted from the start: the first rotation is its own, counted', () => {
    expect(openerPlan(first6, '', false)).toEqual({
      counted: true,
      fromLoop: true,
    })
    // (a setup written and not counted stays a setup)
    expect(openerPlan(first6, 'Bennett E', false)).toEqual({
      counted: false,
      fromLoop: true,
    })
    expect(
      openerPlan({ ...first6, countOpener: true }, 'Bennett E', false)
    ).toEqual({ counted: true, fromLoop: true })
  })
  it('the steady pace: with one written or from no energy, before the rotations', () => {
    expect(openerPlan({ edits: {} }, '', false)).toBeUndefined()
    expect(openerPlan({ edits: {} }, 'Bennett E', false)).toEqual({
      counted: false,
      fromLoop: false,
    })
    expect(openerPlan({ edits: {} }, '', true)).toEqual({
      counted: false,
      fromLoop: false,
    })
  })
})
