import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationCandidate, RotationScore } from '../rotationCandidate'
import { rotationDiagnostics } from '../rotationDiagnostics'
import {
  diverseBeam,
  rotationChanges,
  rotationPlan,
  simplestFirst,
} from '../rotationDiversity'
import {
  allRotationEdits,
  type RotationEditKinds,
  rotationEdits,
} from '../rotationEdits'
import {
  buffOrderMove,
  cadenceMoves,
  funnelMoves,
  stallMoves,
} from '../rotationMacroEdits'
import type { RotationProfile } from '../rotationProfile'
import type { RotationSearchProgress } from '../rotationSearch'
import { searchRotations } from '../rotationSearch'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const team = names(['Bennett', 'Xiangling', 'KaedeharaKazuha', 'HuTao'])
const words = (text: string) => rotationWords(text, team)
const texts = (moves: ReturnType<typeof cadenceMoves>) =>
  moves.map(wordsRotationText)

const profile = (more: Partial<RotationProfile> = {}): RotationProfile => ({
  field: { Bennett: 3, Xiangling: 3, KaedeharaKazuha: 2, HuTao: 12 },
  damage: { Bennett: 0.05, Xiangling: 0.3, KaedeharaKazuha: 0.1, HuTao: 0.55 },
  bursts: {
    Bennett: { seconds: 1.5, damage: 0.01 },
    Xiangling: { seconds: 1.2, damage: 0.25 },
    HuTao: { seconds: 1.4, damage: 0.08 },
  },
  buffs: { Bennett: 12, KaedeharaKazuha: 8, Xiangling: 10, HuTao: 9 },
  catches: { Bennett: { HuTao: 100 }, KaedeharaKazuha: { HuTao: 100 } },
  ...more,
})

describe('what holds a rotation back', () => {
  const score: RotationScore = {
    dps: 100,
    time: 20,
    er: { Xiangling: 220, Bennett: 160 },
    warnings: [],
    waits: [
      { label: 'Bennett E', seconds: 0.8 },
      { label: 'swap HuTao', seconds: 0.6 },
      { label: 'Xiangling Q', seconds: 0.2 },
    ],
    profile: profile(),
  }
  const diagnostics = rotationDiagnostics(score, {
    prices: {
      Xiangling: { roll: 1, er: 5, floor: 120 },
      Bennett: { roll: 1, er: 5, floor: 150 },
    },
  })!
  it('the carry: the biggest share of the damage', () => {
    expect(diagnostics.carry).toBe('HuTao')
  })
  it('waits of half a second or more, the longest first, swaps without an action', () => {
    expect(diagnostics.stalls).toEqual([
      { characterKey: 'Bennett', action: 'E', seconds: 0.8 },
      { characterKey: 'HuTao', seconds: 0.6 },
    ])
  })
  it('a costly need, with the members whose particles go elsewhere', () => {
    // (Xiangling: 100 over her floor is 20 rolls, 20 DPS of 100; Bennett: 2 of 100)
    expect(diagnostics.bottlenecks.map((b) => b.characterKey)).toEqual([
      'Xiangling',
      'Bennett',
    ])
    expect(diagnostics.bottlenecks[0].batteries).toEqual([
      'Bennett',
      'KaedeharaKazuha',
    ])
  })
  it('Bursts that take time for little damage, the carry’s never', () => {
    expect(diagnostics.costlyBursts.map((b) => b.characterKey)).toEqual([
      'Bennett',
    ])
  })
  it('members by their longest buff, the carry last', () => {
    expect(diagnostics.buffOrder).toEqual([
      'Bennett',
      'Xiangling',
      'KaedeharaKazuha',
      'HuTao',
    ])
  })
  it('none without a profile', () => {
    expect(rotationDiagnostics({ ...score, profile: undefined })).toBe(
      undefined
    )
  })
})

