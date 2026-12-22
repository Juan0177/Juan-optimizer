import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmArtData,
  kqmWeaponData,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { evaluateTeamNodes } from '@genshin-optimizer/engine/optimizers/team'
import {
  parseRotation,
  rotationAttacks,
  rotationWords,
  simulateRotation,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { RotationDamageCache } from '@genshin-optimizer/engine/team'
import {
  rotationDamage,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import {
  allRotationEdits,
  fieldAttacks,
  holdsSkill,
  mainMember,
  normalStringLength,
  rotationEdits,
  rotationGuard,
  rotationVocabulary,
  stepOrders,
} from '../rotationEdits'
import type { RotationScore, RotationSearchProgress } from '../rotationSearch'
import {
  candidateRank,
  RECENT_SHOWN,
  energyFits,
  type RotationScorer,
  searchRotations,
} from '../rotationSearch'
import { erCostOf } from '../rotationSearchEr'
import { jitterSwapOffsets } from '../rotationSearchPool'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

describe('a rotation as words', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha'])
  it('one action a word: glued ones apart, groups kept whole', () => {
    const steps = rotationWords(
      'Furina EQ -> Kazuha E P (a note) -> Neuvillette 3[CA J] 2N3CA N1 -> Furina',
      members
    )
    expect(steps.map((s) => [s.characterKey, s.name, s.words])).toEqual([
      ['Furina', 'Furina', ['E', 'Q']],
      ['KaedeharaKazuha', 'Kazuha', ['E', 'P']],
      ['Neuvillette', 'Neuvillette', ['3[CA J]', '2[N3 CA]', 'N1']],
      ['Furina', 'Furina', []],
    ])
    expect(wordsRotationText(steps)).toBe(
      'Furina E Q -> Kazuha E P -> Neuvillette 3[CA J] 2[N3 CA] N1 -> Furina'
    )
  })
  it('field attacks count a group’s repeats', () => {
    expect(fieldAttacks(['E', '3[CA J]', '2[N3 CA]', 'N1', 'Q'])).toBe(8)
  })
})

describe('the rotations one change away', () => {
  const members = names(['Furina', 'Neuvillette'])
  const steps = rotationWords(
    'Furina E Q -> Neuvillette 2[N3 CA] -> Furina',
    members
  )
  const texts = rotationEdits(steps, { Furina: ['D'] }).map(wordsRotationText)
  it('steps swapped, the loop back kept last and to whoever plays first', () => {
    expect(texts).toContain('Neuvillette 2[N3 CA] -> Furina E Q -> Neuvillette')
    for (const t of texts) {
      const parts = t.split(' -> ')
      expect(parts.at(-1)).toBe(parts[0].split(' ')[0])
    }
  })
  it('words left out, swapped and added', () => {
    expect(texts).toContain('Furina Q -> Neuvillette 2[N3 CA] -> Furina')
    expect(texts).toContain('Furina Q E -> Neuvillette 2[N3 CA] -> Furina')
    expect(texts).toContain('Furina E D Q -> Neuvillette 2[N3 CA] -> Furina')
  })
  it('a group repeated once more or less, and its own words changed', () => {
    expect(texts).toContain('Furina E Q -> Neuvillette 3[N3 CA] -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette N3 CA -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette 2[N2 CA] -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette 2[CA N3] -> Furina')
  })
  it('a step keeps one word', () => {
    const one = rotationWords('Furina E -> Neuvillette CA', members)
    expect(
      rotationEdits(one, {})
        .map(wordsRotationText)
        .some((t) => /Furina\s*->/.test(t))
    ).toBe(false)
  })
})

describe('the members’ order and visits (a player request)', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha', 'Xianyun'])
  const steps = rotationWords(
    'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina',
    members
  )
  const vocabulary = rotationVocabulary(steps)
  const texts = (kinds = allRotationEdits) =>
    rotationEdits(steps, vocabulary, kinds).map(wordsRotationText)
  it('a Normal Attack string at any length in one step, inside a repeated group too', () => {
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N1 CA] -> Furina'
    )
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N2 CA] -> Furina'
    )
    // (her string has 3 hits: a longer one only starts it over)
    expect(texts()).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N6 CA] -> Furina'
    )
  })
  it('a step moved anywhere: a support played right before the member who catches its particles', () => {
    expect(texts()).toContain(
      'Kazuha E P -> Xianyun E -> Furina E Q -> Neuvillette 2[N3 CA] -> Kazuha'
    )
    expect(texts()).toContain(
      'Xianyun E -> Furina E Q -> Kazuha E P -> Neuvillette 2[N3 CA] -> Xianyun'
    )
    // (the loop back follows whoever plays first: no swap to the old first member at the end)
    for (const t of texts()) {
      const parts = t.split(' -> ')
      expect(parts.at(-1)).toBe(parts[0].split(' ')[0])
    }
  })
  it('a member back on the field for a Skill or Burst, to refresh a buff', () => {
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Furina E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Kazuha E -> Furina'
    )
    // (no second Burst for a member that has one: it would wait out its cooldown)
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Kazuha Q -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(texts()).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Furina Q -> Neuvillette 2[N3 CA] -> Furina'
    )
    // (never next to its own step: that is a word added to it)
    expect(texts()).not.toContain(
      'Furina E Q -> Furina E -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
  })
  it('an extra visit left out, never a member’s only one', () => {
    const twice = rotationWords(
      'Furina E Q -> Kazuha E P -> Furina E -> Neuvillette 2[N3 CA]',
      members
    )
    const edits = rotationEdits(twice, {}).map(wordsRotationText)
    expect(edits).toContain('Kazuha E P -> Furina E -> Neuvillette 2[N3 CA]')
    expect(edits).toContain('Furina E Q -> Kazuha E P -> Neuvillette 2[N3 CA]')
    expect(edits).not.toContain(
      'Furina E Q -> Furina E -> Neuvillette 2[N3 CA]'
    )
  })
  it('only the kinds of change chosen', () => {
    const none = {
      order: false,
      visits: false,
      attacks: false,
      actions: false,
      cadence: false,
    }
    expect(texts(none)).toEqual([])
    const order = texts({ ...none, order: true })
    expect(order).toContain(
      'Kazuha E P -> Furina E Q -> Xianyun E -> Neuvillette 2[N3 CA] -> Kazuha'
    )
    expect(order.every((t) => t.split(' -> ').length === 5)).toBe(true)
    const attacks = texts({ ...none, attacks: true })
    expect(attacks).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 3[N3 CA] -> Furina'
    )
    expect(attacks).toContain(
      'Furina E Q -> Kazuha E HP -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(attacks).not.toContain(
      'Furina Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    const actions = texts({ ...none, actions: true })
    expect(actions).toContain(
      'Furina Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(actions).toContain(
      'Furina E Q -> Kazuha hE P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(actions).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 3[N3 CA] -> Furina'
    )
    const visits = texts({ ...none, visits: true })
    expect(visits.length).toBeGreaterThan(0)
    expect(visits.every((t) => t.split(' -> ').length === 6)).toBe(true)
  })
})

