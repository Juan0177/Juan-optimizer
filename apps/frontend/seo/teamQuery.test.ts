import { teamLinkUrl } from '@genshin-optimizer/gi/team-link'
import { copyLinkOf, readTeam, teamQuery } from './teamQuery'

const read = (query: string) =>
  readTeam(new URLSearchParams(query).get('team') ?? '')

describe('the team in the calculator’s address', () => {
  it('takes plain names', () => {
    expect(read('?team=Hu Tao,Xingqiu, Yelan ,Zhongli')).toEqual([
      { character: 'Hu Tao' },
      { character: 'Xingqiu' },
      { character: 'Yelan' },
      { character: 'Zhongli' },
    ])
  })

  it.each([
    'Hu Tao C1 / Staff of Homa R1',
    'Hu Tao C1/Staff of Homa/R1',
    'Hu Tao/C1/Staff of Homa/R1',
    'Hu Tao C1 (Staff of Homa R1)',
    'Hu Tao C1R1 Staff of Homa',
    'Hu Tao c1 with R1 Staff of Homa',
  ])('reads "%s"', (written) => {
    expect(readTeam(written)).toEqual([
      {
        character: 'Hu Tao',
        constellation: 1,
        weapon: 'Staff of Homa',
        refinement: 1,
      },
    ])
  })

  it('takes a weapon without a constellation, and the other way round', () => {
    expect(readTeam('Bennett / Favonius Sword; Yelan C2')).toEqual([
      { character: 'Bennett', weapon: 'Favonius Sword' },
      { character: 'Yelan', constellation: 2 },
    ])
  })

  it('knows the Traveler’s element from a weapon', () => {
    expect(readTeam('Traveler (Pyro) C6 / Favonius Sword')).toEqual([
      {
        character: 'Traveler Pyro',
        constellation: 6,
        weapon: 'Favonius Sword',
      },
    ])
  })

  it('leaves names alone that only look like more', () => {
    expect(
      readTeam('Chongyun / Wolf’s Gravestone, Raiden, Kaedehara Kazuha')
    ).toEqual([
      { character: 'Chongyun', weapon: 'Wolf’s Gravestone' },
      { character: 'Raiden' },
      { character: 'Kaedehara Kazuha' },
    ])
  })

  it('takes no more than four, and nothing from an empty one', () => {
    expect(readTeam('a,b,c,d,e')).toHaveLength(4)
    expect(readTeam(' , ,')).toEqual([])
    expect(readTeam('/ Homa')).toEqual([])
  })

  it('reads back what it wrote', () => {
    const team = [
      {
        character: 'Diluc',
        constellation: 2,
        weapon: "Wolf's Gravestone",
        refinement: 5,
      },
      { character: 'Traveler Pyro', constellation: 6 },
      { character: 'Kamisato Ayaka', constellation: 0, weapon: 'Mistsplitter' },
    ]
    const query = teamQuery(team, {
      rotation: 'Diluc E N1 -> Traveler E',
      opener: 'Kamisato Ayaka Q',
    })
    expect(query).toBe(
      '?team=Diluc+C2+/+Wolf%27s+Gravestone+R5,Traveler+Pyro+C6,Kamisato+Ayaka+C0+/+Mistsplitter&rotation=Diluc+E+N1+-%3E+Traveler+E&opener=Kamisato+Ayaka+Q'
    )
    expect(read(query)).toEqual(team)
    expect(new URLSearchParams(query).get('rotation')).toBe(
      'Diluc E N1 -> Traveler E'
    )
  })
})

it('makes a link that opens a copy of a team out of one that imports it', () => {
  const link = teamLinkUrl('https://x.test/', 'z.a-B_9')
  expect(copyLinkOf(link)).toBe('https://x.test/#/t/z.a-B_9')
})
