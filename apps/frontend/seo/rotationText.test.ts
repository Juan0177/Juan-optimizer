import { rotationTurns } from './markup'
import { turnsOf } from './rotationText'

const TEAM = [
  ['Kaedehara Kazuha'],
  ['Raiden Shogun', '雷電将軍', 'Ei'],
  ['Hu Tao'],
  ['Yae Miko'],
]
const whoIn = (rotation: string) =>
  turnsOf(rotation, TEAM)?.map(({ member }) => TEAM[member]![0])

describe('a written rotation taken apart', () => {
  it('has who is on the field and what they do', () => {
    expect(
      turnsOf('Hu Tao E -> Kazuha E P -> Yae Miko Q -> Hu Tao', TEAM)
    ).toEqual([
      { member: 2, keys: 'E' },
      { member: 0, keys: 'E P' },
      { member: 3, keys: 'Q' },
      { member: 2, keys: '' },
    ])
  })

  it('knows them by every way to write their names', () => {
    const raiden = ['Raiden', 'raiden shogun', 'RaidenShogun', '雷電将軍', 'Ei']
    for (const name of raiden)
      expect(whoIn(`${name} E Q`)).toEqual(['Raiden Shogun'])
  })

  it.each([
    'E 2[CA[bullets=4] D] Q?/[N1 CA] N1',
    '12[J HP[collision]] E! W0.3 C3F',
    '2[CA[weakspot] 2[N1 D]] hE? OUT1.5',
  ])('keeps the keys as they are written: %s', (keys) => {
    expect(turnsOf(`Hu Tao ${keys}, Kazuha E`, TEAM)).toEqual([
      { member: 2, keys },
      { member: 0, keys: 'E' },
    ])
  })

  it('reads what players put between turns, and keys written as one', () => {
    expect(
      whoIn('Raiden EQ > Kazuha tE N3C, Hu Tao hE 4N2CA\nYae EEE')
    ).toEqual(['Raiden Shogun', 'Kaedehara Kazuha', 'Hu Tao', 'Yae Miko'])
  })

  it.each([
    ['someone else', 'Hu Tao E -> Xingqiu Q'],
    ['turns with nothing between them', 'Hu Tao E Kazuha E'],
    ['turns that depend on something', '{Hu Tao Q? -> Kazuha E | Kazuha N1}'],
    ['notes', 'Hu Tao E (before Kazuha)'],
    ['markup', 'Hu Tao E <img src=x onerror=alert(1)>'],
    ['markup in brackets', 'Hu Tao CA[<img src=x onerror=alert(1)>]'],
  ])('leaves it as it is written with %s', (_, rotation) => {
    expect(turnsOf(rotation, TEAM)).toBeUndefined()
  })
})

describe('a rotation drawn', () => {
  const players = TEAM.map(([name = '', ...also]) => ({
    name,
    also,
    element: 'pyro',
    face: '',
  }))
  it('says the names as the page has them, without the way back', () => {
    const drawn = rotationTurns('HuTao E N2 -> Ei Q -> HuTao', players)
    expect(drawn.match(/(?<=class="name">)[^<]+/g)).toEqual([
      'Hu Tao',
      'Raiden Shogun',
    ])
  })
  it('has the Skills and Bursts in color, and what is repeated together', () => {
    const drawn = rotationTurns(
      'Hu Tao hE N2E 3[CA[bullets=4] D] Q?/N1',
      players
    )
    expect(drawn.match(/(?<=class="keys">).*(?=<\/span><\/li>)/g)).toEqual([
      '<b>hE</b> N2<b>E</b> <span>3<i>[</i>CA<i>[bullets=4]</i> D<i>]</i></span> <b>Q?</b>/N1',
    ])
  })
  it('is nothing where it cannot be drawn', () => {
    expect(rotationTurns('<b>Hu Tao</b> E', players)).toBe('')
  })
})
