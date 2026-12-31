import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { CHECKED_OFFSETS } from '../rotationClimb'
import { fromItsSetup, playedAtSwaps, playedInTime } from '../rotationPlayed'
import type { RotationPlay } from '../rotationSearchPool'

const members = (['Bennett', 'HuTao'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const played = (dps: number, more: Partial<RotationScore> = {}) => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
  ...more,
})
const playerOf = (
  score: (play: RotationPlay) => RotationScore | undefined
) => ({
  play: async (play: RotationPlay) => score(play),
})

describe('a rotation played at every swap time', () => {
  it('has its play at the tab’s own, the average of all and all they warn of', async () => {
    const player = playerOf(({ swapOffset = 0, opener }) =>
      played(100 + swapOffset, {
        warnings: [opener!.text, ...(swapOffset ? ['late'] : [])],
      })
    )
    const { score, play, warnings } = (await playedAtSwaps(player, {
      text: 'HuTao E',
      opener: { text: 'Bennett E' },
    }))!
    expect(score.dps).toBe(100)
    const all = CHECKED_OFFSETS.map((offset) => 100 + offset)
    expect(play).toMatchObject({
      text: 'HuTao E',
      dps: 100,
      estimate: all.reduce((sum, dps) => sum + dps, 0) / all.length,
    })
    expect(warnings).toEqual(['Bennett E', 'late'])
  })

  it('is worth what a fight makes of it, where one is given', async () => {
    const own = await playedAtSwaps(
      playerOf(() => played(100)),
      { text: 'HuTao E' },
      ({ dps }) => dps / 4
    )
    expect(own?.play.estimate).toBe(25)
    expect(own?.score).toMatchObject({ dps: 100, objective: 25 })
  })

  it('is none when it can’t be played', async () => {
    const at = { text: 'HuTao E' }
    expect(
      await playedAtSwaps(
        playerOf(() => undefined),
        at
      )
    ).toBeUndefined()
    expect(
      await playedAtSwaps(
        playerOf(() => played(0)),
        at
      )
    ).toBeUndefined()
  })
})

describe('a rotation whose player leaves some of it out each time', () => {
  const text = 'Bennett E -> HuTao E 9[N2 CA] -> Bennett'
  const short = 'Bennett E -> HuTao E 7[N2 CA] -> Bennett'
  const late = { leftOut: [16, 17, 18, 19] }
  const opener = { text: 'HuTao E' }
  const from = async (
    score: (play: RotationPlay) => RotationScore | undefined
  ) => {
    const plays: RotationPlay[] = []
    const player = playerOf((play) => {
      plays.push(play)
      expect(play.opener).toBe(opener)
      return score(play)
    })
    const own = await playedInTime(player, { text, opener }, members)
    return { text: own?.play.text, leftOut: own?.score.leftOut, plays }
  }
  it('is written without it where it plays about the same so', async () => {
    const own = await from((p) =>
      p.text === text ? played(100, late) : played(99.8)
    )
    expect([own.text, own.leftOut]).toEqual([short, undefined])
  })
  it('has a string that is never whole as long as it gets', async () => {
    const own = await from((p) =>
      p.text === text ? played(100, { cut: { 18: 'N1' } }) : played(100)
    )
    expect(own.text).toBe('Bennett E -> HuTao E 8[N2 CA] N1 CA -> Bennett')
  })
  it('stays as it is where that is worse at the other swap times', async () => {
    const own = await from((p) =>
      p.text === text ? played(100, late) : played(p.swapOffset ? 98 : 100)
    )
    expect([own.text, own.leftOut]).toEqual([text, late.leftOut])
  })
  it('is played once where all of it is in time, or it can’t be played', async () => {
    for (const score of [played(100), undefined]) {
      const own = await from(() => score)
      expect(own.text).toBe(score && text)
      expect(own.plays).toHaveLength(CHECKED_OFFSETS.length)
    }
  })
})

describe('a rotation written from its setup', () => {
  const text = 'HuTao E N2 CA N2 CA -> Bennett E Q -> HuTao'
  const turned = 'Bennett E Q -> HuTao E N2 CA N2 CA -> Bennett'
  const from = (score: (play: RotationPlay) => RotationScore | undefined) =>
    fromItsSetup(text, { members, main: 'HuTao', player: playerOf(score) })
  it('is where it plays about the same so', async () => {
    expect(await from(() => played(100))).toBe(turned)
    expect(await from((p) => played(p.text === text ? 100 : 99.8))).toBe(turned)
  })
  it('stays as it is where that is worse, warns of something new or can’t be played', async () => {
    expect(await from((p) => played(p.text === text ? 100 : 99))).toBe(text)
    expect(
      await from((p) =>
        played(100, p.text === text ? {} : { warnings: ['new'] })
      )
    ).toBe(text)
    expect(await from((p) => (p.text === text ? played(100) : undefined))).toBe(
      text
    )
  })
  it('is not played again when it starts there already', async () => {
    const player = playerOf(() => {
      throw new Error('played')
    })
    const at = { members, main: 'HuTao' as CharacterKey, player }
    expect(await fromItsSetup(turned, at)).toBe(turned)
  })
})
