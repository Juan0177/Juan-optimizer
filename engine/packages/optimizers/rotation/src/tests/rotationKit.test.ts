import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { rotationEdits, rotationVocabulary } from '../rotationEdits'
import {
  burstsWhenReady,
  pressesApart,
  readySkills,
  shortBursts,
  skillTurns,
} from '../rotationKit'
import { rotationParts, startRotations } from '../rotationStarts'
import { actionWords } from '../rotationWordParts'
import { wrapped } from '../rotationWriting'

const turns = (
  characterKey: CharacterKey,
  lead: string,
  combo: string,
  cut = false,
  { team = [characterKey], constellation = 0 } = {}
) =>
  skillTurns({ characterKey, constellation, team }, lead, combo, cut)?.map(
    (words) => wrapped(words).join(' ')
  )

describe('a turn with a Skill whenever it is ready again', () => {
  it('follows a Skill its own hits fill, faster with every use, to its last one', () => {
    expect(turns('Danica', 'E', 'N4 D', true)).toEqual([
      'E N4 E 2[N2 E] N1 E',
      'E N4 E N2 E',
      'E N4 E 2[N2 E]',
      'E N4 E 2[N2 E] N1 E',
      'E N4 E 2[N2 E] 2[N1 E]',
    ])
  })

  it('has it between whole combos, where its cooldown is over', () => {
    const [usual, ...ends] = turns('Keqing', 'E Q', 'N3 CA')!
    expect(usual).toMatch(/^E Q \d\[N3 CA\] E N3/)
    expect(ends).toEqual([expect.stringMatching(/^E Q \d\[N3 CA\] E$/)])
    expect(turns('Vesna', 'E', 'N1 CA')).toContain('E 4[N1 CA E]')
  })

  it('plays it in place of the dash that ends a combo', () => {
    for (const turn of turns('Xiao', 'E', 'N6 D', true)!)
      expect(turn).not.toMatch(/E D|D E/)
  })

  it('has no Normal Attack string longer than its kit’s', () => {
    expect(turns('Ningguang', 'E', 'N1')).toEqual(['E 10[N1]', 'E 12[N1] E'])
    expect(turns('Klee', 'E', 'N3')).toEqual(['E N3 E 5[N3]'])
  })

  it('has a second charge played at once, though no more come in time', () => {
    expect(turns('Klee', 'E', 'N3 D', true)).toEqual(['E N1 E 5[N3 D] N1'])
  })

  it('is none for a Skill on its cooldown for the whole turn, or a combo it can’t play', () => {
    expect(turns('HuTao', 'E', 'N2 CA')).toBeUndefined()
    expect(turns('Danica', 'E', 'N1 CA')).toBeUndefined()
  })

  it('is played as in its team: Varka’s second Skill is of a teammate’s element', () => {
    expect(turns('Varka', 'E', 'N5 D', true)).toBeUndefined()
    expect(
      turns('Varka', 'E', 'N5 D', true, { team: ['Varka', 'Bennett'] })
    ).toContain('E N5 D N2 E')
  })

  it('follows a Skill that needs what its attacks fill, not a cooldown', () => {
    expect(turns('Lohen', 'E', 'N5 D', true)).toContain('E 3[N4 E]')
  })

  it('is one start of a search with all its ends, the usual one first', () => {
    const members = (['Danica', 'Diona'] as const).map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    const starts = startRotations(rotationParts(members, 'Danica')).map(
      (ways) => ways.map((steps) => steps.at(-2)!.words.join(' '))
    )
    expect(starts).toContainEqual([
      ...new Set(turns('Danica', 'E', 'N4 D', true)),
    ])
    for (const ways of starts) expect(new Set(ways).size).toBe(ways.length)
  })
})

describe('a held Skill', () => {
  const triedAgain = (main: CharacterKey) => {
    const members = ([main, 'Bennett'] as const).map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    return startRotations(rotationParts(members, main))
      .flat()
      .map((steps) => steps.at(-2)!.words.join(' '))
      .filter((turn) => turn.includes('hE?'))
  }

  it('is tried again after every hit or two of a turn: its team may fill it sooner', () => {
    expect(triedAgain('Kinich')).toEqual(
      expect.arrayContaining(['E 13[N1 hE?]', 'E 8[N2 hE?]'])
    )
  })

  it('…not that of a kit without one', () => {
    expect(triedAgain('HuTao')).toEqual([])
  })
})

describe('the turns of a main DPS with a constellation', () => {
  it('are those it makes room for, and as other ways to play the same start those without it', () => {
    const starts = (constellation: number) =>
      startRotations(
        rotationParts(
          [{ characterKey: 'Neuvillette', name: 'Neuvillette' }],
          'Neuvillette',
          { Neuvillette: constellation }
        )
      ).map((ways) => ways.map((steps) => steps[0].words.join(' ')))
    const [three, one] = [
      ['E Q 3[CA]', 'E Q 3[CA] E'],
      ['E Q CA', 'E Q CA E'],
    ]
    expect(starts(0)).toContainEqual(three)
    expect(starts(6)).toContainEqual([...one, ...three])
  })
})

