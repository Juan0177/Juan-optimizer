import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmArtData,
  kqmWeaponData,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamNodes,
  triggeredDamage,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import {
  buildDamage,
  teamRotationNodes,
  teamRuleConditionals,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it, vi } from 'vitest'

type BuildDamage = ReturnType<typeof buildDamage>
/** A rotation's damage worked out from the formulas kept, the team not calculated for it alone */
function fromKeptFormulas(damage: BuildDamage, attacks: TeamOpt['attacks']) {
  const alone = vi.spyOn(console, 'warn')
  const found = damage(attacks)!
  expect(alone).not.toHaveBeenCalled()
  alone.mockRestore()
  return found
}

const teams: {
  members: CharacterKey[]
  texts: [string, string]
  cons?: Partial<Record<CharacterKey, number>>
}[] = [
  {
    members: ['YumemizukiMizuki', 'Odette', 'Anastasya', 'TravelerCryo'],
    texts: [
      'Anastasya E Q -> TravelerCryo E CA Q -> Odette E E -> YumemizukiMizuki E W10 -> Anastasya',
      'Anastasya Q E -> Odette E E -> TravelerCryo E CA Q -> YumemizukiMizuki E W9 -> Anastasya',
    ],
    cons: { YumemizukiMizuki: 2, TravelerCryo: 6 },
  },
  {
    members: ['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'],
    texts: [
      'Zhongli hE -> Xingqiu E Q -> Yelan E Q -> HuTao E N1 CA N1 CA N1 CA N1 CA N1 CA Q -> Zhongli',
      'Zhongli hE -> Yelan E Q -> Xingqiu Q E -> HuTao E 6[N2 CA] Q -> Zhongli',
    ],
  },
  {
    members: ['Eula', 'RaidenShogun', 'Rosaria', 'Zhongli'],
    texts: [
      'Zhongli hE -> RaidenShogun E -> Rosaria E Q -> Eula E Q N3 N3 N3 hE -> Zhongli',
      'Zhongli hE -> Rosaria E Q -> RaidenShogun E -> Eula Q E N4 N4 hE -> Zhongli',
    ],
  },
]

/** A team with real pieces and weapons, one of them on a theorycraft build; builds given for two */
function gearedTeam() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const members: [CharacterKey, WeaponKey, ArtifactSetKey][] = [
    ['HuTao', 'StaffOfHoma', 'CrimsonWitchOfFlames'],
    ['Xingqiu', 'SacrificialSword', 'NoblesseOblige'],
    ['Yelan', 'FavoniusWarbow', 'EmblemOfSeveredFate'],
    ['Zhongli', 'BlackTassel', 'TenacityOfTheMillelith'],
  ]
  const piecesOf = (setKey: ArtifactSetKey, location: CharacterKey | '') =>
    allArtifactSlotKeys.map(
      (slotKey) =>
        database.arts.get(
          database.arts.new({
            setKey,
            slotKey,
            level: 16,
            rarity: 5,
            mainStatKey: artSlotMainKeys[slotKey][0],
            location: location && charKeyToLocCharKey(location),
            lock: false,
            substats: [
              { key: 'critRate_', value: 7.8 },
              { key: 'critDMG_', value: 15.5 },
              { key: 'eleMas', value: 40 },
              { key: 'enerRech_', value: 5.8 },
            ],
          })
        )!
    )
  for (const [key, weapon, set] of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    piecesOf(set, key)
  }
  const buildTcId = database.buildTcs.new({
    characterKey: 'Zhongli',
    weapon: {
      key: 'FavoniusLance',
      level: 90,
      ascension: 6,
      refinement: 5,
    },
    artifact: {
      slots: {},
      substats: { type: 'max', stats: { hp_: 60, critRate_: 40 }, rarity: 5 },
      sets: { NoblesseOblige: 4 },
    },
  } as never)
  const teamId = database.teams.new({
    loadoutData: members.map(([key]) => ({
      teamCharId: database.teamChars.new(key),
      ...(key === 'Zhongli' && { buildType: 'tc', buildTcId }),
    })) as LoadoutDatum[],
  })
  // (Hu Tao's build isn't what they wear; Yelan and Zhongli get none)
  const given = {
    arts: {
      HuTao: piecesOf('ShimenawasReminiscence', ''),
      Xingqiu: database.arts.values.filter((a) => a.location === 'Xingqiu'),
    },
    weapons: Object.fromEntries(
      database.weapons.values
        .filter((w) => w.location === 'HuTao' || w.location === 'Xingqiu')
        .map((w) => [w.location, w])
    ),
    mainStatAssumptionLevel: 20,
  }
  const keys = members.map(([key]) => key)
  const attacks = rotationAttacks(
    simulateRotation({
      rotation: parseRotation(
        'Zhongli hE Q -> Xingqiu E Q -> Yelan E Q -> HuTao E 5[N1 CA] Q -> Zhongli',
        keys.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: keys,
      constellations: {},
      elements: Object.fromEntries(
        keys.map((key) => [key, getCharEle(key)])
      ) as never,
      gear: {},
    })
  )
  return { database, teamId, keys, attacks, given }
}

