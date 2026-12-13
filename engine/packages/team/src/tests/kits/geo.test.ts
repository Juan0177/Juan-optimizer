/**
 * Geo characters on a team: their kits played with the team's calculation (damage nodes, sheets,
 * buffs shared to the party), each checked against its source (game files, gcsim or kqmsim).
 */

import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kitModels,
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { input } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import { attackHitData } from '../../teamRotationHits'
import { ownConditional } from '../../writtenRotation'

describe('Navia', () => {
  it('her A1 Geo normals stay Geo in Bennett C6’s field, the later ones Pyro (player report)', () => {
    const members: CharacterKey[] = ['Navia', 'Bennett']
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: key === 'Bennett' ? 6 : 0,
      })
    for (const [location, key] of [
      ['Navia', 'Verdict'],
      ['Bennett', 'SkywardBlade'],
    ] as const)
      database.weapons.new({
        key,
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    const teamId = database.teams.new({
      loadoutData: members.map((k) => ({
        teamCharId: database.teamChars.new(k, {}),
      })) as LoadoutDatum[],
    })
    const sim = simulateRotation({
      rotation: parseRotation(
        'Bennett Q -> Navia E N2 D N2 D N2 D N2',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: { Bennett: 6 },
      repeats: 1,
      keep: 'all',
    })
    const firstHits = rotationAttacks(sim).Navia!.filter(
      (a) => a.path.join('.') === 'normal.0'
    )
    const dealt = firstHits.map((attack) => [
      attack.element,
      attackHitData(database, teamId, 'F', {
        attack,
        characterKey: 'Navia',
        onField: 'Navia',
      })!.hit!.info?.variant,
    ])
    // (the A1 window's 3 played Geo, the last one Pyro: each dealt as it was played)
    expect(dealt.filter(([played]) => played === 'geo').length).toBeGreaterThan(
      0
    )
    expect(dealt.some(([played]) => played === 'pyro')).toBe(true)
    for (const [played, variant] of dealt) expect(variant).toBe(played)
  })
})

describe('Noelle: Charged Attack spin', () => {
  const play = (text: string, constellation: number) => {
    const sim = simulateRotation({
      rotation: parseRotation(text, [
        { characterKey: 'Noelle', name: 'Noelle' },
      ]),
      members: ['Noelle'],
      elements: { Noelle: kitModels.Noelle!.element } as never,
      constellations: { Noelle: constellation },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {}, absorbAt: () => undefined },
    })
    const at = (path: string) =>
      sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)
    return {
      charged: sim.actions
        .filter((a) => a.characterKey === 'Noelle' && a.text === 'CA')
        .map((a) => a.start),
      spins: at('charged.spinningDmg'),
      finals: at('charged.finalDmg'),
      explosions: at('constellation4.dmg'),
      normals: at('normal.0'),
    }
  }

  const chain = `Noelle E W9.75 ${Array(8).fill('CA').join(' ')} N1`

  it('keeps spinning through the C4 Breastplate burst (kqmsim frames)', () => {
    const { charged, spins, finals, explosions, normals } = play(chain, 4)
    expect(explosions).toEqual([720])
    expect(charged[2]).toBeLessThan(720)
    expect(charged[3] - charged[2]).toBe(29 + 13)
    expect(spins[0] - charged[0]).toBe(56 + 23)
    for (let i = 1; i < 8; i++) expect(spins[i] - charged[i]).toBe(23)
    expect(finals).toEqual([spins[7] + 45])
    expect(normals).toEqual([finals[0] + 120])
  })

  it('spins the same without C4', () => {
    const { charged, spins, explosions, finals } = play(chain, 0)
    expect(explosions).toEqual([])
    for (let i = 1; i < 8; i++) expect(spins[i] - charged[i]).toBe(23)
    expect(finals).toHaveLength(1)
  })
})

describe('Illuga C4', () => {
  /** Zibai's DEF on her first hit after Illuga's Burst, with or without the sheet's C4 switch */
  const zibaiDef = (constellation: number, sheetSwitch: boolean) => {
    const members: CharacterKey[] = ['Illuga', 'Zibai']
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: key === 'Illuga' ? constellation : 0,
      })
    for (const [location, key] of [
      ['Illuga', 'DragonsBane'],
      ['Zibai', 'TheFlute'],
    ] as const)
      database.weapons.new({
        key,
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    const teamId = database.teams.new({
      loadoutData: [
        {
          teamCharId: database.teamChars.new(
            'Illuga',
            sheetSwitch
              ? { conditional: { Illuga: { c4BurstActive: 'on' } } }
              : {}
          ),
        },
        { teamCharId: database.teamChars.new('Zibai', {}) },
      ] as LoadoutDatum[],
    })
    const sim = simulateRotation({
      rotation: parseRotation(
        'Illuga Q -> Zibai E N1',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Illuga: 'geo', Zibai: 'geo' },
      constellations: { Illuga: constellation },
      repeats: 1,
      keep: 'all',
    })
    const [attack] = rotationAttacks(sim, (owner, path) =>
      ownConditional(
        database,
        teamId,
        teamOptMembers(database, teamId),
        owner,
        path
      )
    ).Zibai!
    return attackHitData(database, teamId, 'F', {
      attack,
      characterKey: 'Zibai',
      onField: 'Zibai',
    })!.target.get(input.total.def).value
  }

  it('gives the member on the field its 200 DEF once, the sheet’s switch on or off (player report)', () => {
    const without = zibaiDef(3, true)
    expect(zibaiDef(4, false)).toBeCloseTo(without + 200, 6)
    expect(zibaiDef(4, true)).toBeCloseTo(without + 200, 6)
  })
})

describe('Zhongli (7.4 beta: Enlightened)', () => {
  it('C2 Accord: the Jade Shield’s 50% DMG goes to the character it protects, the active one only', () => {
    const members: CharacterKey[] = ['Zhongli', 'Yelan']
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: key === 'Zhongli' ? 2 : 0,
      })
    for (const [location, key] of [
      ['Zhongli', 'WhiteTassel'],
      ['Yelan', 'Slingshot'],
    ] as const)
      database.weapons.new({
        key,
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    const teamId = database.teams.new({
      loadoutData: members.map((k) => ({
        teamCharId: database.teamChars.new(k, {}),
      })) as LoadoutDatum[],
    })
    const sim = simulateRotation({
      rotation: parseRotation(
        'Zhongli hE -> Yelan N1 W1',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: { Zhongli: 2 },
      repeats: 1,
      keep: 'all',
    })
    const n1 = rotationAttacks(sim).Yelan!.find(
      (a) => a.path.join('.') === 'normal.0'
    )!
    const allDmg = (onField: CharacterKey) =>
      attackHitData(database, teamId, 'F', {
        attack: { ...n1, onField },
        characterKey: 'Yelan',
        onField,
      })!.target.get(input.total.all_dmg_).value
    expect(allDmg('Yelan')).toBeCloseTo(0.5)
    // (off the field, the Jade Shield is not on her)
    expect(allDmg('Zhongli')).toBe(0)
  })
})
