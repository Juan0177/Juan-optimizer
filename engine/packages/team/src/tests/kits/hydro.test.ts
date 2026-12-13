import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KitModel, SimHit } from '@genshin-optimizer/engine/sim'
import {
  betaKits,
  kitModels,
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, type TeamOptAttack } from '@genshin-optimizer/gi/db'
import { allStats } from '@genshin-optimizer/gi/stats'
import { input } from '@genshin-optimizer/gi/wr'
import { teamOptMembers } from '../../members'
import { attackDamageOutcomes, attackHitData } from '../../teamRotationHits'
import { ownConditional } from '../../writtenRotation'

function run(
  members: CharacterKey[],
  text: string,
  kits: Partial<Record<CharacterKey, KitModel>> = kitModels,
  extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, kits[m]?.element])),
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits,
    ...extra,
  })
}
const a4 = (hit: SimHit) =>
  hit.states?.find((s) => s.path.join('.') === 'Vodyanitsa.a4Hit')?.value

it('casts 37 frames in with Song (dump: one ability; real runs 0.57-0.63 s), five Horn attacks and ten healing ticks within Song', () => {
  const sim = run(['Vodyanitsa'], 'Vodyanitsa E W18')
  expect(sim.warnings).toEqual([])
  expect(sim.hits.find((h) => h.path.join('.') === 'skill.skillDmg')?.t).toBe(
    37
  )
  expect(
    sim.hits.filter((h) => h.path.join('.') === 'skill.hornDmg').map((h) => h.t)
  ).toEqual([226, 406, 586, 766, 946])
  expect(
    sim.hits
      .filter((h) => h.path.join('.') === '_heal.skill.songHeal')
      .map((h) => h.t)
  ).toEqual(Array.from({ length: 10 }, (_, i) => 136 + 90 * i))
  const first = sim.hits.find((h) => h.path.join('.') === 'skill.skillDmg')!
  expect(a4(first)).toBeUndefined()
  expect(first.states?.find((s) => s.path[1] === 'skillHit')?.value).toBe('')
  expect(
    sim.buffWindows.find((b) => b.path[1] === 'skillSong' && b.value === 'on')
      ?.end
  ).toBe(37 + 960)
})

it('shares 25 active and 10 off-field uses across characters, with no bonus after exhaustion', () => {
  const probe: KitModel = {
    characterKey: 'Skirk',
    element: 'cryo',
    source: 'test',
    act(c) {
      for (let i = 0; i < 26; i++)
        c.hit(i, {
          path: ['normal', '0'],
          tag: 'normal',
          element: 'cryo',
          label: 'Active probe',
        })
      for (let i = 0; i < 12; i++)
        c.hit(i, {
          characterKey: 'Escoffier',
          path: ['skill', '0'],
          tag: 'skill',
          element: 'cryo',
          label: 'Off-field probe',
        })
      return { frames: 1 }
    },
  }
  const sim = run(
    ['Vodyanitsa', 'Skirk', 'Escoffier'],
    'Vodyanitsa E -> Skirk E W2',
    {
      Vodyanitsa: kitModels.Vodyanitsa,
      Skirk: probe,
      Escoffier: { ...probe, characterKey: 'Escoffier' },
    },
    { reactions: { onHit() {} } }
  )
  expect(
    sim.hits.filter((h) => h.label === 'Active probe' && a4(h) === 'elemental')
  ).toHaveLength(25)
  expect(
    sim.hits.filter(
      (h) => h.label === 'Off-field probe' && a4(h) === 'elemental'
    )
  ).toHaveLength(10)
  expect(
    sim.hits.filter((h) => h.label === 'Active probe').at(-1)?.states
  ).toBeUndefined()
})

