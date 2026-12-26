import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { climbThread } from '../rotationClimbHost'
import type { FightStart } from '../rotationFirst'
import { firstRotationStarts } from '../rotationFirst'
import { searchFirstRotation } from '../rotationFirstSearch'
import type { RotationPlay } from '../rotationSearchPool'

const members = (['Bennett', 'Xiangling'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const text = 'Bennett E Q -> Xiangling Q E N3 -> Bennett'
const steady: FightStart = { counted: false, zeroEnergy: false }
const played = (dps: number, more: Partial<RotationScore> = {}) => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
  ...more,
})

/** Searches with a made-up player: what a play of the rotation with an opener comes to */
async function search(
  score: (opener: string, play: RotationPlay) => RotationScore,
  start: FightStart = steady,
  options: Partial<Parameters<typeof searchFirstRotation>[0]> = {}
) {
  const plays: RotationPlay[] = []
  const tried: string[] = []
  const thread = climbThread()
  const found = await searchFirstRotation({
    job: { members, main: 'Xiangling', text, start, base: played(100) },
    player: {
      threads: () => 4,
      play: async (play) => {
        plays.push(play)
        return score(play.opener!.text, play)
      },
    },
    thread,
    fightSeconds: 90,
    deadline: Number.POSITIVE_INFINITY,
    onTrying: (opener) => tried.push(opener),
    ...options,
  })
  thread.release()
  return { ...found, plays, tried }
}
const bursts = (opener: string) =>
  rotationWords(opener, members).flatMap((s) =>
    s.words.filter((w) => w === 'Q').map(() => s.characterKey)
  )