describe('every order of the steps', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha', 'Xianyun'])
  it('one of each that only loops from another, the loop back kept last', () => {
    const orders = stepOrders(
      rotationWords(
        'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina',
        members
      )
    ).map(wordsRotationText)
    // (3 others after the first step: 3! orders, the written one left out)
    expect(orders).toHaveLength(5)
    expect(orders).toContain(
      'Furina E Q -> Xianyun E -> Kazuha E P -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(orders).toContain(
      'Furina E Q -> Neuvillette 2[N3 CA] -> Xianyun E -> Kazuha E P -> Furina'
    )
    expect(
      orders.every((t) => t.startsWith('Furina E Q') && t.endsWith('-> Furina'))
    ).toBe(true)
    // (a loop back written to another member loops back to the first)
    expect(
      stepOrders(
        rotationWords(
          'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Kazuha',
          members
        )
      )
        .map(wordsRotationText)
        .every((t) => t.endsWith('-> Furina'))
    ).toBe(true)
  })
})

describe('a kit’s own ways of writing an action', () => {
  const members = names(['Sandrone', 'Beidou', 'Xianyun'])
  const steps = rotationWords(
    'Xianyun E -> Beidou hE -> Sandrone E 2[CA N1] HP',
    members
  )
  const vocabulary = rotationVocabulary(steps, { Sandrone: 1 })
  const texts = rotationEdits(steps, vocabulary).map(wordsRotationText)
  it('a held Skill only for a kit that plays one otherwise than a tap', () => {
    expect(holdsSkill('Furina')).toBe(false)
    expect(holdsSkill('Skirk')).toBe(true)
    // (its hold only in Nightsoul's Blessing: declared by its kit)
    expect(holdsSkill('Kinich')).toBe(true)
    const furina = rotationVocabulary(
      rotationWords('Furina E Q -> Skirk E N3', [
        { characterKey: 'Furina', name: 'Furina' },
        { characterKey: 'Skirk', name: 'Skirk' },
      ])
    )
    expect(furina.Furina).not.toContain('hE')
    expect(furina.Skirk).toContain('hE')
  })
  it('are in the members’ vocabulary', () => {
    expect(vocabulary.Sandrone).toContain('CA[beams=6]')
    // (before C1 a charge fires 3 beams at most: no more are offered)
    const c0 = rotationVocabulary(steps, { Sandrone: 0 }).Sandrone ?? []
    expect(c0).toContain('CA[beams=2]')
    expect(c0).toContain('CA[beams=3]')
    expect(c0.some((w) => /beams=[4-6]/.test(w))).toBe(false)
    expect(vocabulary.Beidou).toContain('hE[stacks=1]')
    expect(vocabulary.Sandrone).toContain('LP')
    expect(vocabulary.Xianyun).not.toContain('LP')
  })
  it('are tried in place of the action, in groups too', () => {
    expect(texts).toContain(
      'Xianyun E -> Beidou hE -> Sandrone E 2[CA[beams=4] N1] HP'
    )
    expect(texts).toContain(
      'Xianyun E -> Beidou hE[stacks=1] -> Sandrone E 2[CA N1] HP'
    )
    expect(texts).toContain('Xianyun E -> Beidou E -> Sandrone E 2[CA N1] HP')
    // (Xianyun's Skill has no hold: never written held)
    expect(texts.some((t) => t.startsWith('Xianyun hE'))).toBe(false)
    expect(texts).toContain('Xianyun E -> Beidou hE -> Sandrone E 2[CA N1] LP')
  })
})