it('uses the reaction owner’s pool once per shared hit and gives every contributor the same eligibility', () => {
  const probe: KitModel = {
    characterKey: 'Venti',
    element: 'anemo',
    source: 'test',
    act(c) {
      for (const [actor, n] of [
        ['Venti', 26],
        ['Escoffier', 11],
      ] as const)
        for (let i = 0; i < n; i++)
          c.at(i * 4, (at) =>
            at.hit(3, {
              characterKey: actor,
              path: ['reaction', 'stellarswirl'],
              tag: 'other',
              element: 'anemo',
              label: `${actor} reaction`,
              contributors: ['Venti', 'Escoffier'],
            })
          )
      return { frames: 1 }
    },
  }
  const sim = run(
    ['Vodyanitsa', 'Venti', 'Escoffier'],
    'Vodyanitsa E -> Venti E W3',
    {
      Vodyanitsa: kitModels.Vodyanitsa,
      Venti: probe,
      Escoffier: { ...probe, characterKey: 'Escoffier' },
    },
    { reactions: { onHit() {} } }
  )
  expect(
    sim.hits.filter((h) => h.label === 'Venti reaction' && a4(h) === 'stellar')
  ).toHaveLength(25)
  expect(
    sim.hits.filter(
      (h) => h.label === 'Escoffier reaction' && a4(h) === 'stellar'
    )
  ).toHaveLength(10)
  for (const attacks of Object.values(rotationAttacks(sim)))
    for (const attack of attacks ?? []) {
      if (!attack.reactionContributors) continue
      const values = attack.reactionContributors.map(
        (m) =>
          attack.reactionContributorStates?.[m]?.find(
            (s) => s.path[1] === 'a4Hit'
          )?.value
      )
      expect(values[0]).toBe(values[1])
    }
})

it('snapshots shared eligibility before impact, without spending the pool until impact', () => {
  const probe: KitModel = {
    characterKey: 'Venti',
    element: 'anemo',
    source: 'test',
    act(c) {
      for (let i = 0; i < 26; i++)
        c.hit(3, {
          path: ['reaction', 'stellarswirl'],
          tag: 'other',
          element: 'anemo',
          label: 'Concurrent reaction',
          contributors: ['Venti', 'Odette'],
        })
      c.at(4, (at) =>
        at.hit(3, {
          path: ['reaction', 'stellarswirl'],
          tag: 'other',
          element: 'anemo',
          label: 'After impacts',
          contributors: ['Venti', 'Odette'],
        })
      )
      return { frames: 1 }
    },
  }
  const sim = run(
    ['Vodyanitsa', 'Venti', 'Odette'],
    'Vodyanitsa E -> Venti E W1',
    {
      Vodyanitsa: kitModels.Vodyanitsa,
      Venti: probe,
      Odette: { ...probe, characterKey: 'Odette', element: 'cryo' },
    },
    { reactions: { onHit() {} } }
  )
  expect(
    sim.hits.filter(
      (h) => h.label === 'Concurrent reaction' && a4(h) === 'stellar'
    )
  ).toHaveLength(26)
  expect(a4(sim.hits.find((h) => h.label === 'After impacts')!)).toBe('')
})

it('suppresses elemental bonuses near Stellar Swirl while retaining direct Stellar bonuses', () => {
  const probe: KitModel = {
    characterKey: 'Venti',
    element: 'anemo',
    source: 'test',
    act(c) {
      c.hit(3, {
        path: ['reaction', 'stellarswirl'],
        tag: 'other',
        element: 'anemo',
        label: 'Reaction',
        contributors: ['Venti', 'Odette'],
      })
      c.hit(4, {
        characterKey: 'Odette',
        path: ['skill', '0'],
        tag: 'skill',
        element: 'cryo',
        label: 'Suppressed',
      })
      c.hit(5, {
        characterKey: 'Odette',
        path: ['skill', '1'],
        tag: 'directStellarSwirl',
        element: 'cryo',
        label: 'Direct Stellar',
      })
      c.hit(300, {
        characterKey: 'Odette',
        path: ['skill', '0'],
        tag: 'skill',
        element: 'cryo',
        label: 'After cooldown',
      })
      return { frames: 1 }
    },
  }
  const sim = run(
    ['Vodyanitsa', 'Venti', 'Odette'],
    'Vodyanitsa E -> Venti E W6',
    {
      Vodyanitsa: kitModels.Vodyanitsa,
      Venti: probe,
      Odette: { ...probe, characterKey: 'Odette', element: 'cryo' },
    },
    { reactions: { onHit() {} } }
  )
  expect(a4(sim.hits.find((h) => h.label === 'Suppressed')!)).toBeUndefined()
  expect(a4(sim.hits.find((h) => h.label === 'Direct Stellar')!)).toBe(
    'stellar'
  )
  expect(a4(sim.hits.find((h) => h.label === 'After cooldown')!)).toBe(
    'elemental'
  )
})

