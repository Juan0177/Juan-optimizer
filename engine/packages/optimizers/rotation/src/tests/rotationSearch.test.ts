import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { climbThread } from '../rotationClimbHost'
import { rotationPlan } from '../rotationDiversity'
import { fieldAttacks } from '../rotationEdits'
import { setupFirst } from '../rotationLoop'
import type { RotationSearchJob } from '../rotationRules'
import type { RotationSearchProgress } from '../rotationSearch'
import { RECENT_SHOWN } from '../rotationSearch'
import type { RotationPlay } from '../rotationSearchPool'
import { actionWords } from '../rotationWordParts'
import { searchWith } from './searchWith'

const members = (['Furina', 'KaedeharaKazuha', 'Neuvillette'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const start =
  'Furina E Q -> KaedeharaKazuha E P -> Neuvillette Q E N1 CA -> Furina'
const wordsOf = (text: string, key: CharacterKey) =>
  rotationWords(text, members).flatMap((s) =>
    s.characterKey === key ? s.words : []
  )
const played = (dps: number, more: Partial<RotationScore> = {}) => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
  ...more,
})

/** 100 for the start, 4 more for each Charged Attack up to 5, 1 less for each word */
const byCharges = ({ text }: RotationPlay): RotationScore => {
  const charges = fieldAttacks(
    wordsOf(text, 'Neuvillette').filter((w) => /C/.test(w))
  )
  const words = rotationWords(text, members).flatMap((s) => s.words).length
  return played(104 + 4 * Math.min(5, charges) - words)
}

const search = (
  score: (play: RotationPlay) => RotationScore | undefined,
  {
    job,
    ...options
  }: Omit<Parameters<typeof searchWith>[1], 'job'> & {
    job?: Partial<RotationSearchJob>
  } = {}
) =>
  searchWith(score, {
    ...options,
    job: {
      members,
      main: 'Neuvillette',
      starts: [start],
      base: score({ text: start }),
      ...job,
    },
  })