describe('what a search keeps to', () => {
  const members = names(['Furina', 'Neuvillette', 'Xianyun'])
  const seed = rotationWords(
    'Furina E Q -> Xianyun E -> Neuvillette Q E CA CA CA CA',
    members
  )
  const ok = rotationGuard(seed)
  const words = (text: string) => rotationWords(text, members)
  it('the main DPS is the member with the most field attacks', () => {
    expect(mainMember(seed)).toBe('Neuvillette')
  })
  it('the main DPS keeps its Burst unless its cadence may change, and half its field hits', () => {
    expect(
      rotationGuard(seed, { cadence: true })(
        words('Furina E Q -> Xianyun E -> Neuvillette E CA CA CA')
      )
    ).toBe(true)
    // (an N4 is 4 hits: half of 4 Charged Attacks)
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E N4'))).toBe(
      true
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E CA CA'))).toBe(
      true
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette E CA CA CA'))).toBe(
      false
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E CA'))).toBe(
      false
    )
  })
  it('the others take at most 2 field attacks over their own', () => {
    expect(
      ok(words('Furina E Q N1 N1 -> Xianyun E -> Neuvillette Q E CA CA CA CA'))
    ).toBe(true)
    expect(
      ok(
        words('Furina E Q N1 N1 N1 -> Xianyun E -> Neuvillette Q E CA CA CA CA')
      )
    ).toBe(false)
  })
  it('Energy Recharge within what the builds have or the seed’s needs and a slack', () => {
    const seedScore: RotationScore = {
      dps: 1,
      time: 20,
      er: { Furina: 150, Xianyun: 100 },
      warnings: [],
    }
    const fits = energyFits(seedScore, 20, { Furina: 200 })
    const score = (er: RotationScore['er']) => ({ ...seedScore, er })
    expect(fits(score({ Furina: 200, Xianyun: 120 }))).toBe(true)
    expect(fits(score({ Furina: 201, Xianyun: 100 }))).toBe(false)
    expect(fits(score({ Furina: 150, Xianyun: 121 }))).toBe(false)
  })
})