it('gives Lead Vocal’s Stellar Swirl bonus to a direct hit only with a Wandering Vortex present or just exploded', () => {
  const probe: KitModel = {
    characterKey: 'Venti',
    element: 'anemo',
    source: 'test',
    act(c) {
      c.hit(1, {
        characterKey: 'Odette',
        path: ['skill', '1'],
        tag: 'directStellarSwirl',
        element: 'cryo',
        label: 'Before the vortex',
      })
      // (the reaction is made later: a reaction hit is snapshotted when it is made)
      c.at(30, (at) => {
        at.hit(0, {
          path: ['reaction', 'stellarswirl'],
          tag: 'other',
          element: 'anemo',
          label: 'Reaction',
          contributors: ['Venti', 'Odette'],
        })
        at.hit(2, {
          characterKey: 'Odette',
          path: ['skill', '1'],
          tag: 'directStellarSwirl',
          element: 'cryo',
          label: 'With the vortex',
        })
      })
      return { frames: 1 }
    },
  }
  const kits = {
    Vodyanitsa: kitModels.Vodyanitsa,
    Venti: probe,
    Odette: {
      ...probe,
      characterKey: 'Odette' as const,
      element: 'cryo' as const,
    },
  }
  const members: CharacterKey[] = ['Vodyanitsa', 'Venti', 'Odette']
  const sim = run(members, 'Vodyanitsa E -> Venti E W6', kits, {
    reactions: { onHit() {} },
  })
  expect(a4(sim.hits.find((h) => h.label === 'Before the vortex')!)).toBe(
    undefined
  )
  expect(a4(sim.hits.find((h) => h.label === 'With the vortex')!)).toBe(
    'stellar'
  )
  const a1 = (s: typeof sim) =>
    s.buffWindows.some(
      (w) => w.path.join('.') === 'Vodyanitsa.a1Vortex' && w.value === 'on'
    )
  expect(a1(sim)).toBe(true)
  // Outside Song the vortex is an ordinary one: no A1 RES shred, no Stellar Swirl bonus
  const unsung = run(members, 'Venti E W6', kits, { reactions: { onHit() {} } })
  expect(a1(unsung)).toBe(false)
  expect(a4(unsung.hits.find((h) => h.label === 'Reaction')!)).toBeFalsy()
  expect(a4(unsung.hits.find((h) => h.label === 'With the vortex')!)).toBe(
    undefined
  )
})

it('deals her Burst as a 2U Hydro hit', () => {
  const sim = run(['Vodyanitsa'], 'Vodyanitsa Q W2')
  expect(sim.hits.find((h) => h.tag === 'burst')?.durability).toBe(50)
})

it('extends Stellar Swirl radiance by four seconds during her Song, without enabling the reaction by itself', () => {
  // (her Song without its hits: only the +4 s is under test)
  const singing: KitModel = {
    ...kitModels.Vodyanitsa!,
    act(c) {
      c.state('Vodyanitsa', ['Vodyanitsa', 'skillSong'], 'on')
      return { frames: 1 }
    },
  }
  for (const [support, song] of [
    ['Vodyanitsa', true],
    ['Vodyanitsa', false],
    ['Mona', false],
  ] as const) {
    const seen: (string | undefined)[] = []
    const cryo: KitModel = {
      characterKey: 'Odette',
      element: 'cryo',
      source: 'test',
      act(c) {
        c.hit(0, {
          path: ['skill', '0'],
          tag: 'skill',
          element: 'cryo',
          applies: true,
          label: 'Cryo',
        })
        return { frames: 1 }
      },
    }
    const anemo: KitModel = {
      ...cryo,
      characterKey: 'Venti',
      element: 'anemo',
      act(c) {
        c.hit(0, {
          path: ['skill', '0'],
          tag: 'skill',
          element: 'anemo',
          applies: true,
          label: 'Anemo',
        })
        for (const t of [479, 480, 719, 720])
          c.at(t, (at) => seen.push(at.radiance))
        return { frames: 1 }
      },
    }
    const sim = run(
      ['Odette', 'Venti', support],
      `${song ? `${support} E -> ` : ''}Odette E -> Venti E W14`,
      {
        Odette: cryo,
        Venti: anemo,
        [support]: song ? singing : kitModels[support],
      }
    )
    expect(
      sim.hits.some((h) => h.path.join('.') === 'reaction.stellarswirl')
    ).toBe(true)
    expect(seen).toEqual(
      song
        ? ['swirl', 'swirl', 'swirl', undefined]
        : ['swirl', undefined, undefined, undefined]
    )
    const withoutEnabler = run(
      ['Mitya', 'Venti', support],
      'Mitya E -> Venti E W1',
      {
        Mitya: { ...cryo, characterKey: 'Mitya' },
        Venti: anemo,
        [support]: kitModels[support],
      }
    )
    expect(
      withoutEnabler.hits.some(
        (h) => h.path.join('.') === 'reaction.stellarswirl'
      )
    ).toBe(false)
    expect(
      withoutEnabler.hits.some((h) => h.path.join('.') === 'reaction.cryoSwirl')
    ).toBe(true)
  }
})

