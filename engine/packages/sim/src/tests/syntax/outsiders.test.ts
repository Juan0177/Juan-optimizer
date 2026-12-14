/**
 * The characters a rotation names, members or not: a step naming someone outside the team is
 * skipped when played, and the writer offers a team with the characters it names
 */
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { namedCharacters } from '../../rotationOutsiders'
import { names } from '../kit'

const team = names(['Xiangling', 'Bennett', 'Xingqiu', 'Sucrose'])
const everyone = names(allCharacterKeys)
const named = (text: string) =>
  namedCharacters(text, team, everyone).map(
    ({ characterKey, member }) => `${characterKey}${member ? '' : ' (new)'}`
  )

describe('namedCharacters', () => {
  it('lists members and characters outside the team in the order first written', () => {
    expect(
      named(
        'Furina E -> Bennett Q E -> Xiangling Q E -> Neuvillette CA CA -> Furina Q -> Bennett'
      )
    ).toEqual(['Furina (new)', 'Bennett', 'Xiangling', 'Neuvillette (new)'])
  })

  it('reads nicknames, names of several words and notes before a name as the parser does', () => {
    expect(named('wrio N3 CA -> Hu Tao E -> (setup) Kazuha hE')).toEqual([
      'Wriothesley (new)',
      'HuTao (new)',
      'KaedeharaKazuha (new)',
    ])
  })

  it('reads the steps inside blocks, their gcsim conditions left out', () => {
    expect(
      named(
        'Sucrose E -> {if .furina.burst.ready: Furina Q -> Bennett E | Bennett N1} -> Xingqiu E'
      )
    ).toEqual(['Sucrose', 'Furina (new)', 'Bennett', 'Xingqiu'])
  })

  it('names nobody for a name several characters start with, or a step of actions alone', () => {
    expect(named('Kam E -> Q -> W2 -> Bennett E')).toEqual(['Bennett'])
  })
})