describe('a rotation search', () => {
  it('climbs from its start to a better rotation', async () => {
    const { best, played: count, ended } = await search(byCharges)
    expect(byCharges({ text: start }).dps).toBe(100)
    expect(best[0].dps).toBeGreaterThanOrEqual(114)
    expect(best[0].estimate).toBeCloseTo(best[0].dps)
    expect(ended).toBe('time')
    // (its last plays check the best ones)
    expect(count).toBeGreaterThanOrEqual(250)
    expect(count).toBeLessThan(350)
  })

  it('finds a combo that only pays as a whole, and with what is around it', async () => {
    // (N3 again and again deals the most after a Charged Attack and the least without one)
    const byCombo = ({ text }: RotationPlay) => {
      const turn = actionWords(wordsOf(text, 'Neuvillette')).join(' ')
      const strings = turn.match(/N\d \w+/g) ?? []
      const isOwn = strings.length > 3 && strings.every((s) => s === 'N3 D')
      const isCharged = strings.every((s) => s.endsWith('CA'))
      const isFed = /^[EQ ]*CA\b/.test(turn)
      const words = rotationWords(text, members).flatMap((s) => s.words)
      const worth = isOwn ? (isFed ? 115 : 85) : isCharged ? 102 : 92
      return played(worth - words.length / 10)
    }
    const { best } = await search(byCombo, {
      job: { starts: [start.replace('N1 CA', 'CA D 4[N2 CA] N1')] },
    })
    expect(best[0].dps).toBeGreaterThan(113)
    expect(best[0].text).toMatch(/CA( D)? \d\[N3 D\]/)
  })

  it('needs no rotation to start from: the team’s kits give some', async () => {
    const { best } = await search(byCharges, {
      job: { starts: [], fromKits: true },
    })
    expect(best[0].dps).toBeGreaterThanOrEqual(112)
    for (const { text } of best)
      for (const { characterKey } of members)
        expect(wordsOf(text, characterKey).length).toBeGreaterThan(0)
  })

  it('finds the same where its plays come back the same', async () => {
    const [a, b] = await Promise.all([
      search(byCharges, { plays: 120 }),
      search(byCharges, { plays: 120 }),
    ])
    expect(b.plays).toEqual(a.plays)
    expect(b.best.map((c) => c.text)).toEqual(a.best.map((c) => c.text))
  })

  it('goes on with what the others found while one play takes long', async () => {
    let asked = 0
    let back = 0
    let meanwhile = 0
    await search(byCharges, {
      plays: 100,
      player: {
        threads: () => 4,
        play: async (play) => {
          if (++asked === 20) {
            const before = back
            await new Promise((done) => setTimeout(done, 100))
            meanwhile = back - before
          }
          back++
          return byCharges(play)
        },
      },
    })
    expect(meanwhile).toBeGreaterThan(50)
  })

  it('tells the best so far, best first, and the last rotations played', async () => {
    const reports: RotationSearchProgress[] = []
    const { best } = await search(byCharges, {
      onProgress: (p) => reports.push(p),
    })
    for (const { top, recent } of reports) {
      const estimates = top.map((c) => c.estimate)
      expect(estimates).toEqual([...estimates].sort((a, b) => b - a))
      expect(recent.length).toBeLessThanOrEqual(RECENT_SHOWN)
    }
    expect(reports.map((p) => p.played)).toEqual(
      reports.map((p) => p.played).sort((a, b) => a - b)
    )
    expect(reports.at(-1)!.top).toEqual(best)
    expect(reports.at(-1)!.stage).toBe('check')
    expect(reports.some((p) => p.recent.some((r) => r.estimate))).toBe(true)
  })

  it('says which plays ended early, being too far behind', async () => {
    const reports: RotationSearchProgress[] = []
    await search(
      (play) => {
        const { dps } = byCharges(play)
        // (it takes Furina's visit as it is)
        const isFar = wordsOf(play.text, 'Furina').join(' ') !== 'E Q'
        const score = played(isFar ? dps / 2 : dps)
        return score.dps < (play.least ?? 0) ? { ...score, low: true } : score
      },
      { onProgress: (p) => reports.push(p) }
    )
    const low = reports.flatMap((p) => p.recent.filter((r) => r.low))
    expect(low.length).toBeGreaterThan(0)
    for (const { estimate } of low) expect(estimate).toBeUndefined()
  })

  it('goes on from what the one before it on its thread found out, with other builds', async () => {
    const thread = climbThread()
    const barred = ({ text }: RotationPlay) => /Neuvillette[^>]*D/.test(text)
    const before = await search(
      (play) => (barred(play) ? undefined : byCharges(play)),
      { thread, plays: 150 }
    )
    expect(before.plays.some(barred)).toBe(true)
    const known = new Set(before.plays.filter(barred).map((p) => p.text))
    const next = async (goesOn: boolean) => {
      const { plays } = await search(
        (play) => played(2 * byCharges(play).dps),
        { thread, goesOn, plays: 150 }
      )
      return plays.filter((p) => known.has(p.text)).length
    }
    expect(await next(true)).toBe(0)
    expect(await next(false)).toBeGreaterThan(0)
  })

  it('goes on past rotations that can’t be played', async () => {
    const { best } = await search((play) =>
      /N1 CA|D/.test(play.text) && play.text !== start
        ? undefined
        : byCharges(play)
    )
    expect(best[0].dps).toBeGreaterThan(108)
    for (const { text } of best) expect(text).not.toContain('D')
  })

  it('ends at its deadline, or when it is stopped', async () => {
    const late = await search(byCharges, { deadline: Date.now() - 1 })
    expect(late).toMatchObject({ ended: 'time', played: 0, best: [] })
    let reports = 0
    const stopped = await search(byCharges, {
      onProgress: () => reports++,
      isCancelled: () => reports > 10,
    })
    expect(stopped.ended).toBe('cancelled')
    expect(stopped.played).toBeLessThan(100)
  })

  it('is over once nothing promises any more', async () => {
    // (nothing may change but whose turn it is, and that is worth nothing)
    const { ended, played: count } = await search(() => played(100), {
      plays: 5000,
      job: {
        written: { text: start, score: played(100) },
        only: {
          order: true,
          visits: false,
          attacks: false,
          actions: false,
          cadence: false,
        },
      },
    })
    expect(ended).toBe('converged')
    expect(count).toBeLessThan(200)
  })
})