describe('the hill climb', () => {
  const members = names(['Furina', 'Neuvillette'])
  // (a made-up DPS: each CA of Neuvillette's counts up to 4, a longer rotation less; "Furina D"
  // warns)
  const score = async (texts: string[]) =>
    texts.map((text): RotationScore => {
      const steps = rotationWords(text, members)
      const neuv = steps.flatMap((s) =>
        s.characterKey === 'Neuvillette' ? s.words : []
      )
      const all = steps.flatMap((s) => s.words)
      return {
        dps:
          (1 +
            Math.min(4, fieldAttacks(neuv.filter((w) => w.includes('CA'))))) /
          all.length,
        time: all.length,
        er: {},
        warnings: /Furina[^>]*\bD\b/.test(text) ? ['Furina: dash'] : [],
      }
    })
  it('climbs to a better rotation, kept to the guard and without new warnings', async () => {
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score,
      deadline: Date.now() + 60_000,
    })
    expect(result.best[0].dps).toBeGreaterThan(result.seed.dps)
    expect(result.ended).toBe('converged')
    // (its Burst cadence may change: the main DPS's Burst may be left out)
    const ok = rotationGuard(rotationWords(result.seed.text, members), {
      cadence: true,
    })
    for (const c of result.best) {
      expect(ok(rotationWords(c.text, members))).toBe(true)
      expect(c.warnings).toEqual([])
    }
  })
  it('reports the seed, each round as it starts and the best so far, best first', async () => {
    const reports: RotationSearchProgress[] = []
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score,
      deadline: Date.now() + 60_000,
      onProgress: (p) => reports.push(p),
    })
    expect(reports[0]).toMatchObject({ round: 0, played: 1 })
    expect(reports[0].top).toEqual([result.seed])
    expect(reports[1]).toMatchObject({ round: 1, roundPlayed: 0 })
    for (const p of reports) {
      expect(p.top[0]).toBe(p.best)
      expect(p.top.map((c) => c.dps)).toEqual(
        [...p.top.map((c) => c.dps)].sort((a, b) => b - a)
      )
    }
    expect(reports.at(-1)?.best).toBe(result.best[0])
  })
  it('lists the last rotations played, newest first, with their gain over its start', async () => {
    // (a scorer that reports each rotation as it plays, as the worker pool does in its runs)
    const played: string[] = []
    const reports: RotationSearchProgress[] = []
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score: async (texts, progress) => {
        const scores = await score(texts)
        texts.forEach((t, i) => {
          played.push(t)
          progress?.(i + 1, { texts: [t], scores: [scores[i]] })
        })
        return scores
      },
      deadline: Date.now() + 60_000,
      onProgress: (p) => reports.push(p),
    })
    const last = reports.filter((p) => p.recent?.length).at(-1)!
    expect(last.recent!.length).toBe(RECENT_SHOWN)
    expect(last.recent!.map((r) => r.text)).toEqual(
      played.slice(-RECENT_SHOWN).reverse()
    )
    for (const r of last.recent!) expect(Number.isFinite(r.gain)).toBe(true)
    // (a better rotation shows as soon as it is played, before its round ends)
    const firstBetter = reports.findIndex(
      (p) => p.round > 0 && p.best.estimate > result.seed.estimate
    )
    expect(firstBetter).toBeGreaterThan(-1)
    expect(reports[firstBetter].roundPlayed).toBeLessThan(
      reports[firstBetter].roundSize
    )
  })
  it('measures from a reference: searches from different starts compare', async () => {
    const reference: RotationScore = {
      dps: 0.5,
      time: 1,
      er: { Neuvillette: 150 },
      warnings: [],
    }
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score,
      deadline: Date.now() + 60_000,
      reference,
      erCost: (s) => (s.er.Neuvillette ?? 100) / 1000,
    })
    // (its own seed against the reference's Energy Recharge cost, 0.15)
    expect(result.seed.estimate).toBeCloseTo(result.seed.dps + 0.15 - 0.1)
  })
  it('leaves out a rotation that fails to play, and climbs on', async () => {
    // (the first rotation of each round fails, as one the simulation cannot play)
    const failing: RotationScorer = async (texts) =>
      (await score(texts)).map((s, i) =>
        i === 0 && texts.length > 1 ? undefined : s
      )
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score: failing,
      deadline: Date.now() + 60_000,
    })
    expect(result.ended).toBe('converged')
    expect(result.best[0].dps).toBeGreaterThan(result.seed.dps)
  })
  it('stops at its deadline', async () => {
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score,
      deadline: Date.now() - 1,
    })
    expect(result.ended).toBe('time')
    expect(result.played).toBe(1)
  })
})

