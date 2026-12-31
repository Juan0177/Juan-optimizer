import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { rotationSpans } from '../../rotationSpans'
import { rotationWords, wordsRotationText } from '../../rotationWords'

const team = (names: Record<string, string>) =>
  Object.entries(names).map(([characterKey, name]) => ({
    characterKey: characterKey as CharacterKey,
    name,
  }))
const russian = team({
  Ineffa: 'Инеффа',
  Columbina: 'Коломбина',
  Sucrose: 'Сахароза',
  Flins: 'Флинс',
})
const steps = (text: string, members = russian) => {
  const r = parseRotation(text, members)
  return {
    steps: r.steps.map(
      (s) => `${s.characterKey} ${s.actions.map((a) => a.text).join(' ')}`
    ),
    warnings: r.warnings,
  }
}

describe('rotation names in any language', () => {
  it('matches Cyrillic names (as the Russian UI shows them)', () => {
    expect(
      steps('Инеффа Q E -> Коломбина E Q -> Сахароза E -> Флинс E')
    ).toEqual({
      steps: ['Ineffa Q E', 'Columbina E Q', 'Sucrose E', 'Flins E'],
      warnings: [],
    })
  })
  it('splits a rotation written without arrows at each member name', () => {
    // as reported: "Инеффа Q E Коломбина E Q Сахароза E Флинс E E Q N3 N3 E Q N3 Сахароза E"
    expect(
      steps(
        'Инеффа Q E Коломбина E Q Сахароза E Флинс E E Q N3 N3 E Q N3 Сахароза E'
      ).steps
    ).toEqual([
      'Ineffa Q E',
      'Columbina E Q',
      'Sucrose E',
      'Flins E E Q N3 N3 E Q N3',
      'Sucrose E',
    ])
    const en = team({ Ineffa: 'Ineffa', Columbina: 'Columbina' })
    expect(steps('Ineffa Q E Columbina E Q', en).steps).toEqual([
      'Ineffa Q E',
      'Columbina E Q',
    ])
  })
  it('ignores case and accents, and matches a name start in any script', () => {
    expect(steps('инеффа Q -> КОЛОМБ E').steps).toEqual([
      'Ineffa Q',
      'Columbina E',
    ])
    const accented = team({ Ineffa: 'Ïneffa' })
    expect(steps('ineffa E', accented).steps).toEqual(['Ineffa E'])
  })
  it('keeps a several-word name whole and never splits inside a note', () => {
    const kazuha = team({
      KaedeharaKazuha: 'Kaedehara Kazuha',
      Bennett: 'Bennett',
    })
    expect(steps('Kaedehara Kazuha E Q Bennett E', kazuha).steps).toEqual([
      'KaedeharaKazuha E Q',
      'Bennett E',
    ])
    expect(
      steps('Bennett E (before Kaedehara Kazuha) Q', kazuha).steps
    ).toEqual(['Bennett E Q'])
  })
  it('preserves the Skills in the rotation search’s spaced Valeriy steps', () => {
    const members = team({
      Mitya: 'Mitya',
      Anastasya: 'Anastasya',
      Valeriy: 'Valeriy',
      Odette: 'Odette',
    })
    const text =
      'Odette E E -> Ana E Q -> Val E E C -> Mitya C tE -> Val Q C -> Mitya tE C Q C'
    const spaced = wordsRotationText(
      rotationWords(text.replace('Val E E C', 'Val EEC'), members)
    )
    expect(spaced).toBe(text)
    const val = rotationWords(spaced, members).find(
      (step) => step.characterKey === 'Valeriy'
    )
    expect(val).toMatchObject({ name: 'Val', words: ['E', 'E', 'C'] })
    expect(steps(spaced, members)).toMatchObject({
      steps: [
        'Odette E E',
        'Anastasya E Q',
        'Valeriy E E C',
        'Mitya C tE',
        'Valeriy Q C',
        'Mitya tE C Q C',
      ],
      warnings: [],
    })
    expect(
      rotationSpans(spaced, members)
        .filter(({ kind }) => kind === 'member')
        .map(({ from, to }) => spaced.slice(from, to))
    ).toEqual(['Odette', 'Ana', 'Val', 'Mitya', 'Val', 'Mitya'])
  })
  it('ends a partial name before an action that would extend it', () => {
    const members = team({ Arlecchino: 'Arlecchino', Bennett: 'Bennett' })
    expect(steps('Arl E -> Bennett E', members).steps).toEqual([
      'Arlecchino E',
      'Bennett E',
    ])
  })
  it('preserves optional Skills and compact actions in an arrowless rotation', () => {
    const members = team({ Valeriy: 'Valeriy', Anastasya: 'Anastasya' })
    const text = 'Ana EQ vAl E?/N1 EC (Valeriy E) Ana'
    const parsed = parseRotation(text, members)
    expect(parsed.warnings).toEqual([])
    expect(parsed.loopsTo).toBe('Anastasya')
    expect(parsed.steps[1]?.actions.map(({ text }) => text)).toEqual([
      'E?/N1',
      'E',
      'C',
    ])
    expect(
      rotationSpans(text, members)
        .filter(({ kind }) => kind === 'member')
        .map(({ from, to }) => text.slice(from, to))
    ).toEqual(['Ana', 'vAl', 'Ana'])
  })
  it('keeps a multiword abbreviation whole when it starts with an exact nickname', () => {
    const members = team({
      RaidenShogun: 'Raiden Shogun',
      KaedeharaKazuha: 'Kaedehara Kazuha',
      Bennett: 'Bennett',
    })
    expect(steps('Raiden Sho E -> Bennett Q', members)).toEqual({
      steps: ['RaidenShogun E', 'Bennett Q'],
      warnings: [],
    })
    const arrowless = 'Kaedehara Kaz E Bennett Q'
    expect(steps(arrowless, members)).toEqual({
      steps: ['KaedeharaKazuha E', 'Bennett Q'],
      warnings: [],
    })
    expect(rotationWords(arrowless, members).map(({ name }) => name)).toEqual([
      'Kaedehara Kaz',
      'Bennett',
    ])
  })
  it('knows what players shorten names to, with and without arrows', () => {
    const vaporize = team({
      TravelerPyro: 'Lumine (Pyro)',
      Xiangling: 'Xiangling',
      Xingqiu: 'Xingqiu',
      Bennett: 'Bennett',
    })
    for (const text of [
      'PMC E Q -> XQ E Q N1 -> Benny Q E -> XL Q E -> MC',
      'pmc E Q xq E Q N1 benny Q E xl Q E mc',
    ]) {
      const read = parseRotation(text, vaporize)
      expect(read.warnings).toEqual([])
      expect(read.steps.map((s) => s.characterKey)).toEqual([
        'TravelerPyro',
        'Xingqiu',
        'Bennett',
        'Xiangling',
      ])
      expect(read.loopsTo).toBe('TravelerPyro')
    }
    // (another element's is somebody else)
    expect(steps('HMC E', vaporize).steps).toEqual([])
  })
  it('leaves ambiguous name prefixes unassigned', () => {
    const siblings = team({
      KamisatoAyaka: 'Kamisato Ayaka',
      KamisatoAyato: 'Kamisato Ayato',
    })
    expect(steps('Kamisato A E -> Kamisato Ayak E', siblings)).toEqual({
      steps: ['KamisatoAyaka E'],
      warnings: ['"Kamisato": no team member with that name (step skipped)'],
    })
  })
  it('matches CJK names', () => {
    const cjk = team({ Ineffa: '伊涅芙', Flins: '菲林斯' })
    expect(steps('伊涅芙 Q E 菲林斯 E Q', cjk).steps).toEqual([
      'Ineffa Q E',
      'Flins E Q',
    ])
  })
  it('accepts en-dash, em-dash, and spaced hyphens as step separators without breaking N3-4', () => {
    const members = team({
      Odette: 'Odette',
      YaeMiko: 'Yae Miko',
      Danica: 'Danica',
      Anastasya: 'Anastasya',
    })
    expect(
      steps('Odette EE – Yae EEE – Danica Q – Ana hE Q 2N5E N5', members)
    ).toEqual({
      steps: [
        'Odette E E',
        'YaeMiko E E E',
        'Danica Q',
        'Anastasya hE Q N5 E N5 E N5',
      ],
      warnings: [],
    })
    expect(steps('Odette EE - Yae EEE — Danica N3-4', members)).toEqual({
      steps: ['Odette E E', 'YaeMiko E E E', 'Danica N3-4'],
      warnings: [],
    })
  })
})

