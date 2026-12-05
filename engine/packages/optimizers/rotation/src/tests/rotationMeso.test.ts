import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import {
  allRotationEdits,
  fieldHits,
  keepsPlayable,
  rotationVocabulary,
} from '../rotationEdits'
import { funnelMoves } from '../rotationMacroEdits'
import {
  mesoEdits,
  splitTails,
  tunedWaits,
  wrapRepeats,
} from '../rotationMesoEdits'
import type { RotationProfile } from '../rotationProfile'
import { searchRotations } from '../rotationSearch'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

describe('compound changes in one step', () => {
  it('a repeated motif written as a group', () => {
    expect(
      wrapRepeats(['E', 'N1', 'CA', 'N1', 'CA', 'N1', 'CA', 'Q'])
    ).toContainEqual(['E', '3[N1 CA]', 'Q'])
    expect(wrapRepeats(['E', 'Q'])).toEqual([])
  })
  it('a group’s last copy cut short, or followed by a shorter Normal Attack', () => {
    const tails = splitTails(['E', '3[N3 CA]', 'Q'])
    expect(tails).toContainEqual(['E', '2[N3 CA]', 'N3', 'Q'])
    expect(tails).toContainEqual(['E', '2[N3 CA]', 'N2', 'CA', 'Q'])
    expect(tails).toContainEqual(['E', '3[N3 CA]', 'N2', 'Q'])
  })
  it('a wait a little longer or shorter, in seconds or frames', () => {
    expect(tunedWaits(['E', 'W1.1', 'Q'])).toContainEqual(['E', 'W0.6', 'Q'])
    expect(tunedWaits(['E', 'W1.1', 'Q'])).toContainEqual(['E', 'W2.1', 'Q'])
    expect(tunedWaits(['hE', 'D', 'W45f'])).toContainEqual(['hE', 'D', 'W57f'])
    expect(tunedWaits(['E', 'W0.1'])).not.toContainEqual(['E', 'W-0.1'])
  })
  it('the main DPS’s combo swapped for another about as long, and its template’s turn', () => {
    const members = names(['HuTao', 'Xingqiu'])
    const steps = rotationWords('Xingqiu E Q -> HuTao E 4[N2 CA] Q', members)
    const vocabulary = rotationVocabulary(steps)
    const edits = mesoEdits(steps, {
      carry: 'HuTao',
      members,
      vocabulary,
      kinds: allRotationEdits,
      plunges: false,
    }).map(wordsRotationText)
    // (4[N2 CA] takes about 6 s, N3 CA D 2.2 s)
    expect(edits).toContain('Xingqiu E Q -> HuTao E 3[N3 CA D] Q')
    expect(fieldHits(['4[N2 CA]'])).toBe(12)
    // (her turn as her own template plays it, her Burst kept)
    expect(edits).toContain('Xingqiu E Q -> HuTao E 8[N2 CA J] N2 CA J Q')
  })
  it('with a plunger’s buff, jump-plunges for the main DPS as one', () => {
    const members = names(['Xiao', 'Xianyun'])
    const steps = rotationWords('Xianyun E Q -> Xiao E Q 6[N1 CA]', members)
    const vocabulary = rotationVocabulary(steps)
    expect(vocabulary.Xiao).toContain('J HP')
    const edits = mesoEdits(steps, {
      carry: 'Xiao',
      members,
      vocabulary,
      kinds: allRotationEdits,
      plunges: true,
    }).map(wordsRotationText)
    expect(edits).toContain('Xianyun E Q -> Xiao E Q 4[J HP]')
  })
  it('a Charged Attack and its dash as one cancelled Charged Attack', () => {
    const members = names(['Arlecchino', 'Bennett'])
    const steps = rotationWords(
      'Bennett E Q -> Arlecchino E N2 CA D N3',
      members
    )
    const edits = mesoEdits(steps, {
      carry: 'Arlecchino',
      members,
      vocabulary: { Arlecchino: ['CA[cancel] D', 'CA', 'D', 'N2', 'N3'] },
      kinds: allRotationEdits,
      plunges: false,
    }).map(wordsRotationText)
    expect(edits).toContain('Bennett E Q -> Arlecchino E N2 CA[cancel] D N3')
  })
})