describe('support vocabulary and meaningless cancel pruning', () => {
  const members = names([
    'Wriothesley',
    'YaeMiko',
    'Odette',
    'Anastasya',
    'Mona',
  ])

  it('keeps idle dashes, jumps and multi-hit combos out of off-field support vocabularies', () => {
    const steps = rotationWords(
      'Odette E E -> YaeMiko E E E -> Anastasya E Q -> Wriothesley E N5 C D',
      members
    )
    const vocab = rotationVocabulary(steps)
    for (const support of ['Odette', 'YaeMiko', 'Anastasya'] as const) {
      expect(vocab[support]).not.toContain('D')
      expect(vocab[support]).not.toContain('J')
      expect(vocab[support]).not.toContain('N2')
      expect(vocab[support]).not.toContain('N3')
      expect(vocab[support]).not.toContain('N4')
      expect(vocab[support]).not.toContain('CA')
      // Supports still keep N1 (for Favonius/Instructor/Hakushin/coordinated triggers) and skills/bursts
      expect(vocab[support]).toContain('N1')
      expect(vocab[support]).toContain('E')
      expect(vocab[support]).toContain('Q')
    }
    expect(vocab.Anastasya).toContain('hE')
    // Main attacker keeps full combo and cancel vocabulary
    expect(vocab.Wriothesley).toContain('D')
    expect(vocab.Wriothesley).toContain('J')
    expect(vocab.Wriothesley).toContain('N4')
    expect(vocab.Wriothesley).toContain('CA')
  })

  it('still allows alt-sprint dashes for Mona and Ayaka even as supports', () => {
    const steps = rotationWords('Mona E Q -> Wriothesley E N3 C', members)
    const vocab = rotationVocabulary(steps)
    expect(vocab.Mona).toContain('D')
    const edits = rotationEdits(steps, vocab).map(wordsRotationText)
    expect(edits).toContain('Mona D E Q -> Wriothesley E N3 C')
  })

  it('prunes leading, consecutive, and trailing non-attack cancels', () => {
    const steps = rotationWords(
      'Odette E E -> Wriothesley E N3 C N3 C D',
      members
    )
    const edits = rotationEdits(steps, {
      Odette: ['D', 'J', 'E'],
      Wriothesley: ['D', 'J', 'N3', 'C'],
    }).map(wordsRotationText)
    expect(edits.some((t) => /Odette (D|J) E/.test(t))).toBe(false)
    expect(edits.some((t) => /Odette E E (D|J)/.test(t))).toBe(false)
    expect(edits.some((t) => /\b(D|J) (D|J)\b/.test(t))).toBe(false)
    expect(edits.some((t) => /Wriothesley (D|J) E/.test(t))).toBe(false)
    // Valid cancel right after a field attack is still allowed
    expect(edits).toContain('Odette E E -> Wriothesley E N3 C D N3 C D')
    // (but not between a Normal Attack and the Charged Attack that needs it)
    expect(edits.some((t) => /N3 (D|J) C\b/.test(t))).toBe(false)
  })

  it('clamps and deduplicates jitter swap offsets for small base swapFrames', () => {
    expect(jitterSwapOffsets(12)).toEqual([-4, -2, 2, 4])
    expect(jitterSwapOffsets(2)).toEqual([-1, 2, 4])
    expect(jitterSwapOffsets(1)).toEqual([2, 4])
  })

  it('keeps weave-NA supports off field vocabulary while dual carries keep full combos', () => {
    const team = names(['Wriothesley', 'Shenhe', 'Zhongli', 'RaidenShogun'])
    const singleCarry = rotationWords(
      'Shenhe hE N1 Q -> Zhongli N1 hE D -> Wriothesley E 5[N3 CA J] N3 Q',
      team
    )
    const vocab = rotationVocabulary(singleCarry)
    for (const support of ['Shenhe', 'Zhongli'] as const) {
      expect(vocab[support]).not.toContain('N2')
      expect(vocab[support]).not.toContain('N3')
      expect(vocab[support]).not.toContain('CA')
      expect(vocab[support]).not.toContain('J')
    }
    expect(vocab.Shenhe).not.toContain('D')
    expect(vocab.Wriothesley).toContain('N4')
    expect(vocab.Wriothesley).toContain('D')

    // Dual-carry: a second member with >= 3 field attacks in one step keeps field vocabulary
    const dualCarry = rotationWords(
      'Shenhe hE N1 Q -> RaidenShogun Q N3 CA N3 CA N3 -> Wriothesley E 5[N3 CA J]',
      team
    )
    const dualVocab = rotationVocabulary(dualCarry)
    expect(dualVocab.RaidenShogun).toContain('D')
    expect(dualVocab.RaidenShogun).toContain('N4')
    expect(dualVocab.Shenhe).not.toContain('D')
  })

  it('rejects adjacent normal strings, cyclic duplicate visits, plunge-jump drops, and redundant optionals', () => {
    const team = names([
      'Skirk',
      'Faruzan',
      'Xiao',
      'Sucrose',
      'Clorinde',
      'Furina',
    ])
    // Adjacent normal strings (e.g. N5 D N2 N3, N5 N2, 2[N3]) are unplayable
    const skirkSteps = rotationWords(
      'Furina E Q -> Skirk E 2[N3 CA] N5 D N2 -> Furina',
      team
    )
    const skirkEdits = rotationEdits(
      skirkSteps,
      rotationVocabulary(skirkSteps)
    ).map(wordsRotationText)
    expect(skirkEdits.some((t) => /\bN[1-6]\s+N[1-6]\b/.test(t))).toBe(false)
    expect(skirkEdits.some((t) => /2\[N[1-6]\]/.test(t))).toBe(false)
    // Changing N2 -> N5 in place stays allowed
    expect(skirkEdits).toContain(
      'Furina E Q -> Skirk E 2[N3 CA] N5 D N5 -> Furina'
    )

    // Cyclic loop-back duplicate visits (... -> Faruzan E -> Faruzan) are rejected
    const xiaoSteps = rotationWords(
      'Faruzan Q -> Xiao E E Q 12[J HP[collision]] -> Faruzan',
      team
    )
    const xiaoEdits = rotationEdits(
      xiaoSteps,
      rotationVocabulary(xiaoSteps)
    ).map(wordsRotationText)
    expect(xiaoEdits.some((t) => /-> Faruzan [^->]+ -> Faruzan$/.test(t))).toBe(
      false
    )
    // Deleting the jump before Xiao's plunge (`12[J HP[collision]]` -> `12[HP[collision]]`) is rejected
    expect(xiaoEdits.some((t) => /12\[HP\[collision\]\]/.test(t))).toBe(false)

    // Adjacent optional duplicates (`Q Q?`, `E E?`) are rejected while `Q? -> Q` replacement is offered
    const optSteps = rotationWords(
      'Sucrose E N2 Q? -> Clorinde E E 5[N3 E] N3 E? -> Sucrose',
      team
    )
    const optEdits = rotationEdits(optSteps, rotationVocabulary(optSteps)).map(
      wordsRotationText
    )
    expect(optEdits.some((t) => /\bQ\??\s+Q\??\b/.test(t))).toBe(false)
    expect(optEdits.some((t) => /\bE\s+E\?\b|\bE\?\s+E\b/.test(t))).toBe(false)
    expect(optEdits).toContain(
      'Sucrose E N2 Q -> Clorinde E E 5[N3 E] N3 E? -> Sucrose'
    )
  })
})

