import { SandboxStorage } from '@genshin-optimizer/common/database'
import { attackHitData } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teammateTerms } from './hitTeammates'

describe("what a hit's teammates add to it", () => {
  const members: CharacterKey[] = ['Xiangling', 'Bennett']
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: key === 'Bennett' ? 'AquilaFavonia' : 'TheCatch',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map(
      (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
    ),
  })
  const hit = (states: TeamOptAttack['states']) =>
    attackHitData(database, teamId, 'F', {
      characterKey: 'Xiangling',
      attack: {
        path: ['skill', 'press'],
        hits: 1,
        hitMode: 'avgHit',
        onField: 'Xiangling',
        states,
      },
    })!.hit!

  it("lists Bennett's Burst ATK on Xiangling's hit, with its amount", () => {
    const terms = teammateTerms(
      hit([
        {
          owner: 'Bennett',
          path: ['Bennett', 'activeInArea'],
          value: 'activeInArea',
        },
      ]),
      'Xiangling'
    )
    const bennett = terms.filter((t) => t.info.source === 'Bennett')
    expect(bennett.length).toBeGreaterThan(0)
    expect(bennett.every((t) => t.value !== 0)).toBe(true)
    // (her own stats are not her teammates')
    expect(terms.some((t) => t.info.source === 'Xiangling')).toBe(false)
  })

  it('lists nothing from a teammate whose buffs are off', () => {
    expect(
      teammateTerms(hit([]), 'Xiangling').filter(
        (t) => t.info.source === 'Bennett'
      )
    ).toEqual([])
  })
})

describe("a teammate's weapon in what it adds to a hit", () => {
  const members: CharacterKey[] = ['Mona', 'Venti']
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: key === 'Venti' ? 'ElegyForTheEnd' : 'TheWidsith',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map(
      (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
    ),
  })
  const terms = (states: TeamOptAttack['states']) =>
    teammateTerms(
      attackHitData(database, teamId, 'F', {
        characterKey: 'Mona',
        attack: {
          path: ['skill', 'dmg'],
          hits: 1,
          hitMode: 'avgHit',
          onField: 'Mona',
          reaction: 'vaporize',
          states,
        },
      })!.hit!,
      'Mona'
    ).map((t) => [t.info.path, t.info.source, t.value])
  const elegy = [
    {
      owner: 'Venti',
      path: ['ElegyForTheEnd', 'ThePartingRefrain'],
      value: 'on',
    },
  ] as TeamOptAttack['states']

  it("lists Elegy's ATK% and Elemental Mastery on Mona's hit, as Venti's", () => {
    expect(terms(elegy)).toEqual(
      expect.arrayContaining([
        ['atk_', 'Venti', expect.closeTo(0.2, 9)],
        ['eleMas', 'Venti', 100],
      ])
    )
  })

  it('lists neither while Elegy is off, nor her own weapon', () => {
    expect(terms([])).toEqual([])
  })
})