describe('a rotation written in another language than the page', () => {
  const written = 'E Q'
  const read = (name: string, members: ReturnType<typeof team>) =>
    steps(`${name} ${written}`, members)
  it('knows Lumine and Aether by any language’s name', () => {
    const japanese = team({ TravelerCryo: '蛍 (氷)', Vesna: 'ヴェスナ' })
    for (const name of ['Lumine', 'Aether', '荧', 'Люмин', 'Lumine (Cryo)'])
      expect(read(name, japanese), name).toEqual({
        steps: ['TravelerCryo E Q'],
        warnings: [],
      })
    // (played as the other Traveler)
    const english = team({ TravelerCryo: 'Aether (Cryo)', Vesna: 'Vesna' })
    expect(read('Lumine', english).steps).toEqual(['TravelerCryo E Q'])
  })
  it('reads one written in Japanese on an English page, with and without arrows', () => {
    const english = team({ Vesna: 'Vesna', RaidenShogun: 'Raiden Shogun' })
    for (const text of ['雷電将軍 E -> ヴェスナ Q', '雷電将軍 E ヴェスナ Q'])
      expect(steps(text, english)).toEqual({
        steps: ['RaidenShogun E', 'Vesna Q'],
        warnings: [],
      })
    expect(
      rotationSpans('雷電将軍 E ヴェスナ Q', english)
        .filter(({ kind }) => kind === 'member')
        .map(({ from, to }) => '雷電将軍 E ヴェスナ Q'.slice(from, to))
    ).toEqual(['雷電将軍', 'ヴェスナ'])
  })
  it('knows a word of a name as on a page in that language', () => {
    const russian = team({ HuTao: 'Ху Тао', RaidenShogun: 'Райдэн' })
    expect(steps('Shogun E -> Tao N1C', russian)).toEqual({
      steps: ['RaidenShogun E', 'HuTao N1 C'],
      warnings: [],
    })
  })
  it('takes the page’s own names first', () => {
    // (Korean for Jean; here the name of another member)
    const members = team({ Jean: 'Jean', Bennett: '진' })
    expect(read('진', members).steps).toEqual(['Bennett E Q'])
  })
  it('still says who is not on the team', () => {
    const { steps: found, warnings } = steps(
      '胡桃 E -> Vesna Q',
      team({ Vesna: 'Vesna' })
    )
    expect(found).toEqual(['Vesna Q'])
    expect(warnings).toHaveLength(1)
  })
})
