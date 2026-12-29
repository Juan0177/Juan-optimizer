import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import type { ClimbPlay, Learned } from '../rotationClimb'
import { CHECKED_OFFSETS, RotationClimb } from '../rotationClimb'
import type { ClimbRules } from '../rotationClimbRules'
import { shapeOf } from '../rotationDiversity'
import { fieldHits, rotationEdits } from '../rotationEdits'
import { expectedGain, Promises, SortGains } from '../rotationGains'
import { inOtherVisits, loopKey, setupFirst } from '../rotationLoop'
import { changesTo, mergeRotations, withVisitOf } from '../rotationMerge'
import { oneVisitEach } from '../rotationStarts'

const members = (['Bennett', 'Xingqiu', 'HuTao'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const words = (text: string) => rotationWords(text, members)
const loop = 'Bennett E Q -> Xingqiu E Q -> HuTao E 3[N2 CA] Q -> Bennett'

describe('a member’s visits in a row', () => {
  const as = (text: string) => wordsRotationText(oneVisitEach(words(text)))
  it('are one, wherever they are', () => {
    expect(
      as('HuTao E -> HuTao N2 CA -> Xingqiu E -> Xingqiu Q -> HuTao')
    ).toBe('HuTao E N2 CA -> Xingqiu E Q -> HuTao')
    expect(as('Xingqiu E -> HuTao E -> HuTao N2')).toBe(
      'Xingqiu E -> HuTao E N2'
    )
  })
  it('stay two round the loop, which goes back to whoever plays first', () => {
    const text = 'HuTao E -> Xingqiu E Q -> HuTao N2 CA -> HuTao'
    expect(as(text)).toBe(text)
  })
})

describe('two changes of a rotation put together', () => {
  const merged = (a: string, b: string, base = loop) => {
    const steps = mergeRotations(words(base), words(a), words(b))
    return steps && wordsRotationText(steps)
  }
  it('are the fewest that make one list of the other', () => {
    expect(changesTo([...'abcd'], [...'abxd'])).toEqual([
      { from: 2, to: 3, as: ['x'] },
    ])
    expect(changesTo([...'ab'], [...'yab'])).toEqual([
      { from: 0, to: 0, as: ['y'] },
    ])
    expect(changesTo([...'abc'], [...'abc'])).toEqual([])
  })
  it('in different visits, or at different places of one', () => {
    expect(
      merged(
        'Bennett Q E -> Xingqiu E Q -> HuTao E 3[N2 CA] Q -> Bennett',
        'Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA] Q -> Bennett'
      )
    ).toBe('Bennett Q E -> Xingqiu E Q -> HuTao E 4[N2 CA] Q -> Bennett')
    expect(
      merged(
        'Bennett E Q -> Xingqiu N1 E Q -> HuTao E 3[N2 CA] Q -> Bennett',
        'Bennett E Q -> Xingqiu E Q N1 -> HuTao E 3[N2 CA] Q -> Bennett'
      )
    ).toBe('Bennett E Q -> Xingqiu N1 E Q N1 -> HuTao E 3[N2 CA] Q -> Bennett')
  })
  it('a visit moved takes the change of its words along, and the loop goes back to who is first', () => {
    expect(
      merged(
        'Xingqiu E Q -> Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu',
        'Bennett E Q -> Xingqiu E Q N1 -> HuTao E 3[N2 CA] Q -> Bennett'
      )
    ).toBe('Xingqiu E Q N1 -> Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu')
  })
  it('not when they change the same thing', () => {
    expect(
      merged(
        'Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA] Q -> Bennett',
        'Bennett E Q -> Xingqiu E Q -> HuTao E 2[N2 CA] Q -> Bennett'
      )
    ).toBeUndefined()
  })
  it('a visit played another way in place of one changed since', () => {
    const steps = withVisitOf(
      words(loop),
      words('Bennett E Q -> Xingqiu E Q -> HuTao E 5[N2 CA] Q -> Bennett'),
      words('Bennett E Q -> Xingqiu E Q -> HuTao Q E 9[N1 CA] -> Bennett')
    )
    expect(steps && wordsRotationText(steps)).toBe(
      'Bennett E Q -> Xingqiu E Q -> HuTao Q E 9[N1 CA] -> Bennett'
    )
  })
})

describe('a loop, whichever visit it is written from', () => {
  it('is written from its setup: the main DPS’s longest turn last', () => {
    const first = (text: string) =>
      wordsRotationText(setupFirst(words(text), 'HuTao'))
    expect(
      first('HuTao E 3[N2 CA] Q -> Bennett E Q -> Xingqiu E Q -> HuTao')
    ).toBe(loop)
    expect(first(loop)).toBe(loop)
    expect(
      first(
        'HuTao N1 -> Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu E Q -> HuTao'
      )
    ).toBe(
      'Xingqiu E Q -> HuTao N1 -> Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu'
    )
    // (one that doesn't loop back starts where it starts)
    const once = 'HuTao E 3[N2 CA] Q -> Bennett E Q'
    expect(first(once)).toBe(once)
  })
  it('is one and the same', () => {
    const turned = 'Xingqiu E Q -> HuTao E 3[N2 CA] Q -> Bennett E Q -> Xingqiu'
    expect(loopKey(words(turned))).toBe(loopKey(words(loop)))
    // (its repeats written out, or in other groups)
    for (const same of ['N2 CA N2 CA N2 CA', '2[N2 CA] N2 CA'])
      expect(loopKey(words(turned.replace('3[N2 CA]', same)))).toBe(
        loopKey(words(loop))
      )
    expect(loopKey(words(turned.replace('3[', '4[')))).not.toBe(
      loopKey(words(loop))
    )
  })
})

describe('what a change is expected to gain', () => {
  it('the mean of a guess and its spread, losses counted as 0', () => {
    const summed = (gain: number, spread: number) => {
      let sum = 0
      const step = spread / 200
      for (
        let x = Math.max(0, gain - 8 * spread);
        x < gain + 8 * spread;
        x += step
      )
        sum +=
          (x * step * Math.exp(-0.5 * ((x - gain) / spread) ** 2)) /
          (spread * Math.sqrt(2 * Math.PI))
      return sum
    }
    for (const [gain, spread] of [
      [0.01, 0.01],
      [-0.02, 0.01],
      [0.03, 0.004],
      [0, 0.05],
    ])
      expect(expectedGain(gain, spread)).toBeCloseTo(summed(gain, spread), 5)
  })
  it('of a sort: what it gained so far, more so for the member and place it did', () => {
    const gains = new SortGains()
    const move = (sort: string, place: string) => ({ steps: [], sort, place })
    const before = gains.of(move('order', 'Bennett'))
    for (let i = 0; i < 20; i++) {
      gains.add(move('order', 'Bennett'), 0.02)
      gains.add(move('split', 'Xingqiu'), -0.1)
    }
    expect(gains.of(move('order', 'Bennett'))).toBeGreaterThan(before)
    expect(gains.of(move('order', 'Bennett'))).toBeGreaterThan(
      gains.of(move('order', 'HuTao'))
    )
    expect(gains.of(move('split', 'Xingqiu'))).toBeLessThan(
      gains.of(move('order', 'HuTao')) / 4
    )
  })
  it('of one that may mend an unmet Energy need: what that costs', () => {
    const gains = new SortGains()
    const lone = { steps: [], sort: 'support Q', place: 'Xingqiu E' }
    expect(gains.of({ ...lone, short: 0.2 })).toBeGreaterThan(
      5 * gains.of(lone)
    )
  })
  it('of what was promised, the share that came true', () => {
    const promises = new Promises()
    expect(promises.kept('carried')).toBe(1)
    for (let i = 0; i < 30; i++) promises.add('carried', 0.01, 0.01, 0.002)
    expect(promises.kept('carried')).toBeLessThan(0.35)
    expect(promises.kept('together')).toBe(1)
    const sure = promises.off('together')
    for (let i = 0; i < 30; i++) promises.add('together', 0.01, 0.01, -0.04)
    expect(promises.off('together')).toBeGreaterThan(3 * sure)
  })
})

const scoreOf = (dps: number): RotationScore => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
})
const vocabulary: Partial<Record<CharacterKey, string[]>> = {
  Bennett: ['N1', 'E', 'Q'],
  Xingqiu: ['N1', 'E', 'Q'],
  HuTao: ['N1', 'N2', 'CA', 'Q', 'D'],
}
const rules: ClimbRules = {
  members,
  main: 'HuTao',
  moves: (steps) =>
    rotationEdits(steps, vocabulary).map((next) => ({
      steps: next,
      sort: 'word',
    })),
  allowed: () => true,
  value: ({ dps }) => dps,
}
/** Plays a climb with a made-up DPS, four rotations out at once */
const climbed = (
  dpsOf: (text: string, swapOffset: number) => number,
  plays: number,
  starts = [loop]
) => {
  const climb = new RotationClimb(
    rules,
    starts.map((text) => [words(text)])
  )
  const given: ClimbPlay[] = []
  const out: ClimbPlay[] = []
  for (let i = 0; i < plays; i++) {
    while (out.length < 4) {
      const play = climb.next()
      if (!play) break
      given.push(play)
      out.push(play)
    }
    const play = out.shift()
    if (!play) break
    climb.add(play, scoreOf(dpsOf(play.text, play.swapOffset)))
  }
  return { climb, given }
}
const hits = (text: string) =>
  fieldHits(words(text).flatMap((s) => (s.name === 'HuTao' ? s.words : [])))
