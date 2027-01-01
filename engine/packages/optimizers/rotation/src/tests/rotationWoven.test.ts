import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { allRotationEdits } from '../rotationEdits'
import { oneStrings } from '../rotationKit'
import { burstFillers, cadenceMoves } from '../rotationMacroEdits'
import { mergeRotations } from '../rotationMerge'
import { moveSort } from '../rotationMoves'
import { actionWords } from '../rotationWordParts'
import { wovenEdits } from '../rotationWovenEdits'
import { wrapped, wrappedVisits } from '../rotationWriting'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))
const team = names(['Vesna', 'Odette'])
const words = (text: string) => rotationWords(text, team)

describe('a visit written the shortest way', () => {
  const visit = (text: string) => words(`Vesna ${text}`)[0].words
  const short = (text: string) => wrapped(visit(text)).join(' ')
  it.each([
    ['copies in a row are one group', 'N1 CA N1 CA N1 CA', '3[N1 CA]'],
    ['a group and one more copy too', '2[N1 CA] N1 CA', '3[N1 CA]'],
    ['those round a Skill two', 'N3 CA N3 CA E N3 CA', '2[N3 CA] E N3 CA'],
    ['none is in another', '2[E N1 CA N1 CA]', 'E 2[N1 CA] E 2[N1 CA]'],
    [
      'nor made of the ends of its copies',
      '2[N1 CA E N1 CA]',
      'N1 CA E 2[N1 CA] E N1 CA',
    ],
    ['one may start with a Skill', 'E N3 CA E N3 CA', '2[E N3 CA]'],
    ['two combos in turn are one', 'N1 CA N2 CA N1 CA N2 CA', '2[N1 CA N2 CA]'],
    ['a group starts with an attack', 'E N1 CA E N1 CA E', 'E 2[N1 CA E]'],
    ['Skills alone are none', 'E E', 'E E'],
    [
      'a cancel stays with its attack',
      'CA[cancel] D CA[cancel] D',
      '2[CA[cancel] D]',
    ],
    [
      'waits in a row are one',
      'E W4.5 W0.25 Q? W1 W12f W8f',
      'E W4.75 Q? W1 W20f',
    ],
  ])('%s: "%s"', (_, text, as) => expect(short(text)).toBe(as))

  it('has times out of range in a row as one, apart from waits', () => {
    expect(
      wrapped(['E', 'OUT0.8', 'OUT0.8', 'W5', 'OUT12f', 'OUT0.2']).join(' ')
    ).toBe('E OUT1.6 W5 OUT12f OUT0.2')
  })

  it('is the same however it was written, and plays the same', () => {
    const ways = ['2[N1 CA E] N1 CA E', 'N1 CA E 2[N1 CA E]', '3[N1 CA E]']
    expect(new Set(ways.map(short)).size).toBe(1)
    for (const way of ways)
      expect(actionWords(wrapped(visit(way)))).toEqual(actionWords(visit(way)))
  })

  it('has Normal Attacks in a row as one string, no longer than the member’s', () => {
    const string = (text: string) => oneStrings(visit(text), 'Vesna').join(' ')
    expect(string('E N1 N1 E 2[N1 CA N2]')).toBe('E N2 E N1 CA N3 CA N2')
    expect(string('N3 D N2 N6 N1')).toBe('N3 D N2 N6 N1')
  })

  it('leaves the visits of the rotation it came from as they are', () => {
    const before = words('Odette E -> Vesna N1 CA N1 CA -> Odette')
    const after = words('Odette E E -> Vesna N1 CA N1 CA -> Odette')
    expect(wordsRotationText(wrappedVisits(after, before))).toBe(
      wordsRotationText(after)
    )
    expect(wordsRotationText(wrappedVisits(after, []))).toBe(
      'Odette E E -> Vesna 2[N1 CA] -> Odette'
    )
  })
})