it('keeps the burst Song coefficient chosen at cast even if Song expires before its hit', () => {
  const sim = run(['Vodyanitsa'], 'Vodyanitsa E W15 Q W2')
  const burst = sim.hits.find((h) => h.tag === 'burst')!
  expect(burst.t).toBeGreaterThan(960)
  expect(burst.states?.find((s) => s.path[1] === 'skillSong')?.value).toBe('on')
})

it('collects Cryo and Frozen contributors while excluding a Hydro-triggered Freeze owner', () => {
  const probe = (
    characterKey: CharacterKey,
    element: 'hydro' | 'cryo' | 'anemo'
  ): KitModel => ({
    characterKey,
    element,
    source: 'test',
    act(c) {
      c.hit(0, {
        path: ['skill', '0'],
        tag: 'skill',
        element,
        applies: true,
        label: 'Element probe',
      })
      return { frames: 1 }
    },
  })
  const members: CharacterKey[] = ['Vodyanitsa', 'Odette', 'Anastasya', 'Venti']
  const kits = {
    Vodyanitsa: probe('Vodyanitsa', 'hydro'),
    Odette: probe('Odette', 'cryo'),
    Anastasya: probe('Anastasya', 'cryo'),
    Venti: probe('Venti', 'anemo'),
  }
  const hydroFreeze = run(
    members,
    'Odette E -> Vodyanitsa E -> Venti E W1',
    kits
  )
  expect(
    hydroFreeze.hits.find((h) => h.path.join('.') === 'reaction.stellarswirl')
      ?.contributors
  ).toEqual(['Venti'])
  const cryoFreeze = run(
    members,
    'Vodyanitsa E -> Odette E -> Anastasya E -> Venti E W1',
    kits
  )
  expect(
    new Set(
      cryoFreeze.hits.find((h) => h.path.join('.') === 'reaction.stellarswirl')
        ?.contributors
    )
  ).toEqual(new Set(['Venti', 'Odette', 'Anastasya']))
})