describe('a move of more than one word', () => {
  const members = names(['RaidenShogun', 'Bennett'])
  const words = (text: string) => rotationWords(text, members)
  const seed = words('Bennett N1 Q N1 E -> Raiden E Q 3[N4 CA]')
  it('is as playable as the rotation it came from', () => {
    expect(
      keepsPlayable(
        seed,
        words('Bennett N1 Q N1 E -> Raiden E Q 2[N4 CA] N3 CA')
      )
    ).toBe(true)
    // (two Normal Attack strings in a row, and the Burst left out from between two)
    expect(
      keepsPlayable(
        seed,
        words('Bennett N1 Q N1 E -> Raiden E Q 2[N4 CA] N3 N4')
      )
    ).toBe(false)
    expect(
      keepsPlayable(seed, words('Bennett N1 N1 E -> Raiden E Q 3[N4 CA]'))
    ).toBe(false)
  })
})

describe('kits’ and weapons’ own words', () => {
  const members = names(['Xilonen', 'Faruzan', 'Xiangling', 'Mavuika'])
  const steps = rotationWords(
    'Xilonen E N1 -> Faruzan E Q -> Xiangling E Q -> Mavuika E 4[N3 CA]',
    members
  )
  it('Xilonen’s N2, Faruzan’s Charged Attack before her C6', () => {
    const vocabulary = rotationVocabulary(steps)
    expect(vocabulary.Xilonen).toContain('N2')
    expect(vocabulary.Faruzan).toContain('CA')
    expect(rotationVocabulary(steps, { Faruzan: 6 }).Faruzan).not.toContain(
      'CA'
    )
  })
  it('"E!" with a Sacrificial weapon', () => {
    const vocabulary = rotationVocabulary(
      steps,
      {},
      {
        weapons: { Xiangling: 'SacrificialJade', Faruzan: 'SacrificialBow' },
      }
    )
    expect(vocabulary.Faruzan).toContain('E!')
    expect(vocabulary.Xilonen).not.toContain('E!')
  })
  it('a member 20% of the time on the field gets field combos', () => {
    expect(rotationVocabulary(steps).Xiangling).not.toContain('N3')
    expect(
      rotationVocabulary(steps, {}, { fieldShare: { Xiangling: 0.25 } })
        .Xiangling
    ).toContain('N3')
  })
})

describe('particles a member’s own Skill makes', () => {
  it('a short wait after it, when they land with another member on the field', () => {
    const members = names(['Bennett', 'Xiangling'])
    const steps = rotationWords('Bennett E Q -> Xiangling Q E N3', members)
    const moves = funnelMoves(
      steps,
      [
        {
          characterKey: 'Xiangling',
          cost: 0.1,
          batteries: [],
          missesOwn: true,
        },
      ],
      allRotationEdits
    ).map(wordsRotationText)
    expect(moves).toContain('Bennett E Q -> Xiangling Q E W0.3 N3')
  })
})

describe('the main DPS’s role', () => {
  const members = names(['Bennett', 'HuTao'])
  const profile = (hutao: number): RotationProfile => ({
    field: { Bennett: 20 - hutao, HuTao: hutao },
    damage: { Bennett: 0.1, HuTao: 0.9 * (hutao / 16) },
    bursts: {},
    buffs: {},
    catches: {},
  })
  it('is kept: a rotation that hands the field to a support is left out', async () => {
    const result = await searchRotations({
      seed: 'Bennett E Q -> HuTao E 4[N2 CA] Q',
      members,
      // (Hu Tao's field time falls to a quarter with "N1" written for Bennett: the best DPS)
      score: async (texts) =>
        texts.map((text): RotationScore => {
          const handed = /Bennett[^>]*N1/.test(text)
          return {
            dps: handed ? 200 : 100,
            time: 20,
            er: {},
            warnings: [],
            profile: profile(handed ? 4 : 16),
          }
        }),
      deadline: Date.now() + 60_000,
      maxRounds: 2,
    })
    expect(result.best.some((c) => /Bennett[^>]*N1/.test(c.text))).toBe(false)
  })
})