describe('timing-jitter verification demotes narrow frame-cliff artifacts', () => {
  const members = names(['Furina', 'Neuvillette'])

  it('demotes a nominal cliff spike below a genuinely stronger rotation', async () => {
    // Seed: 100. Adding Furina N1 spikes to 108 at nominal (0 offset) but crashes to 96 under
    // jitter (mean 98.4 < 100). Changing Neuvillette N1 -> N2 is genuinely 104 everywhere!
    const nominal = (text: string): RotationScore => {
      const hasN1 = /Furina[^->]*N1/.test(text)
      const hasN2 = /Neuvillette[^->]*N2/.test(text)
      const dps = hasN1 ? 108 : hasN2 ? 104 : 100
      return { dps, time: 20, er: {}, warnings: [] }
    }
    const jitter = (text: string): RotationScore[] => {
      const hasN1 = /Furina[^->]*N1/.test(text)
      const hasN2 = /Neuvillette[^->]*N2/.test(text)
      const dps = hasN1 ? 96 : hasN2 ? 104 : 100
      return [0, 1, 2, 3].map(() => ({ dps, time: 20, er: {}, warnings: [] }))
    }
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score: async (texts) => texts.map(nominal),
      verify: async (texts) => texts.map(jitter),
      deadline: Date.now() + 60_000,
      maxRounds: 2,
    })
    expect(result.best[0].text).not.toMatch(/Furina[^->]*N1/)
    expect(result.best[0].text).toMatch(/Neuvillette[^->]*N2/)
    expect(candidateRank(result.best[0])).toBeCloseTo(104)
    const cliff = result.best.find((c) => /Furina[^->]*N1/.test(c.text))
    if (cliff)
      expect(candidateRank(cliff)).toBeLessThan(candidateRank(result.seed))
  })

  it('demotes candidates that trigger new warnings under timing jitter, while tolerating seed warnings', async () => {
    const result = await searchRotations({
      seed: 'Furina E Q -> Neuvillette Q E N1 CA',
      members,
      score: async (texts) =>
        texts.map((text) => ({
          dps: /Furina[^->]*N1/.test(text)
            ? 115
            : /Neuvillette[^->]*N2/.test(text)
              ? 105
              : 100,
          time: 20,
          er: {},
          warnings: [],
        })),
      verify: async (texts) =>
        texts.map((text) => {
          const fragile = /Furina[^->]*N1/.test(text)
          const dps = fragile
            ? 115
            : /Neuvillette[^->]*N2/.test(text)
              ? 105
              : 100
          return [
            { dps, time: 20, er: {}, warnings: ['seed-jitter-warn'] },
            {
              dps,
              time: 20,
              er: {},
              warnings: fragile ? ['new-fragile-warn'] : ['seed-jitter-warn'],
            },
          ]
        }),
      deadline: Date.now() + 60_000,
      maxRounds: 2,
    })
    expect(result.best[0].text).not.toMatch(/Furina[^->]*N1/)
    expect(result.best[0].text).toMatch(/Neuvillette[^->]*N2/)
  })
})