it('adds Song to the burst HP coefficient and caps managed elemental/Stellar flat damage', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    ['Vodyanitsa', 'PrototypeAmber'],
    ['Escoffier', 'FavoniusLance'],
    ['Venti', 'FavoniusWarbow'],
  ] as const) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: (['Vodyanitsa', 'Escoffier', 'Venti'] as const).map(
      (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
    ),
  })
  const burst = (song: string) =>
    attackHitData(database, teamId, 'F', {
      characterKey: 'Vodyanitsa',
      attack: {
        path: ['burst', 'skillDmg'],
        hits: 1,
        hitMode: 'hit',
        states: [
          {
            owner: 'Vodyanitsa',
            path: ['Vodyanitsa', 'skillSong'],
            value: song,
          },
        ],
      },
    })!.hit!.value
  const params = allStats.char.skillParam.Vodyanitsa.burst
  // (the Song bonus multiplies the coefficient: dump Vodyanitsa_ElementalBurst_DamageRatio)
  expect(burst('on') / burst('')).toBeCloseTo(1 + params[1][9], 8)
  const attack: TeamOptAttack = {
    path: ['reaction', 'stellarswirl'],
    hits: 1,
    hitMode: 'avgHit',
    onField: 'Venti',
    reactionContributors: ['Venti', 'Escoffier'],
    states: [
      { owner: 'Vodyanitsa', path: ['Vodyanitsa', 'a4Hit'], value: 'stellar' },
    ],
  }
  const result = attackHitData(database, teamId, 'F', {
    characterKey: 'Venti',
    attack,
    bonusStats: { Vodyanitsa: { hp: 100000 } },
  })!
  const flat = result.target.get({
    operation: 'read',
    path: ['total', 'stellarswirl_dmgInc'],
  } as never)?.value
  expect(flat).toBe(6500)
  for (const [node, multiplier] of [
    ['stellarswirl', 0.75],
    ['stellarswirl_vortex1', 2],
    ['stellarswirl_vortex2', 3],
  ] as const) {
    const damage = (on: boolean) =>
      attackHitData(database, teamId, 'F', {
        characterKey: 'Venti',
        bonusStats: { Vodyanitsa: { hp: 100000 } },
        attack: {
          path: ['reaction', node],
          hits: 1,
          hitMode: 'hit',
          states: [
            {
              owner: 'Vodyanitsa',
              path: ['Vodyanitsa', 'a4Hit'],
              value: on ? 'stellar' : '',
            },
          ],
        },
      })!.hit!.value
    const element = node === 'stellarswirl' ? 'anemo' : 'cryo'
    const resistance = result.target.get({
      operation: 'read',
      path: ['enemy', `${element}_resMulti_`],
    } as never)!.value
    const defense = result.target.get({
      operation: 'read',
      path: ['enemy', 'transDef'],
    } as never)!.value
    expect(damage(true) - damage(false)).toBeCloseTo(
      6500 * multiplier * resistance * defense,
      6
    )
  }
  const elemental = attackHitData(database, teamId, 'F', {
    characterKey: 'Venti',
    bonusStats: { Vodyanitsa: { hp: 100000 } },
    attack: {
      ...attack,
      states: [
        {
          owner: 'Vodyanitsa',
          path: ['Vodyanitsa', 'a4Hit'],
          value: 'elemental',
        },
      ],
    },
  })!
  expect(
    elemental.target.get({
      operation: 'read',
      path: ['total', 'hydro_dmgInc'],
    } as never)?.value
  ).toBe(3500)
  const rolls = attackDamageOutcomes(database, teamId, 'F', 'Venti', attack, {
    bonusStats: { Vodyanitsa: { hp: 100000 } },
  })!
  expect(
    rolls.reduce((sum, r) => sum + r.damage * r.probability, 0)
  ).toBeCloseTo(result.hit!.value, 6)
})

describe('Yelan', () => {
  it('C4: her first E deals damage on her Max HP without its own mark, the second with one (kqmsim fixes the HP at the cast)', () => {
    const members: CharacterKey[] = ['Yelan', 'Bennett']
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: key === 'Yelan' ? 4 : 0,
      })
    for (const [location, key] of [
      ['Yelan', 'FavoniusWarbow'],
      ['Bennett', 'FavoniusSword'],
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
        'Yelan E E',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Yelan: 'hydro', Bennett: 'pyro' },
      constellations: { Yelan: 4 },
      repeats: 1,
      keep: 'all',
    })
    const hp = rotationAttacks(sim, (owner, path) =>
      ownConditional(
        database,
        teamId,
        teamOptMembers(database, teamId),
        owner,
        path
      )
    )
      .Yelan!.filter((a) => a.path.join('.') === 'skill.dmg')
      .map((attack) => {
        const { target } = attackHitData(database, teamId, 'F', {
          attack,
          characterKey: 'Yelan',
          onField: 'Yelan',
        })!
        return [
          target.get(input.total.hp).value,
          target.get(input.base.hp).value,
        ]
      })
    expect(hp).toHaveLength(2)
    expect(hp[0][0]).toBeCloseTo(16184, 0)
    // (15% per mark once Enlightened, the 7.4 beta kit)
    expect(hp[1][0]).toBeCloseTo(
      hp[0][0] + (betaKits ? 0.15 : 0.1) * hp[0][1],
      6
    )
  })
})
