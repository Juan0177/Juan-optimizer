/**
 * Rotation text made at random (seeded): the parser, the writer's colours, a search's words and
 * the player take anything typed without throwing, in time linear in its length, and text made
 * only of known actions reads and plays back as written.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { rotationRandom } from '../../random'
import { rotationSpans } from '../../rotationSpans'
import { rotationWords, wordsRotationText } from '../../rotationWords'
import { simulateRotation } from '../../simulate'
import { constellationsOf, elementsOf, names } from '../kit'

const MEMBERS: CharacterKey[] = [
  'Bennett',
  'Xiangling',
  'Xingqiu',
  'KaedeharaKazuha',
]
const NAMES = ['Bennett', 'Xiangling', 'Xingqiu', 'Kazuha', 'ben', 'xq']
const ACTIONS = [
  'E',
  'Q',
  'hE',
  'N1',
  'N2',
  'N3',
  'N4',
  'CA',
  'D',
  'J',
  'W1',
  'W0.5',
  'W30f',
]
const FORMS = [
  'E?',
  'Q?',
  'Q?/N2',
  'E/N1',
  '[Q? N1 : N2]',
  '[Q E]?/[N2]',
  '2[N2 CA]',
  '3N1',
  '(a note)',
  'E!',
]
const JUNK = [
  '/',
  ':',
  '?',
  '[',
  ']',
  '(',
  ')',
  '!',
  '->',
  ',',
  '>',
  '2',
  '99',
  'xyz',
  '　',
  '​',
  'Q??',
  '[[',
  '((',
  'W',
  'OUT',
  'E+5',
  '2[',
  'Q/[',
  '[Q N1]?/',
  'W999',
  '→',
  '\n',
]

const pick = <T>(r: () => number, xs: readonly T[]) =>
  xs[Math.floor(r() * xs.length)]

/** Anything: names, actions, forms and stray signs in any order */
function anyText(r: () => number, words: number) {
  const out: string[] = []
  for (let i = 0; i < words; i++) {
    const kind = r()
    out.push(
      kind < 0.15
        ? pick(r, NAMES)
        : kind < 0.55
          ? pick(r, ACTIONS)
          : kind < 0.75
            ? pick(r, FORMS)
            : pick(r, JUNK)
    )
  }
  return out.join(r() < 0.5 ? ' ' : '')
}

/** Steps of known actions only, each member's name first */
function knownSteps(r: () => number) {
  return Array.from({ length: 1 + Math.floor(r() * 5) }, () => ({
    member: pick(r, MEMBERS),
    actions: Array.from({ length: 1 + Math.floor(r() * 5) }, () =>
      pick(r, ACTIONS)
    ),
  }))
}

const team = names(MEMBERS)

describe('rotation text typed at random', () => {
  it.each(
    Array.from({ length: 300 }, (_, seed) => seed)
  )('is read without throwing, its pieces in order inside the text: seed %i', (seed) => {
    const r = rotationRandom(seed)
    const text = anyText(r, 1 + Math.floor(r() * 40))
    const parsed = parseRotation(text, team)
    for (const step of parsed.steps)
      for (const a of step.actions) expect(typeof a.text).toBe('string')
    let end = 0
    for (const span of rotationSpans(text, team)) {
      expect(span.from, JSON.stringify(text)).toBeGreaterThanOrEqual(end)
      expect(span.to).toBeGreaterThanOrEqual(span.from)
      expect(span.to).toBeLessThanOrEqual(text.length)
      end = span.to
    }
    rotationWords(text, team)
  })

  it('reads a long run of stray signs in time linear in its length', () => {
    const r = rotationRandom(1)
    const time = (words: number) => {
      const text = anyText(r, words)
      const t = performance.now()
      parseRotation(text, team)
      rotationSpans(text, team)
      return performance.now() - t
    }
    time(200)
    const short = Math.max(time(500), 1)
    const long = time(5000)
    expect(long).toBeLessThan(Math.max(30 * short, 500))
  })

  it.each(
    Array.from({ length: 40 }, (_, seed) => seed)
  )('plays without throwing, every hit inside the play: seed %i', (seed) => {
    const r = rotationRandom(1000 + seed)
    const text = anyText(r, 1 + Math.floor(r() * 25))
    const sim = simulateRotation({
      rotation: parseRotation(text, team),
      members: MEMBERS,
      elements: elementsOf(MEMBERS),
      constellations: constellationsOf(MEMBERS),
      repeats: 1,
      keep: 'all',
    })
    expect(Number.isFinite(sim.frames)).toBe(true)
    for (const h of sim.hits)
      expect(Number.isFinite(h.t) && h.t >= 0, JSON.stringify(text)).toBe(true)
  })
})

describe('rotation text of known actions only', () => {
  it.each(
    Array.from({ length: 100 }, (_, seed) => seed)
  )('reads back as written, with no warning: seed %i', (seed) => {
    const steps = knownSteps(rotationRandom(5000 + seed))
    const text = steps
      .map((s) => [s.member, ...s.actions].join(' '))
      .join(' -> ')
    const parsed = parseRotation(text, team)
    expect(parsed.warnings).toEqual([])
    expect(parsed.steps.map((s) => s.characterKey)).toEqual(
      steps.map((s) => s.member)
    )
    expect(parsed.steps.map((s) => s.actions.map((a) => a.text))).toEqual(
      steps.map((s) => s.actions)
    )
    expect(wordsRotationText(rotationWords(text, team))).toBe(text)
  })
})
