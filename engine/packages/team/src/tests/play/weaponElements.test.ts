/**
 * The element of Normal and Charged Attacks: the damage sheets give each hit the one the simulator
 * reacts with, whatever infuses the weapon (the party's Pyro, Cryo and Hydro against the
 * character's own infusion or conversion).
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kitModels,
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

const WEAPONS: Partial<Record<string, WeaponKey>> = {
  sword: 'DullBlade',
  claymore: 'WasterGreatsword',
  polearm: 'BeginnersProtector',
}

/** The party's infusions as they are played before `key`'s turn */
const PARTY: [who: CharacterKey[], turn: string][] = [
  [[], ''],
  [['Bennett'], 'Bennett Q -> '],
  [['Chongyun'], 'Chongyun E -> '],
  [['Candace'], 'Candace Q -> '],
  [['Bennett', 'Chongyun'], 'Bennett Q -> Chongyun E -> '],
  [['Candace', 'Bennett'], 'Candace Q -> Bennett Q -> '],
]

/** Each Normal and Charged hit of `key` at C6: what the simulator and its sheet say */
function elements(key: CharacterKey, text: string, party: number) {
  const [mates, turn] = PARTY[party]
  const members = [key, ...mates]
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData = members.map((k) => {
    database.chars.set(k, {
      key: k,
      level: 90,
      ascension: 6,
      constellation: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    database.weapons.new({
      key: WEAPONS[getCharStat(k).weaponType]!,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(k),
      lock: false,
    })
    return { teamCharId: database.teamChars.new(k) }
  })
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
  })
  const sim = simulateRotation({
    rotation: parseRotation(
      `${turn}${key} ${text}`,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: Object.fromEntries(members.map((k) => [k, 6])),
    kits: kitModels,
    repeats: 1,
    reactions: { onHit() {} },
  })
  return (rotationAttacks(sim)[key] ?? [])
    .filter((a) => ['normal', 'charged'].includes(a.path[0]))
    .map((attack) => {
      const hit = attackHitData(database, teamId, 'F', {
        characterKey: key,
        attack,
      })?.hit
      return { sim: attack.element, sheet: hit?.info?.variant ?? 'none' }
    })
}

describe('weapon infusions', () => {
  it.each<[CharacterKey, string]>([
    ['Alhaitham', 'E N3'],
    ['AratakiItto', 'Q N3'],
    ['Arlecchino', 'E CA N3'],
    ['Chiori', 'E E N3'],
    ['Cyno', 'N2'],
    ['Diluc', 'Q N3'],
    ['Dori', 'E N2'],
    ['HuTao', 'E N3'],
    ['KaedeharaKazuha', 'E N3'],
    ['KamisatoAyaka', 'D N3'],
    ['Kaveh', 'Q N3'],
    ['Keqing', 'E E N3'],
    ['Lynette', 'E N3'],
    ['Navia', 'E N3'],
    ['Noelle', 'Q N3'],
    ['RaidenShogun', 'N3'],
    ['Xiao', 'Q N2'],
    ['Xingqiu', 'N3'],
  ])('%s %s: the sheet’s element is the simulator’s', (key, text) => {
    for (let party = 0; party < PARTY.length; party++) {
      const hits = elements(key, text, party)
      expect(hits.length).toBeGreaterThan(0)
      expect(hits.map((h) => h.sheet)).toEqual(hits.map((h) => h.sim))
    }
  })

  it('who wins: Hydro over Pyro over Cryo; Cryo with Hydro stays Cryo; a conversion over all', () => {
    const element = (key: CharacterKey, text: string, party: number) =>
      elements(key, text, party).at(-1)!.sheet
    const [solo, bennett, chongyun, candace, benCho, canBen] = PARTY.keys()
    expect(element('Xingqiu', 'N3', solo)).toBe('physical')
    expect(element('Xingqiu', 'N3', bennett)).toBe('pyro')
    expect(element('Xingqiu', 'N3', chongyun)).toBe('cryo')
    expect(element('Xingqiu', 'N3', benCho)).toBe('pyro')
    expect(element('Xingqiu', 'N3', canBen)).toBe('hydro')
    expect(element('Keqing', 'E E N3', solo)).toBe('electro')
    expect(element('Keqing', 'E E N3', bennett)).toBe('pyro')
    expect(element('KamisatoAyaka', 'D N3', candace)).toBe('cryo')
    expect(element('Noelle', 'Q N3', bennett)).toBe('geo')
  })
})