describe('the search for a rotation’s first round', () => {
  it('finds none for one that needs none, tried without one first', async () => {
    const { opener, best, plays } = await search(() => played(100))
    expect(plays[0].opener).toEqual({ text: '', counted: false })
    expect(opener).toBeUndefined()
    expect(best?.text).toBe('')
  })
  it('finds the setup that is worth playing, and says what it tries', async () => {
    const { opener, tried } = await search((own) =>
      played(/Xiangling E/.test(own) ? 110 : 100)
    )
    expect(opener).toEqual({ text: 'Xiangling E', counted: false })
    expect(tried.length).toBeGreaterThan(0)
  })
  it('leaves a setup that adds next to nothing, and Bursts used early', async () => {
    const { opener } = await search((own) =>
      played(/Xiangling E/.test(own) ? 101.5 : 100)
    )
    expect(opener).toBeUndefined()
    const { plays } = await search(
      (own) => played(/Q/.test(own) ? 120 : 100),
      steady,
      {
        job: {
          members,
          main: 'Xiangling',
          text,
          start: steady,
          base: played(100),
          given: ['Bennett E Q'],
        },
      }
    )
    expect(plays.filter((p) => /Q/.test(p.opener!.text))).toEqual([])
  })
  it('leaves setups that only win at the tab’s own swap time', async () => {
    // (without one the rotation is unlucky at that swap time alone, so all of them look better)
    const { opener, plays } = await search((own, { swapOffset }) =>
      played(own ? 104 : swapOffset ? 104 : 100)
    )
    expect(opener).toBeUndefined()
    const none = plays.filter((p) => !p.opener!.text).map((p) => p.swapOffset)
    expect(none.sort((a, b) => a! - b!)).toEqual([-4, -2, 0, 2, 4])
  })
  it('with no Energy at a steady pace counts how the fight begins too', async () => {
    const { opener, plays } = await search(
      (own, play) => played(play.rotations && /N2 E/.test(own) ? 130 : 100),
      { counted: false, zeroEnergy: true }
    )
    expect(opener?.text).toMatch(/N2 E/)
    expect(opener?.counted).toBe(false)
    const begun = plays.filter((p) => p.rotations)
    expect(begun.length).toBe(plays.length / 2)
    for (const play of begun) expect(play.opener?.counted).toBe(true)
  })
  it('counted from the start is played once each, as the first of the rotations', async () => {
    const { opener, plays } = await search(
      (own) => played(/Xiangling E .*Q/.test(own) ? 110 : 100),
      { counted: true, zeroEnergy: false }
    )
    expect(opener?.counted).toBe(true)
    expect(opener?.text).toMatch(/Xiangling E .*Q/)
    expect(plays.every((p) => p.rotations === undefined)).toBe(true)
    expect(
      plays.filter((p) => p.opener!.text).every((p) => p.opener!.counted)
    ).toBe(true)
  })
  it('with no Energy plays no Burst that nothing could have charged', async () => {
    const { opener, plays } = await search(
      (own) => {
        const waiting = [...new Set(bursts(own))]
        return played(
          100 + 4 * waiting.length,
          waiting.length ? { waiting } : {}
        )
      },
      { counted: true, zeroEnergy: true }
    )
    expect(plays.every((p) => p.opener!.text)).toBe(true)
    expect(opener).toEqual({
      text: 'Bennett E -> Xiangling E N3',
      counted: true,
    })
  })
  it('takes the one with the least to learn of those as good, and none that warns', async () => {
    const { opener } = await search((own) =>
      played(/Xiangling (E|hE)/.test(own) ? 110 : /D/.test(own) ? 150 : 100, {
        ...(/\bD\b/.test(own) && { warnings: ['dash'] }),
      })
    )
    expect(opener?.text).toBe('Xiangling E')
  })
  it('asks nothing for one the player has already: theirs stays unless another beats it', async () => {
    const own = 'Bennett E -> Xiangling N2'
    const at = { counted: true, zeroEnergy: true }
    const job = {
      members,
      main: 'Xiangling' as CharacterKey,
      text,
      start: at,
      base: played(100),
      given: [`${own} -> Bennett`],
    }
    const { opener } = await search(() => played(100), at, { job })
    expect([own, 'Bennett E -> Xiangling E N3']).toContain(opener?.text)
    const worth = (opener: string) => played(opener === own ? 100.5 : 100)
    expect((await search(worth, at, { job })).opener?.text).toBe(own)
    expect(
      (await search(worth, at, { job: { ...job, given: [] } })).opener?.text
    ).toBe('Bennett E -> Xiangling E N3')
  })
  it('quickly, tries only what it starts from, one like another rotation’s with it', async () => {
    const at = { counted: true, zeroEnergy: true }
    const starts = firstRotationStarts(
      rotationWords(text, members),
      at,
      members
    ).map(wordsRotationText)
    const alike = 'Bennett N1 E -> Xiangling E N3'
    expect(starts).not.toContain(alike)
    const quickly = async (like?: { text: string; opener: string }) => {
      const { opener, plays } = await search(
        (own) => played(/N1 E/.test(own) ? 110 : 100),
        at,
        {
          job: {
            members,
            main: 'Xiangling',
            text,
            start: at,
            base: played(100),
            quick: true,
            like,
          },
        }
      )
      return { opener, tried: new Set(plays.map((p) => p.opener!.text)) }
    }
    // (…and two of them in one)
    const both = 'Bennett E E -> Xiangling Q E N3'
    expect((await quickly()).tried).toEqual(new Set([both, ...starts]))
    const { opener, tried } = await quickly({
      text: 'Bennett E Q -> Xiangling Q E N2 -> Bennett',
      opener: 'Bennett N1 E -> Xiangling E N2',
    })
    expect([...tried]).toEqual(expect.arrayContaining([alike, ...starts]))
    expect(opener).toEqual({ text: alike, counted: true })
  })
  it('stopped before anything was tried, still writes one out with no Energy', async () => {
    const stopped = { isCancelled: () => true }
    expect((await search(() => played(100), steady, stopped)).opener).toBe(
      undefined
    )
    expect(
      (
        await search(
          () => played(100),
          { counted: false, zeroEnergy: true },
          stopped
        )
      ).opener
    ).toEqual({ text: 'Bennett E -> Xiangling E N3', counted: false })
  })
})