describe('a short Burst, for part of its Energy and with no cooldown', () => {
  const flins = (constellation: number) => ({
    characterKey: 'Flins' as const,
    constellation,
    team: ['Flins' as const],
  })
  const words = (text: string) =>
    actionWords(
      rotationWords(`Flins ${text}`, [
        { characterKey: 'Flins', name: 'Flins' },
      ])[0].words
    )
  const text = (own: string[] | undefined) => own && wrapped(own).join(' ')

  it('is in a turn after each Skill that makes it ready, as many as its constellation allows', () => {
    const own = (constellation: number) =>
      turns('Flins', 'E', 'N5 D', true, { constellation })!.at(-1)
    expect(own(0)).toBe('E N1 E Q N5 D N5 E Q')
    expect(own(1)).toBe('E 2[N1 E Q N5 D] N1 E Q')
  })

  it('…and so in the turns a search starts from', () => {
    const starts = (constellation: number) =>
      startRotations(
        rotationParts([{ characterKey: 'Flins', name: 'Flins' }], 'Flins', {
          Flins: constellation,
        })
      )
        .flat()
        .map((steps) => steps[0].words.join(' '))
    const three = 'E 2[N1 E Q N5 D] N1 E Q'
    expect(starts(0)).not.toContain(three)
    expect(starts(1)).toContain(three)
  })

  it('is ready once for each of those Skills, but for the ones the visit has', () => {
    const none = words('E N1 E N5 D N2 E N2')
    expect(shortBursts(flins(1), none)).toEqual([2, 6])
    expect(shortBursts(flins(1), words('E N1 E Q N5 D N2 E N2 Q'))).toEqual([])
    expect(shortBursts(flins(1), words('E N5 D N5'))).toEqual([])
  })

  it('is played whenever its Skill can make it ready, between the attacks a visit has', () => {
    const attacks = words('N1 D N5 D N5 D N5 D N2')
    const own = (constellation: number) =>
      text(burstsWhenReady(flins(constellation), ['E'], attacks))
    expect(own(0)).toBe('E N1 E Q N5 D N5 E Q N5 D N2')
    expect(own(1)).toBe('E N1 E Q N5 D N1 E Q N4 D N3 E Q N2 D N2')
    expect(burstsWhenReady(flins(1), ['E'], [])).toBeUndefined()
  })

  it('is none for a kit with only its full one', () => {
    const vesna = {
      characterKey: 'Vesna',
      constellation: 6,
      team: ['Vesna'],
    } as const
    expect(shortBursts(vesna, ['E', 'N1', 'CA'])).toEqual([])
    expect(burstsWhenReady(vesna, ['E'], ['N1', 'CA'])).toBeUndefined()
  })
})

describe('a Skill that only begins with a press', () => {
  const partsOf = (keys: CharacterKey[]) =>
    rotationParts(
      keys.map((characterKey) => ({ characterKey, name: characterKey })),
      keys[0]
    )

  it('is played to its end by the main DPS: every leap of Gaming’s is one to his plunge', () => {
    const turns = startRotations(partsOf(['Gaming', 'Bennett'])).flatMap(
      (ways) => ways.map((steps) => actionWords(steps.at(-2)!.words))
    )
    expect(turns.some((words) => words.join(' ').includes('E P N'))).toBe(true)
    for (const words of turns)
      words.forEach((word, i) => {
        if (word === 'E') expect(words[i + 1]).toBe('P')
      })
  })

  it('…and by a support: Xianyun’s and Kazuha’s leap, Nilou’s dance', () => {
    const { visits } = partsOf(['Xiao', 'Xianyun', 'KaedeharaKazuha', 'Nilou'])
    const first = (key: CharacterKey) => visits.get(key)![0].words.join(' ')
    expect(first('Xianyun')).toBe('E P Q')
    expect(first('KaedeharaKazuha')).toBe('E P Q')
    expect(first('Nilou')).toBe('E E E E Q')
  })

  it('…and is added so', () => {
    const steps = rotationWords('Gaming Q N2 -> Bennett E Q', [
      { characterKey: 'Gaming', name: 'Gaming' },
      { characterKey: 'Bennett', name: 'Bennett' },
    ])
    const { Gaming, Bennett } = rotationVocabulary(steps)
    expect(Gaming).toContain('E P')
    expect(Bennett?.filter((word) => word.startsWith('E'))).toEqual(['E'])
  })
})