describe('Energy Recharge a rotation frees, priced in damage stats', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha'])
  // (the same DPS whatever the order; Neuvillette needs less ER when Kazuha's particles come to
  // him, played right before him)
  const score = async (texts: string[]) =>
    texts.map(
      (text): RotationScore => ({
        dps: 100,
        time: 20,
        er: {
          Neuvillette: /Kazuha E\s*->\s*Neuvillette/.test(text) ? 120 : 150,
        },
        warnings: [],
      })
    )
  const seed = 'Kazuha E -> Furina E Q -> Neuvillette Q E CA CA'
  const kinds = {
    order: true,
    visits: false,
    attacks: false,
    actions: false,
    cadence: false,
  }
  it('a need a roll lower gains what the roll gives as a damage stat', () => {
    const cost = erCostOf({ Neuvillette: { roll: 3, er: 5, floor: 110 } })
    const at = (need: number) =>
      cost({ dps: 0, time: 1, er: { Neuvillette: need }, warnings: [] })
    expect(at(150) - at(120)).toBeCloseTo((30 / 5) * 3)
    expect(at(100)).toBe(0)
  })
  it('applies asymmetric saveScale: ER increases pay full cost while ER decreases credit saveScale', () => {
    const cost = erCostOf({
      Neuvillette: { roll: 3, er: 5, floor: 110, saveScale: 0.3 },
    })
    const base: RotationScore = {
      dps: 100,
      time: 20,
      er: { Neuvillette: 140 },
      warnings: [],
    }
    const higher: RotationScore = { ...base, er: { Neuvillette: 160 } }
    const lower: RotationScore = { ...base, er: { Neuvillette: 120 } }
    const baseCost = cost(base, base)
    // +20% ER pays full 1.0x penalty: (20 / 5) * 3 = 12
    expect(cost(higher, base) - baseCost).toBeCloseTo(12)
    // -20% ER credits 0.3x savings: (20 / 5) * 3 * 0.3 = 3.6
    expect(baseCost - cost(lower, base)).toBeCloseTo(3.6)
  })
  it('finds the order that funnels particles, which the builds alone do not reward', async () => {
    const plain = await searchRotations({
      seed,
      members,
      score,
      deadline: Date.now() + 60_000,
      kinds,
    })
    expect(plain.best[0].text).toBe(plain.seed.text)
    const priced = await searchRotations({
      seed,
      members,
      score,
      deadline: Date.now() + 60_000,
      kinds,
      erCost: erCostOf({ Neuvillette: { roll: 3, er: 5, floor: 110 } }),
    })
    expect(priced.best[0].text).toBe(
      'Furina E Q -> Kazuha E -> Neuvillette Q E CA CA'
    )
    expect(priced.best[0].dps).toBe(100)
    expect(priced.best[0].estimate).toBeCloseTo(100 + (30 / 5) * 3)
    expect(priced.seed.estimate).toBe(100)
  })
})