describe('the moves a diagnosis suggests', () => {
  const seed = words(
    'Bennett E Q -> Xiangling Q E -> Kazuha E P -> HuTao E 3[N2 CA] Q -> Bennett'
  )
  it('Burst cadences: when ready, left out, every rotation; the carry’s with its attack instead', () => {
    const moves = texts(cadenceMoves(seed, 'HuTao'))
    expect(moves).toContain(
      'Bennett E Q? -> Xiangling Q E -> Kazuha E P -> HuTao E 3[N2 CA] Q -> Bennett'
    )
    expect(moves).toContain(
      'Bennett E -> Xiangling Q E -> Kazuha E P -> HuTao E 3[N2 CA] Q -> Bennett'
    )
    expect(
      texts(cadenceMoves(words('Bennett Q? -> HuTao E N2 CA Q'), 'HuTao'))
    ).toContain('Bennett Q -> HuTao E N2 CA Q')
    expect(
      texts(cadenceMoves(words('Bennett E -> HuTao E N2 CA Q'), 'HuTao'))
    ).toContain('Bennett E -> HuTao E N2 CA Q?/N2')
  })
  it('a step that was only the Burst is left out, and the loop back goes to the new first', () => {
    const moves = texts(
      cadenceMoves(
        words('Bennett Q -> Xiangling E Q -> HuTao E N2 CA -> Bennett'),
        'HuTao'
      )
    )
    expect(moves).toContain('Xiangling E Q -> HuTao E N2 CA -> Xiangling')
  })
  it('never a cadence set by hand', () => {
    const moves = texts(cadenceMoves(seed, 'HuTao', ['Bennett']))
    expect(moves.every((t) => t.startsWith('Bennett E Q ->'))).toBe(true)
  })
  it('particles funneled: the battery played right before, or back for its Skill', () => {
    const moves = texts(
      funnelMoves(
        seed,
        [
          {
            characterKey: 'HuTao',
            cost: 0.1,
            batteries: ['Xiangling'],
            missesOwn: false,
          },
        ],
        allRotationEdits
      )
    )
    expect(moves).toContain(
      'Bennett E Q -> Kazuha E P -> Xiangling Q E -> HuTao E 3[N2 CA] Q -> Bennett'
    )
    expect(moves).toContain(
      'Bennett E Q -> Xiangling Q E -> Kazuha E P -> Xiangling E -> HuTao E 3[N2 CA] Q -> Bennett'
    )
  })
  it('the steps in buff order, the carry last', () => {
    const moved = buffOrderMove(seed, [
      'Xiangling',
      'Bennett',
      'KaedeharaKazuha',
      'HuTao',
    ])!
    expect(wordsRotationText(moved)).toBe(
      'Xiangling Q E -> Bennett E Q -> Kazuha E P -> HuTao E 3[N2 CA] Q -> Xiangling'
    )
    expect(
      buffOrderMove(seed, ['Bennett', 'Xiangling', 'KaedeharaKazuha', 'HuTao'])
    ).toBe(undefined)
  })
  it('a Skill waited for, used only when ready', () => {
    expect(
      texts(
        stallMoves(seed, [{ characterKey: 'Bennett', action: 'E', seconds: 1 }])
      )
    ).toEqual([
      'Bennett E? Q -> Xiangling Q E -> Kazuha E P -> HuTao E 3[N2 CA] Q -> Bennett',
    ])
  })
})

describe('a kit’s two-action word', () => {
  it('never makes two cancels in a row ("CA[cancel] D D")', () => {
    const members = names(['Arlecchino', 'Bennett'])
    const vocabulary = { Arlecchino: ['CA[cancel] D', 'CA', 'D'] }
    const edits = (text: string) =>
      rotationEdits(rotationWords(text, members), vocabulary).map(
        wordsRotationText
      )
    expect(
      edits('Bennett E Q -> Arlecchino E N2 CA D N3').some((t) =>
        /CA\[cancel\] D D/.test(t)
      )
    ).toBe(false)
    expect(edits('Bennett E Q -> Arlecchino E N2 CA N3')).toContain(
      'Bennett E Q -> Arlecchino E N2 CA[cancel] D N3'
    )
  })
})

describe('plans, and the rotations a round climbs from', () => {
  const candidate = (text: string, estimate: number): RotationCandidate => ({
    text,
    estimate,
    dps: estimate,
    time: 20,
    er: {},
    warnings: [],
  })
  const planOf = (c: RotationCandidate) => rotationPlan(words(c.text))
  it('a plan is the order and each member’s Burst cadence', () => {
    expect(
      rotationPlan(words('Bennett E Q -> HuTao E N2 CA Q -> Bennett'))
    ).toBe(rotationPlan(words('Bennett Q E -> HuTao E 4[N2 CA] Q')))
    expect(rotationPlan(words('Bennett E Q? -> HuTao E N2 CA Q'))).not.toBe(
      rotationPlan(words('Bennett E Q -> HuTao E N2 CA Q'))
    )
  })
  it('at most a few of one plan, the rest of the best when there are fewer plans', () => {
    const pool = [
      candidate('Bennett E Q -> HuTao E N2 CA Q', 110),
      candidate('Bennett Q E -> HuTao E N2 CA Q', 109),
      candidate('Bennett E Q -> HuTao E N1 CA Q', 108),
      candidate('HuTao E N2 CA Q -> Bennett E Q', 100),
    ]
    expect(diverseBeam(pool, 3, 2, planOf).map((c) => c.estimate)).toEqual([
      110, 109, 100,
    ])
    expect(diverseBeam(pool, 4, 1, planOf).map((c) => c.estimate)).toEqual([
      110, 100, 109, 108,
    ])
  })
  it('of rotations tied with the best, the simplest first', () => {
    const ranked = [
      candidate('Bennett E Q -> HuTao E 3[N2 CA] N1 Q', 100.1),
      candidate('Bennett E Q -> HuTao E 3[N2 CA] Q', 100),
      candidate('Bennett E -> HuTao Q', 90),
    ]
    expect(simplestFirst(ranked, (c) => words(c.text))[0]).toBe(ranked[1])
  })
  it('what a rotation changes from yours', () => {
    const changes = rotationChanges(
      {
        steps: words('Bennett E Q -> HuTao E 3[N2 CA] Q'),
        er: { Bennett: 180 },
      },
      {
        steps: words('HuTao E 4[N2 CA] Q -> Bennett E Q?'),
        er: { Bennett: 140 },
      }
    )
    expect(changes).toEqual([
      { kind: 'order' },
      { kind: 'cadence', characterKey: 'Bennett', from: 'Q', to: 'Q?' },
      { kind: 'attacks', characterKey: 'HuTao' },
      { kind: 'er', characterKey: 'Bennett', from: 180, to: 140 },
    ])
  })
})

