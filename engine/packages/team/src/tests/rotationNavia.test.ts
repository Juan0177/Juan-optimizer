import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../teamRotationHits'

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