describe('a turn’s combo with an attack of another kind', () => {
  const mixedOf = (...keys: CharacterKey[]) =>
    rotationParts(
      keys.map((characterKey) => ({ characterKey, name: characterKey })),
      keys[0]
    ).mixed.map(({ words }) => words.join(' '))

  it('is one Charged Attack before strings alone, as its member may start one', () => {
    expect(mixedOf('Arlecchino', 'Bennett')).toContain('CA 6[N3 D]')
    expect(mixedOf('Keqing', 'Bennett')).toContain('N1 CA 6[N3 D]')
  })

  it('or a plunge after each Charged Attack, in a team for plunges', () => {
    const plunges = /^\d\[N2 CA J HP\[collision\]\]$/
    expect(mixedOf('Diluc', 'Xianyun').some((own) => plunges.test(own))).toBe(
      true
    )
    expect(mixedOf('Diluc', 'Bennett').join()).not.toMatch(/P/)
  })
})

describe('a team for plunges', () => {
  const PLUNGES = /J HP\[collision\]/
  const turnsOf = (...keys: CharacterKey[]) =>
    startRotations(
      rotationParts(
        keys.map((characterKey) => ({ characterKey, name: characterKey })),
        keys[0]
      )
    ).map(([steps]) => steps.at(-2)!.words.join(' '))

  it('starts from a turn of them for a melee main DPS without a template', () => {
    const turns = turnsOf('Diluc', 'Xianyun', 'Furina', 'Bennett')
    expect(turns[0]).toBe('E Q 7[J HP[collision]]')
    expect(turns.slice(1)).toContain('E 7[J HP[collision]]')
    expect(turns.some((turn) => !PLUNGES.test(turn))).toBe(true)
  })

  it('…not without the plunger, for one who can’t, or one whose Skill leaps to its own', () => {
    for (const [main, ...rest] of [
      ['Diluc', 'Furina', 'Bennett'],
      ['Klee', 'Xianyun', 'Bennett'],
      ['Gaming', 'Xianyun', 'Bennett'],
    ] satisfies CharacterKey[][])
      expect(turnsOf(main, ...rest).join(' ')).not.toMatch(PLUNGES)
  })
})

describe('a Skill pressed again after leaving the field', () => {
  it('still counts for some kits, not where it waits for a cooldown or a stance is gone', () => {
    for (const key of ['Mitya', 'Odette', 'Keqing'] as const)
      expect(pressesApart(key), key).toBe(true)
    for (const key of ['Amber', 'Bennett', 'Clorinde', 'Nilou'] as const)
      expect(pressesApart(key), key).toBe(false)
  })
})

describe('the Skills of a visit its member need not wait for', () => {
  const words = (text: string) =>
    rotationWords(`Danica ${text}`, [
      { characterKey: 'Danica', name: 'Danica' },
    ])[0].words
  const ready = (visit: string, before: string[] = []) =>
    readySkills(
      { characterKey: 'Danica', constellation: 0, team: ['Danica'] },
      before,
      words(visit)
    )?.join(' ')

  it('are those its attacks made ready, not those a cooldown is left for', () => {
    expect(ready('E N4 E 2[N2 E]')).toBe('E N4 E 2[N2 E]')
    expect(ready('E N1 E E')).toBe('E N1')
  })

  it('count what it played earlier', () => {
    expect(ready('E N1')).toBe('E N1')
    expect(ready('E N1', ['E'])).toBe('N1')
  })
})

describe('a support with a Charged Attack that spends what it stored', () => {
  const played = (support: CharacterKey) => {
    const steps = rotationWords(
      `Sucrose E -> Odette E E -> ${support} E Q -> YumemizukiMizuki E W8 -> Sucrose`,
      (['YumemizukiMizuki', support, 'Odette', 'Sucrose'] as const).map(
        (characterKey) => ({ characterKey, name: characterKey })
      )
    )
    const vocabulary = rotationVocabulary(steps)
    return {
      vocabulary,
      edits: rotationEdits(steps, vocabulary).map(wordsRotationText),
    }
  }

  it.each(allTravelerKeys)('%s may play it after a Normal Attack', (key) => {
    const { vocabulary, edits } = played(key)
    expect(vocabulary[key]).not.toContain('CA')
    expect(vocabulary.Odette).not.toContain('N1 CA')
    for (const visit of ['E N1 CA Q', 'E Q N1 CA'])
      expect(edits).toContain(
        `Sucrose E -> Odette E E -> ${key} ${visit} -> YumemizukiMizuki E W8 -> Sucrose`
      )
  })

  it('Columbina may play hers at once, others none', () => {
    expect(played('Columbina').vocabulary.Columbina).toContain('CA')
    expect(played('Bennett').vocabulary.Bennett?.join(' ')).not.toContain('CA')
  })
})
