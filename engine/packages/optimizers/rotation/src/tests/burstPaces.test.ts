import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BurstPaces } from '../burstPaces'
import { keepsPaces, withPaces } from '../burstPaces'
import type { RotationScore } from '../rotationCandidate'
import { ClimbSessions } from '../rotationClimbJobs'
import type { RotationSearchJob } from '../rotationRules'
import { searchRules } from '../rotationRules'
import { searchWith } from './searchWith'

const names = (keys: readonly CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const members = names(['HuTao', 'Bennett', 'Xingqiu'])
const steps = (text: string) => rotationWords(text, members)
const played = (
  dps: number,
  more: Partial<RotationScore> = {}
): RotationScore => ({ dps, time: 20, er: {}, warnings: [], ...more })

describe('how often a member is to use its Burst', () => {
  const text = 'Bennett E Q -> Xingqiu E Q? -> HuTao E 4[N2 CA D] -> Bennett'

  it('is every rotation written plain, every other one as "Q?"', () => {
    const keeps = (paces: BurstPaces) => keepsPaces(steps(text), paces)
    expect(keeps({})).toBe(true)
    expect(keeps({ Bennett: 'every', Xingqiu: 'other' })).toBe(true)
    expect(keeps({ Bennett: 'other' })).toBe(false)
    expect(keeps({ Xingqiu: 'every' })).toBe(false)
    // (it has none)
    expect(keeps({ HuTao: 'every' })).toBe(false)
    expect(keeps({ HuTao: 'other' })).toBe(false)
  })

  it.each<[string, BurstPaces, string, string]>([
    ['a plain one', { Bennett: 'other' }, 'Bennett E Q', 'Bennett E Q?'],
    ['one when ready', { Xingqiu: 'every' }, 'Xingqiu E Q?', 'Xingqiu E Q'],
    [
      'one with something in its place',
      { Xingqiu: 'every' },
      'Xingqiu E Q?/N1',
      'Xingqiu E Q',
    ],
    [
      'one with something in its place, kept',
      { Xingqiu: 'other' },
      'Xingqiu E Q?/N1',
      'Xingqiu E Q?/N1',
    ],
    ['none', { Bennett: 'every' }, 'Bennett E', 'Bennett E Q'],
    ['none, every other', { Bennett: 'other' }, 'Bennett E', 'Bennett E Q?'],
    [
      'the settings of one',
      { Bennett: 'other' },
      'Bennett E Q[movement=4] N1',
      'Bennett E Q[movement=4]? N1',
    ],
    [
      'one glued to a Skill',
      { Bennett: 'other' },
      'Bennett EQ',
      'Bennett E Q?',
    ],
  ])('writes %s so', (_, paces, before, after) => {
    const end = ' -> HuTao E 4[N2 CA D]'
    expect(wordsRotationText(withPaces(steps(before + end), paces))).toBe(
      wordsRotationText(steps(after + end))
    )
  })

  it('plays one of several every other rotation, and leaves a visit for another out', () => {
    const twice =
      'HuTao E N2 CA -> Xingqiu Q -> HuTao 4[N2 CA D] -> Bennett E Q -> Xingqiu E Q -> HuTao'
    expect(
      wordsRotationText(withPaces(steps(twice), { Xingqiu: 'other' }))
    ).toBe(
      'HuTao E N2 CA -> Xingqiu Q? -> HuTao 4[N2 CA D] -> Bennett E Q -> Xingqiu E -> HuTao'
    )
    const alone =
      'Xingqiu E Q -> HuTao E N2 CA -> Xingqiu Q -> HuTao 4[N2 CA D] -> Bennett E Q -> Xingqiu'
    expect(
      wordsRotationText(withPaces(steps(alone), { Xingqiu: 'other' }))
    ).toBe('Xingqiu E Q? -> HuTao E N2 CA 4[N2 CA D] -> Bennett E Q -> Xingqiu')
  })

  it('changes nothing else, and nothing that is so already', () => {
    const own = steps(text)
    expect(withPaces(own, {})).toEqual(own)
    expect(withPaces(own, { Bennett: 'every', Xingqiu: 'other' })).toEqual(own)
  })
})

describe('a search told how often members use their Bursts', () => {
  const job = (more: Partial<RotationSearchJob>): RotationSearchJob => ({
    members,
    main: 'HuTao',
    starts: ['Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA D] Q -> Bennett'],
    fromKits: true,
    base: played(100),
    ...more,
  })
  const bursts: BurstPaces = { Bennett: 'other', HuTao: 'every' }

  it('starts from rotations that do, and changes them to such ones only', () => {
    const { rules, starts } = searchRules(job({ bursts }))
    expect(starts.length).toBeGreaterThan(5)
    for (const start of starts.flat()) {
      expect(keepsPaces(start, bursts)).toBe(true)
      expect(rules.allowed(start)).toBe(true)
    }
    const { rules: free, starts: usual } = searchRules(job({}))
    expect(usual.flat().some((s) => !keepsPaces(s, bursts))).toBe(true)
    const [[first]] = usual
    expect(free.allowed(first)).toBe(true)
    expect(rules.allowed(first)).toBe(false)
  })

  it('leaves the one written as it is where only that is changed', () => {
    const [text] = job({}).starts
    const only = {
      order: true,
      visits: true,
      attacks: true,
      actions: true,
      cadence: false,
    }
    const { starts } = searchRules(
      job({ bursts, only, written: { text, score: played(100) } })
    )
    expect(starts.flat().map(wordsRotationText)).toContain(text)
  })

  it('gives out likely ones that do', () => {
    const sessions = new ClimbSessions()
    sessions.start(1, { starts: { members, main: 'HuTao', bursts } }, 8)
    const { plays } = sessions.turn(1, { played: [] })
    expect(plays).toHaveLength(8)
    for (const { text } of plays)
      expect(keepsPaces(steps(text), bursts)).toBe(true)
  })

  it('finds the best of those, whatever another pace is worth', async () => {
    const { best, plays } = await searchWith(
      ({ text }) =>
        played(
          100 +
            (keepsPaces(steps(text), { Bennett: 'every' }) ? 50 : 0) +
            (text.match(/CA/g)?.length ?? 0)
        ),
      { job: job({ bursts }) }
    )
    expect(plays.length).toBeGreaterThan(100)
    expect(best.length).toBeGreaterThan(1)
    for (const { text } of [...plays, ...best])
      expect(keepsPaces(steps(text), bursts)).toBe(true)
  })
})