const dps = (text: string) =>
  100 +
  Math.min(20, hits(text)) -
  0.3 * words(text).flatMap((s) => s.words).length

describe('a climb', () => {
  it('plays nothing twice, but at another swap time', () => {
    const { given } = climbed(dps, 400)
    const seen = given.map((p) => `${p.text}|${p.swapOffset}`)
    expect(new Set(seen).size).toBe(seen.length)
    const texts = given.filter((p) => !p.check).map((p) => p.text)
    expect(new Set(texts).size).toBe(texts.length)
    for (const { swapOffset } of given)
      expect(CHECKED_OFFSETS).toContain(swapOffset)
  })

  it('goes on from what gained, and gives the best once checked', () => {
    const { climb } = climbed(dps, 400)
    const [best] = climb.best(1)
    expect(best.value).toBeGreaterThan(dps(loop) + 5)
    expect(best.value).toBeCloseTo(dps(best.text))
    for (const check of climb.checksOf(climb.best(3)))
      climb.add(check, scoreOf(dps(check.text)))
    expect(climb.checksOf(climb.best(3))).toEqual([])
  })

  it('plays a loop from one visit only: from another it would do about the same', () => {
    const turned = [
      'Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu E Q -> Bennett',
      'HuTao E 3[N2 CA] Q -> Xingqiu E Q -> Bennett E Q -> HuTao',
      'Xingqiu E Q -> Bennett E Q -> HuTao E 3[N2 CA] Q -> Xingqiu',
    ]
    const climb = new RotationClimb(
      {
        ...rules,
        moves: (steps) =>
          wordsRotationText(steps) === loop
            ? turned.map((text) => ({ steps: words(text), sort: 'order' }))
            : [],
      },
      [[words(loop)]]
    )
    const played: string[] = []
    for (let play = climb.next(); play; play = climb.next()) {
      if (!play.check) played.push(play.text)
      climb.add(play, scoreOf(play.text === loop ? 100 : 90))
    }
    expect(played).toHaveLength(2)
    expect(turned).toContain(played[1])
  })

  it('climbs from every start, more from the better ones', () => {
    const far = 'HuTao Q -> Xingqiu Q -> Bennett Q -> HuTao'
    const { given } = climbed(dps, 300, [loop, far])
    expect(given.slice(0, 2).map((p) => p.text)).toEqual([loop, far])
  })

  it('begins before every start was played: the first few come first, the others in between', () => {
    const starts = Array.from({ length: 45 }, (_, i) =>
      wordsRotationText(
        words(`Bennett ${i + 2}[N1] E Q -> Xingqiu E Q -> HuTao Q -> Bennett`)
      )
    )
    const { given } = climbed(dps, 200, starts)
    const at = given.flatMap(({ text, check }, i) =>
      starts.includes(text) && !check ? [i] : []
    )
    expect(given.slice(0, 30).map(({ text }) => text)).toEqual(
      starts.slice(0, 30)
    )
    expect(at).toHaveLength(starts.length)
    for (let i = 30; i < at.length; i++) expect(at[i] % 3).toBe(0)
  })

  it('ends once nothing promises anything any more, or, `exhaustive`, once all was tried', () => {
    const counts = Array.from({ length: 30 }, (_, i) => i + 1)
    const changes = counts.flatMap((a) =>
      counts.map((b) => ({
        steps: words(
          `Bennett ${a}[N1] E Q -> Xingqiu ${b}[N1] E Q -> HuTao E 3[N2 CA] Q -> Bennett`
        ),
        sort: 'word',
      }))
    )
    const tried = (exhaustive: boolean) => {
      const climb = new RotationClimb(
        { ...rules, moves: () => changes, exhaustive },
        [[words(loop)]]
      )
      const played = new Set<string>()
      for (let play = climb.next(); play; play = climb.next()) {
        played.add(play.text)
        climb.add(play, scoreOf(play.text === loop ? 100 : 90))
      }
      return played.size
    }
    expect(tried(false)).toBeLessThan(changes.length / 2)
    expect(tried(true)).toBe(changes.length + 1)
  })

  it('finds a better one in another number of visits, though every change on the way there loses', () => {
    const once = 'Bennett E Q -> Xingqiu E Q -> HuTao E 2[N2 CA] Q -> Bennett'
    const twice =
      'Bennett E Q -> Xingqiu E Q -> HuTao E N2 CA -> Bennett E -> Xingqiu N1 -> HuTao N2 CA Q -> Bennett'
    const found = (from: string, best: number) => {
      const shapes = {
        of: (steps: readonly RotationWordStep[]) => shapeOf(steps, 'HuTao'),
        others: (steps: readonly RotationWordStep[]) =>
          inOtherVisits(steps, 'HuTao'),
      }
      const climb = new RotationClimb({ ...rules, shapes }, [[words(from)]])
      for (let i = 0; i < 300; i++) {
        const play = climb.next()
        if (!play) break
        const steps = words(play.text)
        const shape = shapeOf(steps, 'HuTao')
        const visits = steps.filter((s) => s.words.length).length
        // (worth half where not everyone plays before each turn of the main DPS)
        const share = visits === 3 * shape ? 1 : 0.5
        const more = shape === best ? 10 : 0
        climb.add(play, scoreOf(share * (dps(play.text) + more)))
      }
      return shapeOf(climb.best(1)[0].steps, 'HuTao')
    }
    expect(found(twice, 1)).toBe(1)
    expect(found(once, 2)).toBe(2)
  })

  it('never makes what can’t be played of changes that can', () => {
    const team = [
      { characterKey: 'KaedeharaKazuha' as const, name: 'Kazuha' },
      ...members,
    ]
    const [from, ...changed] = ['E J P', 'J P', 'E P'].map(
      (own) => `Kazuha ${own} -> HuTao E 3[N2 CA] Q -> Kazuha`
    )
    const steps = (text: string) => rotationWords(text, team)
    const climb = new RotationClimb(
      {
        ...rules,
        members: team,
        moves: (own) =>
          wordsRotationText(own) === from
            ? changed.map((text) => ({ steps: steps(text), sort: 'word' }))
            : [],
      },
      [[steps(from)]]
    )
    const played = new Set<string>()
    for (let play = climb.next(); play; play = climb.next()) {
      played.add(play.text)
      climb.add(play, scoreOf(play.text === from ? 100 : 102))
    }
    // (both at once would be a plunge from the ground)
    expect(played).toEqual(new Set([from, ...changed]))
  })
})

