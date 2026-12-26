import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const run = (
  text: string,
  members: CharacterKey[],
  constellation = 0,
  repeats = 1
) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, getCharEle(m)])),
    constellations: { [members[0]]: constellation },
    repeats,
    keep: 'all',
  })

const warned = (
  text: string,
  members: CharacterKey[],
  constellation = 0,
  repeats = 1
) =>
  run(text, members, constellation, repeats).warnings.filter((w) =>
    w.includes('Plunging Attack')
  )

const varesa: CharacterKey[] = ['Varesa', 'Iansan']
const gaming: CharacterKey[] = ['Gaming', 'Bennett']
const kazuha: CharacterKey[] = ['KaedeharaKazuha', 'Bennett']
const xiao: CharacterKey[] = ['Xiao', 'Faruzan']

describe('a plunge with nothing before it that takes its member into the air', () => {
  it.each<[string, CharacterKey[]]>([
    ['Varesa P', varesa],
    ['Varesa E P', varesa],
    ['Varesa E P Q', varesa],
    ['Varesa Q P', varesa],
    ['Varesa N1 P', varesa],
    ['Varesa E N2 P', varesa],
    ['Varesa CA P P', varesa],
    ['Varesa CA E P', varesa],
    ['Varesa CA D P', varesa],
    ['Varesa J P', varesa],
    ['Varesa 3[E? P Q]', varesa],
    ['Varesa CA -> Iansan E -> Varesa P', varesa],
    ['Gaming P', gaming],
    ['Gaming N1 P', gaming],
    ['Gaming E P P', gaming],
    ['Gaming J P', gaming],
    ['Gaming E -> Bennett E -> Gaming P', gaming],
    ['KaedeharaKazuha P', kazuha],
    ['KaedeharaKazuha E P P', kazuha],
    ['KaedeharaKazuha E N1 P', kazuha],
    ['KaedeharaKazuha J P', kazuha],
    ['KaedeharaKazuha E -> Bennett E -> KaedeharaKazuha P', kazuha],
    ['Xiao E E Q HP', xiao],
    ['Xiao E E Q J HP HP', xiao],
    ['Xiao E E Q J HP LP', xiao],
  ])('%s: warned, once', (text, members) => {
    for (const constellation of [0, 6])
      expect(warned(text, members, constellation, 2)).toHaveLength(1)
  })

  it.each<[string, CharacterKey[]]>([
    ['Varesa CA P', varesa],
    ['Varesa E CA P E CA P Q', varesa],
    ['Varesa 6[E? CA P Q]', varesa],
    ['Varesa Q E CA P Q CA P', varesa],
    // (a Follow-Up Strike: the Charged Attack that Normal Attack is after a Rush)
    ['Varesa E N1 P', varesa],
    ['Varesa CA w5 P', varesa],
    ['Gaming E P', gaming],
    ['Gaming hE P', gaming],
    ['Gaming Q E P N1 E P', gaming],
    ['Gaming E w3 P', gaming],
    ['KaedeharaKazuha E P', kazuha],
    ['KaedeharaKazuha hE P Q', kazuha],
    ['KaedeharaKazuha tE w3 P', kazuha],
    ['Xiao E E Q 10[J HP]', xiao],
    ['Xiao E E Q J HP[collision] J LP J P', xiao],
  ])('%s: none', (text, members) => {
    for (const constellation of [0, 6])
      expect(warned(text, members, constellation, 2)).toEqual([])
  })

  it.each<CharacterKey>([
    'Varesa',
    'Gaming',
    'KaedeharaKazuha',
    'Xiao',
  ])('a jump in Xianyun’s Burst does: %s', (key) => {
    const members: CharacterKey[] = [key, 'Xianyun']
    expect(warned(`Xianyun E Q -> ${key} J P N1`, members)).toEqual([])
    expect(warned(`Xianyun E Q -> ${key} N1 P`, members)).toHaveLength(1)
    expect(warned(`${key} N1 -> Xianyun E`, members)).toEqual([])
  })

  it('it plays as it did, and an earlier leap is not one after a swap', () => {
    const labels = (text: string) =>
      run(text, varesa)
        .hits.filter((h) => h.characterKey === 'Varesa' && h.tag === 'plunge')
        .map((h) => h.label)
    expect(labels('Varesa E P')).toHaveLength(2)
    expect(labels('Varesa CA -> Iansan E -> Varesa P')).toEqual(
      labels('Varesa P')
    )
  })
})