describe('a rotation’s damage with one set of builds, each run of hits worked out once', () => {
  for (const { members, texts, cons = {} } of teams)
    it(`${members.join(', ')}: as evaluateTeamNodes totals teamRotationNodes`, () => {
      const database = new ArtCharDatabase(1, new SandboxStorage({}))
      for (const key of members)
        database.chars.set(key, {
          key,
          level: 90,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
          constellation: cons[key] ?? 0,
        })
      const teamId = database.teams.new({
        loadoutData: members.map((k) => ({
          teamCharId: database.teamChars.new(k),
        })) as LoadoutDatum[],
      })
      const builds = Object.fromEntries(
        members.map((k): [CharacterKey, KqmBuild] => [
          k,
          {
            weapon: kqmWeapons(k, undefined, { all: true })[0],
            sets: { NoblesseOblige: 4 },
            mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
            rolls: { critRate_: 6, critDMG_: 6, atk_: 4, enerRech_: 4 },
          },
        ])
      ) as Record<CharacterKey, KqmBuild>
      const settings = {
        arts: Object.fromEntries(
          members.map((k) => [k, kqmArtData(builds[k])])
        ),
        weapons: Object.fromEntries(
          members.map((k) => [k, kqmWeaponData(builds[k].weapon, k)])
        ),
      }
      const attacksOf = (text: string) =>
        rotationAttacks(
          simulateRotation({
            rotation: parseRotation(
              text,
              members.map((characterKey) => ({
                characterKey,
                name: characterKey,
              }))
            ),
            members,
            constellations: cons,
            elements: Object.fromEntries(
              members.map((m) => [m, getCharEle(m)])
            ) as never,
            gear: Object.fromEntries(
              members.map((k) => [
                k,
                { weapon: builds[k].weapon.key, sets: builds[k].sets },
              ])
            ),
          })
        )
      const damage = buildDamage(database, teamId, 'F', settings)
      for (const text of texts) {
        const attacks = attacksOf(text)
        const nodes = teamRotationNodes(database, teamId, 'F', {
          ...settings,
          attacks,
        })!
        const expected = evaluateTeamNodes(database, teamId, attacks, nodes)
        const first = fromKeptFormulas(damage, attacks)
        expect(expected.total).toBeGreaterThan(0)
        expect(first.total / expected.total).toBeCloseTo(1, 10)
        for (const k of members) {
          expect(first.members[k] ?? 0).toBeCloseTo(
            triggeredDamage(expected, k),
            4
          )
          // (the same damage by talent and by attack)
          const sum = (own: Iterable<number>) =>
            [...own].reduce((total, n) => total + n, 0)
          expect(sum(Object.values(first.talents[k] ?? {}))).toBeCloseTo(
            first.members[k] ?? 0,
            4
          )
          expect(sum(first.attacks[k] ?? [])).toBeCloseTo(
            first.members[k] ?? 0,
            4
          )
        }
        // (a rotation played again works nothing out)
        const kept = damage.kept()
        expect(damage(attacks)).toEqual(first)
        expect(damage.kept()).toBe(kept)
      }
    })

  it('counts real pieces, a member’s own gear when no build is given and a theorycraft build as the team’s calculation does', () => {
    const { database, teamId, keys, attacks, given } = gearedTeam()
    const expected = evaluateTeamNodes(
      database,
      teamId,
      attacks,
      teamRotationNodes(database, teamId, 'F', { ...given, attacks })!
    )
    const damage = fromKeptFormulas(
      buildDamage(database, teamId, 'F', given),
      attacks
    )
    for (const key of keys) {
      expect(expected.members[key]).toBeGreaterThan(0)
      expect(damage.members[key]! / expected.members[key]!).toBeCloseTo(1, 10)
    }
  })

  it('leaves out only what nobody wears of the gear effects decided by rule', () => {
    const { database, teamId, keys, attacks, given } = gearedTeam()
    const rules = teamRuleConditionals(database, teamId, attacks)
    const damageOf = (settings: Parameters<typeof buildDamage>[3]) =>
      buildDamage(database, teamId, 'F', settings)(attacks)!.members
    for (const [settings, set] of [
      [given, 'ShimenawasReminiscence'],
      [{ arts: {} }, 'CrimsonWitchOfFlames'],
    ] as const) {
      const damage = damageOf(settings)
      const all = evaluateTeamNodes(
        database,
        teamId,
        attacks,
        teamRotationNodes(database, teamId, 'F', { ...settings, attacks })!
      ).members
      // (with the members' own switches left out, the effects are those given, every one of them)
      const alone = { ...settings, ownBuild: false }
      const allGiven = damageOf({ ...alone, extraConditionals: rules })
      for (const key of keys) {
        expect(damage[key]! / all[key]!).toBeCloseTo(1, 10)
        expect(allGiven[key]! / all[key]!).toBeCloseTo(1, 10)
      }
      expect(damageOf(alone).HuTao).toBeLessThan(damage.HuTao!)
      for (const item of ['StaffOfHoma', set] as const) {
        const off = Object.fromEntries(
          Object.keys(rules.HuTao![item]!).map((effect) => [effect, undefined])
        )
        const without = { HuTao: { [item]: off } }
        expect(
          damageOf({ ...settings, extraConditionals: without }).HuTao
        ).toBeLessThan(damage.HuTao!)
      }
    }
  })

  it('works out only the new hits of a rotation that changes nothing of the gear worn', () => {
    const { database, teamId, attacks, given } = gearedTeam()
    const charged: TeamOptAttack = {
      path: ['charged', 'dmg1'],
      hits: 1,
      hitMode: 'avgHit',
    }
    const more = { ...attacks, Xingqiu: [...attacks.Xingqiu!, charged] }
    const effects = [attacks, more].map(
      (own) => teamRuleConditionals(database, teamId, own).Xingqiu!
    )
    expect(effects[1]).not.toEqual(effects[0])
    const [damage, alone] = [0, 1].map(() =>
      buildDamage(database, teamId, 'F', given)
    )
    damage(attacks)
    const kept = damage.kept()
    damage(more)
    expect(alone({ Xingqiu: [charged] })!.total).toBeGreaterThan(0)
    expect(damage.kept() - kept).toBe(alone.kept())
  })
})