describe('a climb that goes on from another with other builds', () => {
  it('does not play again what was clearly worse there', () => {
    const { climb: before } = climbed(dps, 300)
    const [best] = before.best(1)
    const learned = before.learned()
    const isWorse = ({ text, check }: ClimbPlay) =>
      !check && (learned.values.get(text) ?? best.value) < 0.98 * best.value
    const again = (known?: Learned) => {
      const climb = new RotationClimb(rules, [[words(best.text)]], known)
      let count = 0
      for (let played = 0; played < 200; played++) {
        const play = climb.next()!
        if (isWorse(play)) count++
        climb.add(play, scoreOf(1.3 * dps(play.text)))
      }
      return count
    }
    expect(again()).toBeGreaterThan(0)
    expect(again(learned)).toBe(0)
  })

  it('knows what can’t be kept, and tries again what was only too far behind', () => {
    const barred = 'Bennett Q E -> Xingqiu E Q -> HuTao E 3[N2 CA] Q -> Bennett'
    const behind = 'Bennett E Q -> Xingqiu Q E -> HuTao E 3[N2 CA] Q -> Bennett'
    const own: ClimbRules = {
      ...rules,
      moves: (steps) =>
        wordsRotationText(steps) === loop
          ? [barred, behind].map((text) => ({
              steps: words(text),
              sort: 'word',
            }))
          : [],
      value: ({ dps, warnings }) => (warnings.length ? undefined : dps),
    }
    const run = (behindIs: Partial<RotationScore>, learned?: Learned) => {
      const climb = new RotationClimb(own, [[words(loop)]], learned)
      const played = new Set<string>()
      for (let play = climb.next(); play; play = climb.next()) {
        played.add(play.text)
        climb.add(play, {
          ...scoreOf(100),
          ...(play.text === barred && { warnings: ['no'] }),
          ...(play.text === behind && behindIs),
        })
      }
      return { climb, played }
    }
    const first = run({ dps: 70, low: true })
    expect(first.played).toEqual(new Set([loop, barred, behind]))
    const next = run({ dps: 120 }, first.climb.learned())
    expect(next.played).toEqual(new Set([loop, behind]))
    expect(next.climb.best(1)[0].text).toBe(behind)
  })
})