describe('the first round: the starts and the diagnosed moves', () => {
  const members = names(['Bennett', 'HuTao'])
  // (Bennett's Burst every 2nd frees time: 104; the start given is better still: 110)
  const score = async (list: string[]) =>
    list.map((text): RotationScore => {
      const optional = /Bennett[^>]*Q\?/.test(text)
      return {
        dps: text.includes('4[N2 CA]') ? 110 : optional ? 104 : 100,
        time: 20,
        er: { Bennett: optional ? 120 : 180 },
        warnings: [],
        profile: profile({
          field: { Bennett: 2, HuTao: 18 },
          damage: { Bennett: 0.02, HuTao: 0.98 },
          bursts: { Bennett: { seconds: 1.5, damage: 0.01 } },
          buffs: { Bennett: 12 },
          catches: {},
        }),
      }
    })
  it('plays them first, and the climb goes on from them', async () => {
    const reports: RotationSearchProgress[] = []
    const result = await searchRotations({
      seed: 'Bennett E Q -> HuTao E 3[N2 CA] Q',
      starts: ['Bennett E Q -> HuTao E 4[N2 CA] Q'],
      members,
      score,
      deadline: Date.now() + 60_000,
      maxRounds: 1,
      onProgress: (p) => reports.push(p),
    })
    const first = reports.filter((p) => p.round === 1)
    expect(first.every((p) => p.stage === 'macro')).toBe(true)
    const played = first.at(-1)!.top.map((c) => c.text)
    expect(played).toContain('Bennett E Q -> HuTao E 4[N2 CA] Q')
    expect(played).toContain('Bennett E Q? -> HuTao E 3[N2 CA] Q')
    expect(result.best[0].dps).toBe(110)
    expect(reports.some((p) => p.stage === 'climb')).toBe(true)
  })

  it('plays only the starts that change what the search may change', async () => {
    const played = async (kinds: Partial<RotationEditKinds>) => {
      const texts = new Set<string>()
      await searchRotations({
        seed: 'Bennett E Q -> HuTao E 3[N2 CA] Q',
        starts: [
          'HuTao E 3[N2 CA] Q -> Bennett E Q',
          'Bennett E Q -> HuTao E 4[N2 CA] Q',
          'Bennett E Q -> HuTao E 3[N2 CA] Q -> Bennett E',
          'Bennett Q -> HuTao E 3[N2 CA] Q',
        ],
        members,
        score: async (list) => {
          for (const t of list) texts.add(t)
          return score(list)
        },
        deadline: Date.now() + 60_000,
        maxRounds: 1,
        kinds: { ...allRotationEdits, ...kinds },
      })
      return texts
    }
    // (player report: Order switched off, the search still offered another order)
    const noOrder = await played({ order: false, visits: false })
    expect(noOrder).not.toContain('HuTao E 3[N2 CA] Q -> Bennett E Q')
    expect(noOrder).not.toContain(
      'Bennett E Q -> HuTao E 3[N2 CA] Q -> Bennett E'
    )
    expect(noOrder).toContain('Bennett E Q -> HuTao E 4[N2 CA] Q')
    const onlyOrder = await played({
      visits: false,
      attacks: false,
      actions: false,
      cadence: false,
    })
    expect(onlyOrder).toContain('HuTao E 3[N2 CA] Q -> Bennett E Q')
    expect(onlyOrder).not.toContain('Bennett E Q -> HuTao E 4[N2 CA] Q')
    expect(onlyOrder).not.toContain('Bennett Q -> HuTao E 3[N2 CA] Q')
  })
})