describe('the rotations a search gives out', () => {
  const furina = (text: string) => wordsOf(text, 'Furina')

  it('win at every swap time, not by a frame', async () => {
    // (Furina's N1: 8 more as written, 4 less when every swap is a little longer or shorter)
    const { best } = await search(({ text, swapOffset }) => {
      const cliff = furina(text).includes('N1')
      const longer = wordsOf(text, 'Neuvillette').includes('N2')
      return played(cliff ? (swapOffset ? 96 : 108) : longer ? 104 : 100)
    })
    expect(furina(best[0].text)).not.toContain('N1')
    expect(wordsOf(best[0].text, 'Neuvillette')).toContain('N2')
    expect(best[0].estimate).toBeCloseTo(104)
  })

  it('warn of nothing, at no swap time, that the one written doesn’t', async () => {
    const onlyAsWritten = start.replace('E Q', 'E Q N1')
    const score = ({ text, swapOffset }: RotationPlay) => {
      const fragile = text === onlyAsWritten
      const better = wordsOf(text, 'Neuvillette').includes('N2')
      return played(fragile ? 115 : better ? 105 : 100, {
        warnings: [
          'written',
          ...(swapOffset ? ['written, at other swap times'] : []),
          ...(fragile && swapOffset ? ['new'] : []),
        ],
      })
    }
    const { best, plays } = await search(score, {
      job: {
        written: {
          text: start,
          score: score({ text: start }),
          warnings: ['written', 'written, at other swap times'],
        },
      },
    })
    expect(wordsOf(best[0].text, 'Neuvillette')).toContain('N2')
    expect(plays.some(({ text }) => text === onlyAsWritten)).toBe(true)
    for (const { text } of best) expect(text).not.toBe(onlyAsWritten)
  })

  it('need no Energy Recharge that builds don’t reach, however much they deal', async () => {
    const { best } = await search(
      ({ text }) =>
        furina(text).includes('N1')
          ? played(150, { er: { Furina: 300 } })
          : played(100, { er: { Furina: 150 } }),
      {
        job: {
          prices: { Furina: { roll: 1, er: 5, floor: 110, cap: 250 } },
          funded: { Furina: 160 },
        },
      }
    )
    expect(best.length).toBeGreaterThan(0)
    for (const { er } of best) expect(er.Furina).toBeLessThanOrEqual(250)
  })

  it('count what a lower Energy Recharge need frees', async () => {
    // (Neuvillette needs less when Kazuha is played right before: the same DPS, more damage stats)
    const score = ({ text }: RotationPlay) =>
      played(100, {
        er: {
          Neuvillette: /KaedeharaKazuha[^>]*-> Neuvillette/.test(text)
            ? 120
            : 150,
        },
      })
    const from =
      'KaedeharaKazuha E P -> Furina E Q -> Neuvillette Q E CA CA -> KaedeharaKazuha'
    const job = { starts: [from], base: score({ text: from }) }
    const prices = { Neuvillette: { roll: 3, er: 5, floor: 110 } }
    const { best } = await search(score, { job: { ...job, prices } })
    expect(best[0].text).toMatch(/KaedeharaKazuha[^>]*-> Neuvillette/)
    expect(best[0].dps).toBe(100)
    expect(best[0].estimate).toBeCloseTo(100 + (30 / 5) * 3)
    const plain = await search(score, { job })
    expect(plain.best[0].estimate).toBeCloseTo(100)
  })

  it('are ranked by what a fight makes of them where one is given', async () => {
    const { best } = await search(byCharges, {
      objective: ({ dps }) => 300 - dps,
    })
    expect(best[0].dps).toBeLessThan(100)
    expect(best[0].estimate).toBeCloseTo(300 - best[0].dps)
  })

  it('are at most three of one plan, unless only yours is changed', async () => {
    const mostOfOne = (best: readonly { text: string }[]) => {
      const plans = best.map(({ text }) =>
        rotationPlan(setupFirst(rotationWords(text, members), 'Neuvillette'))
      )
      return Math.max(
        ...plans.map((plan) => plans.filter((p) => p === plan).length)
      )
    }
    const { best } = await search(byCharges)
    expect(best.length).toBeGreaterThan(3)
    expect(mostOfOne(best)).toBeLessThanOrEqual(3)
    const { best: yours } = await search(byCharges, {
      job: {
        written: { text: start, score: byCharges({ text: start }) },
        only: {
          order: false,
          visits: false,
          attacks: true,
          actions: true,
          cadence: false,
        },
      },
    })
    expect(mostOfOne(yours)).toBeGreaterThan(3)
  })

  it('have the best few plans of each way the main DPS may use its Burst, however far behind', async () => {
    const isWithout = ({ text }: { text: string }) =>
      !wordsOf(text, 'Neuvillette').includes('Q')
    const { best } = await search(
      (play) => played(byCharges(play).dps / (isWithout(play) ? 2 : 1)),
      { job: { starts: [start, start.replace('Q E N1', 'E N1')] } }
    )
    const without = best.filter(isWithout)
    expect(without.length).toBeGreaterThan(0)
    expect(without.length).toBeLessThanOrEqual(4)
    expect(best.slice(-without.length)).toEqual(without)
    expect(best.length).toBeGreaterThan(without.length + 3)
  })

  it('play out differently: of those that play the same, the one with the fewest words', async () => {
    // (a jump changes nothing here but the text)
    const jumps = / J\b/g
    const { best, plays } = await search(({ text }) =>
      byCharges({ text: text.replace(jumps, '') })
    )
    expect(plays.some(({ text }) => text.match(jumps))).toBe(true)
    expect(best.length).toBeGreaterThan(1)
    for (const { text } of best) expect(text).not.toMatch(jumps)
    const estimates = best.map(({ estimate }) => estimate.toFixed(6))
    expect(new Set(estimates).size).toBe(best.length)
  })

  it('have a member’s visits in a row written as the one visit they are', async () => {
    const { best, plays } = await search(byCharges)
    for (const { text } of [...plays, ...best]) {
      const visits = rotationWords(text, members).slice(0, -1)
      for (const [i, { characterKey }] of visits.entries())
        expect(characterKey).not.toBe(visits[i + 1]?.characterKey)
    }
  })

  it('are each another loop, written from the setup where that plays the same', async () => {
    const from = 'Neuvillette Q E N1 CA -> Furina E Q -> KaedeharaKazuha E P'
    const job = { starts: [`${from} -> Neuvillette`] }
    const { best } = await search(byCharges, { job })
    for (const { text } of best.slice(0, 5))
      expect(text).not.toMatch(/^Neuvillette/)
    const loops = best.map(({ text }) =>
      text.split(' -> ').slice(0, -1).sort().join()
    )
    expect(new Set(loops.slice(0, 8)).size).toBeGreaterThan(4)
    // (a loop that plays worse from its setup stays as it was found)
    const kept = await search(
      (play) => (/^Neuvillette/.test(play.text) ? byCharges(play) : played(80)),
      { job }
    )
    expect(kept.best[0].text).toMatch(/^Neuvillette/)
  })
})