describe('the rotation’s damage, each run of hits worked out once', () => {
  const teams: {
    members: CharacterKey[]
    text: string
    cons?: Partial<Record<CharacterKey, number>>
  }[] = [
    {
      members: ['YumemizukiMizuki', 'Odette', 'Anastasya', 'TravelerCryo'],
      text: 'Anastasya E Q -> TravelerCryo E CA Q -> Odette E E -> YumemizukiMizuki E W10 -> Anastasya',
      cons: { YumemizukiMizuki: 2, TravelerCryo: 6 },
    },
    {
      members: ['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'],
      text: 'Zhongli hE -> Xingqiu E Q -> Yelan E Q -> HuTao E N1 CA N1 CA N1 CA N1 CA N1 CA Q -> Zhongli',
    },
    {
      members: ['Eula', 'RaidenShogun', 'Rosaria', 'Zhongli'],
      text: 'Zhongli hE -> RaidenShogun E -> Rosaria E Q -> Eula E Q N3 N3 N3 hE -> Zhongli',
    },
  ]
  for (const { members, text, cons = {} } of teams)
    it(`${members.join(', ')}: as evaluateTeamNodes totals teamRotationNodes`, () => {
      const database = new ArtCharDatabase(1, new SandboxStorage({}))
      for (const key of members)
        database.chars.set(key, {
          key,
          level: 90,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
          constellation: cons[key] ?? 0,
        })
      const ids = members.map((k) => database.teamChars.new(k))
      const teamId = database.teams.new({
        loadoutData: ids.map((teamCharId) => ({
          teamCharId,
        })) as LoadoutDatum[],
      })
      const builds = Object.fromEntries(
        members.map((k): [CharacterKey, KqmBuild] => [
          k,
          {
            weapon: kqmWeapons(k, undefined, { all: true })[0],
            sets: { NoblesseOblige: 4 },
            mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
            rolls: { critRate_: 6, critDMG_: 6, atk_: 4, enerRech_: 4 },
          },
        ])
      ) as Record<CharacterKey, KqmBuild>
      const attacks = rotationAttacks(
        simulateRotation({
          rotation: parseRotation(text, names(members)),
          members,
          constellations: cons,
          elements: Object.fromEntries(
            members.map((m) => [m, getCharEle(m)])
          ) as never,
          gear: Object.fromEntries(
            members.map((k) => [
              k,
              { weapon: builds[k].weapon.key, sets: builds[k].sets },
            ])
          ),
        })
      )
      const settings = {
        arts: Object.fromEntries(
          members.map((k) => [k, kqmArtData(builds[k])])
        ),
        weapons: Object.fromEntries(
          members.map((k) => [k, kqmWeaponData(builds[k].weapon, k)])
        ),
        attacks,
      }
      const nodes = teamRotationNodes(database, teamId, 'F', settings)!
      const expected = evaluateTeamNodes(database, teamId, attacks, nodes)
      const cache: RotationDamageCache = new Map()
      const first = rotationDamage(database, teamId, 'F', settings, cache)!
      const size = cache.size
      const again = rotationDamage(database, teamId, 'F', settings, cache)!
      expect(expected.total).toBeGreaterThan(0)
      expect(first.total).toBeCloseTo(expected.total, 6)
      for (const k of members)
        expect(first.members[k] ?? 0).toBeCloseTo(expected.members[k] ?? 0, 6)
      expect(again.total).toBe(first.total)
      expect(cache.size).toBe(size)
    })
})

describe('Normal Attack strings a search offers', () => {
  const edited = (text: string, keys: CharacterKey[]) => {
    const steps = rotationWords(text, names(keys))
    return rotationEdits(steps, rotationVocabulary(steps)).map(
      wordsRotationText
    )
  }
  const wordsOf = (texts: string[], member: string) =>
    new Set(
      texts.flatMap((t) =>
        t
          .split('->')
          .filter((s) => s.trim().startsWith(member))
          .flatMap((s) => s.match(/N[1-6]/g) ?? [])
      )
    )
  it('know each kit’s string: 3 hits for Neuvillette, 5 for Raiden, 6 for Hu Tao', () => {
    expect(normalStringLength('Neuvillette')).toBe(3)
    expect(normalStringLength('RaidenShogun')).toBe(5)
    expect(normalStringLength('HuTao')).toBe(6)
  })
  it('go no longer than the string, in groups and the vocabulary too', () => {
    const texts = edited('Furina E Q -> Neuvillette N2 2[N1 CA] Q', [
      'Furina',
      'Neuvillette',
    ])
    const neuvi = wordsOf(texts, 'Neuvillette')
    expect(neuvi.has('N3')).toBe(true)
    for (const n of ['N4', 'N5', 'N6']) expect(neuvi.has(n)).toBe(false)
    const steps = rotationWords(
      'Neuvillette N2 CA N2 CA Q',
      names(['Neuvillette'])
    )
    expect(rotationVocabulary(steps).Neuvillette).not.toContain('N4')
    const raiden = wordsOf(
      edited('Furina E -> RaidenShogun Q N4 CA N4', ['Furina', 'RaidenShogun']),
      'RaidenShogun'
    )
    expect(raiden.has('N5')).toBe(true)
    expect(raiden.has('N6')).toBe(false)
  })
  it('keep a longer string the rotation already writes (it starts the string over)', () => {
    const neuvi = wordsOf(
      edited('Furina E -> Neuvillette N5 CA Q', ['Furina', 'Neuvillette']),
      'Neuvillette'
    )
    expect(neuvi.has('N4')).toBe(true)
    expect(neuvi.has('N6')).toBe(false)
  })
})