describe('a change inside a repeated combo', () => {
  const edits = (text: string, vocabulary: string[]) =>
    wovenEdits(words(text), {
      main: 'Vesna',
      vocabulary: { Vesna: vocabulary },
      kinds: allRotationEdits,
    }).map(({ steps, sort }) => `${sort}: ${wordsRotationText(steps)}`)

  it('puts a Skill between two of its copies, or in each', () => {
    const own = edits('Vesna E 4[N1 CA]', ['E'])
    expect(own).toContain('main +E: Vesna E 2[N1 CA] E 2[N1 CA]')
    expect(own).toContain('main +E each: Vesna E 4[N1 CA E]')
  })

  it('puts a jump and its plunge there too, in place of a dash', () => {
    const own = edits('Vesna E 4[N1 CA]', ['J HP'])
    expect(own).toContain('main +P: Vesna E 2[N1 CA] J HP 2[N1 CA]')
    expect(own).toContain('main +P each: Vesna E 4[N1 CA J HP]')
    expect(edits('Vesna E 4[N1 CA D]', ['J HP'])).toContain(
      'main +P: Vesna E 2[N1 CA D] N1 CA J HP N1 CA D'
    )
    expect(edits('Vesna E 4[N1 CA]', ['J', 'D']).join()).not.toMatch(/[JD]/)
  })

  it('puts it in place of the dash that ends a combo', () => {
    const own = edits('Vesna E 3[N3 D]', ['E'])
    expect(own).toContain('main +E: Vesna E N3 E 2[N3 D]')
    expect(own).toContain('main +E each: Vesna E 3[N3 E]')
  })

  it('leaves one out, or plays it sooner or later', () => {
    const own = edits('Vesna E 2[N1 CA E]', [])
    expect(own).toContain('main -E: Vesna E 2[N1 CA] E')
    expect(own).toContain('main E moved: Vesna E N1 CA E E N1 CA')
  })

  it('plays a Skill and the attacks up to it once more, or once less', () => {
    const own = edits('Vesna E N4 E 2[N2 E]', [])
    expect(own).toContain('main +N E: Vesna E N4 E 3[N2 E]')
    expect(own).toContain('main -N E: Vesna E N4 E N2 E')
    expect(own).toContain('main +N E: Vesna E 2[N4 E] 2[N2 E]')
  })

  it('writes a Normal Attack string another length everywhere at once', () => {
    expect(edits('Vesna E N1 CA E 2[N1 CA]', [])).toContain(
      'main N each: Vesna E N2 CA E 2[N2 CA]'
    )
  })

  it('plays a short Burst once more where it is ready, and whenever it can be', () => {
    const flins = names(['Flins', 'Odette'])
    const own = (text: string, constellation: number) =>
      wovenEdits(rotationWords(text, flins), {
        main: 'Flins',
        vocabulary: {},
        kinds: allRotationEdits,
        constellations: { Flins: constellation },
      })
        .map(({ steps, sort }) => `${sort}: ${wordsRotationText(steps)}`)
        .filter((text) => text.includes('short Q'))
    expect(own('Flins E N1 E N5 D N5 E Q N2', 0)).toEqual([
      'main +short Q: Flins E N1 E Q N5 D N5 E Q N2',
      'main short Q each: Flins E N1 E Q N5 D N5 E Q N2',
    ])
    expect(own('Flins E N1 E Q N5 D N5 E Q N5 D N2', 0)).toEqual([])
    expect(own('Flins E N1 E Q N5 D N5 E Q N5 D N2', 1)).toEqual([
      'main short Q each: Flins E N1 E Q N5 D N1 E Q N4 D N3 E Q N2 D N2',
    ])
  })

  it('never plays a second Burst', () => {
    const own = edits('Vesna E Q 2[N1 CA]', ['Q', 'Q?'])
    expect(own.length).toBeGreaterThan(0)
    for (const text of own)
      expect(text.match(/Q/g)?.length ?? 0).toBeLessThan(3)
    expect(own.some((text) => text.startsWith('main +Q'))).toBe(false)
  })
})

describe('two changes of one repeated combo put together', () => {
  const merged = (base: string, a: string, b: string) => {
    const steps = mergeRotations(words(base), words(a), words(b))
    return steps && wordsRotationText(steps)
  }
  it('its length and its words', () => {
    expect(
      merged('Vesna E 4[N1 CA]', 'Vesna E 5[N1 CA]', 'Vesna E 4[N1 CA E]')
    ).toBe('Vesna E 5[N1 CA E]')
  })
  it('two of its copies', () => {
    expect(
      merged(
        'Vesna E 4[N1 CA]',
        'Vesna E N1 CA E 3[N1 CA]',
        'Vesna E 3[N1 CA] E N1 CA'
      )
    ).toBe('Vesna E N1 CA E 2[N1 CA] E N1 CA')
  })
  it('not two other lengths', () => {
    expect(
      merged('Vesna E 4[N1 CA]', 'Vesna E 5[N1 CA]', 'Vesna E 3[N1 CA]')
    ).toBeUndefined()
  })
})

describe('what is played in place of a Burst without its Energy', () => {
  it('a Normal Attack string or a combo with a Charged Attack', () => {
    expect(burstFillers(['E', 'N1', 'N3', 'CA', '2[N1 CA]'])).toEqual([
      'N1',
      'N3',
      '[N1 CA]',
      '[N2 CA]',
      '[N3 CA]',
    ])
    expect(burstFillers(['E', 'Q'])).toEqual([])
  })

  it('every one is tried, whether the Burst has one already or not', () => {
    const fillers = ['N1', '[N2 CA]']
    const tried = (text: string) =>
      cadenceMoves(words(text), 'Vesna', [], fillers).map(wordsRotationText)
    for (const text of ['Vesna E Q', 'Vesna E Q?'])
      expect(tried(text)).toEqual(
        expect.arrayContaining(['Vesna E Q?/N1', 'Vesna E Q?/[N2 CA]'])
      )
    const own = tried('Vesna E Q?/N1')
    expect(own).toContain('Vesna E Q?/[N2 CA]')
    expect(own).toContain('Vesna E Q')
    expect(own).not.toContain('Vesna E Q?/N1')
  })

  it('is a sort of change of its own', () => {
    expect(
      moveSort(words('Vesna E Q'), words('Vesna E Q?/[N2 CA]'), 'Vesna').sort
    ).toBe('main filler')
  })
})
