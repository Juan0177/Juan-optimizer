import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { beforeAll, describe, expect, it } from 'vitest'
import { AgentError } from '../catalog/types'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { englishText } from './englishText'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})

describe('names as players write them', () => {
  it.each([
    ['Raiden', 'RaidenShogun'],
    ['raiden shogun', 'RaidenShogun'],
    ['Hu Tao', 'HuTao'],
    ['hutao', 'HuTao'],
    ['Childe', 'Tartaglia'],
    ['Kazuha', 'KaedeharaKazuha'],
    ['Yae', 'YaeMiko'],
    ['Neuvilette', 'Neuvillette'],
    ['Traveler Pyro', 'TravelerPyro'],
    ['Traveler (Dendro)', 'TravelerDendro'],
    ['Lumine Geo', 'TravelerGeo'],
    ['PMC', 'TravelerPyro'],
    ['芙宁娜', 'Furina'],
  ])('%s is a character', (text, key) => {
    expect(names.character(text)).toBe(key)
  })

  it.each([
    ['Homa', 'HuTao', 'StaffOfHoma'],
    ['staff of homa', undefined, 'StaffOfHoma'],
    ['fav sword', 'Bennett', 'FavoniusSword'],
    ['fav', 'Bennett', 'FavoniusSword'],
    ['Fav Bow', 'Yelan', 'FavoniusWarbow'],
    ['fav bow', undefined, 'FavoniusWarbow'],
    ['Sac claymore', undefined, 'SacrificialGreatsword'],
    ['Favonius book', 'Mona', 'FavoniusCodex'],
    ['Favonius', 'RaidenShogun', 'FavoniusLance'],
    ['Sac', 'Xingqiu', 'SacrificialSword'],
    ['PJC', undefined, 'PrimordialJadeCutter'],
    ['pjws', undefined, 'PrimordialJadeWingedSpear'],
    ['Engulfing', 'RaidenShogun', 'EngulfingLightning'],
    ['The Catch', 'RaidenShogun', 'TheCatch'],
    ['Catch', 'RaidenShogun', 'TheCatch'],
    ['Wolf’s Gravestone', undefined, 'WolfsGravestone'],
    ['WGS', 'Diluc', 'WolfsGravestone'],
    ['TTDS', 'SangonomiyaKokomi', 'ThrillingTalesOfDragonSlayers'],
    ['Splendour of Tranquil Waters', 'Furina', 'SplendorOfTranquilWaters'],
  ])('%s of %s is a weapon', (text, wielder, key) => {
    expect(names.weapon(text, wielder as never)).toBe(key)
  })

  it.each([
    ['EoSF', 'EmblemOfSeveredFate'],
    ['Emblem', 'EmblemOfSeveredFate'],
    ['emblem of severed fate', 'EmblemOfSeveredFate'],
    ['VV', 'ViridescentVenerer'],
    ['Crimson Witch', 'CrimsonWitchOfFlames'],
    ['CW', 'CrimsonWitchOfFlames'],
    ['Noblesse', 'NoblesseOblige'],
    ['MH', 'MarechausseeHunter'],
    ['Golden Troupe', 'GoldenTroupe'],
    ['Gladiators Finale', 'GladiatorsFinale'],
    ['ToTM', 'TenacityOfTheMillelith'],
    ['Deepwood', 'DeepwoodMemories'],
    ['Exile', 'TheExile'],
    ['scroll', 'ScrollOfTheHeroOfCinderCity'],
  ])('%s is a set', (text, key) => {
    expect(names.set(text)).toBe(key)
  })

  it('finds every key and full name as itself', () => {
    for (const { characterKey, name } of names.characters) {
      expect(names.character(name)).toBe(characterKey)
      expect(names.character(characterKey)).toBe(characterKey)
    }
    for (const key of allWeaponKeys) {
      expect(names.weapon(names.weaponName(key))).toBe(key)
      expect(names.weapon(key)).toBe(key)
    }
    for (const key of allArtifactSetKeys) {
      expect(names.set(names.setName(key))).toBe(key)
      expect(names.set(key)).toBe(key)
    }
  })

  it('says what is wrong, with names to choose from', () => {
    expect(() => names.character('Traveler')).toThrow(/Traveler \(Anemo\)/)
    expect(() => names.character('Raidne Shogn')).toThrow(/Raiden Shogun/)
    expect(() => names.weapon('Skyward')).toThrow(/several weapons.*Skyward/)
    expect(() => names.weapon('Homa', 'Bennett')).toThrow(
      /Bennett uses a sword; Staff of Homa is a polearm/
    )
    expect(() => names.weapon('fav bow', 'Bennett')).toThrow(
      /Bennett uses a sword; Favonius Warbow is a bow/
    )
    expect(() => names.weapon('Raidens bow', 'Yelan')).toThrow(
      /No bow weapon is called "Raidens bow"/
    )
    expect(() => names.set('Nonsense words')).toThrow(AgentError)
    expect(() => names.set('')).toThrow(AgentError)
  })

  it('takes a wielder’s weapon by a short name whenever only one of its type fits', () => {
    expect(getWeaponStat(names.weapon('Skyward', 'Venti')).weaponType).toBe(
      getCharWeaponType('Venti')
    )
  })
})
