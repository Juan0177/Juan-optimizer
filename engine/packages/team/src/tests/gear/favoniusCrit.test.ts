import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptBuffState } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { Data } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import {
  favoniusCritChances,
  teamFavoniusCrit,
  topContributorCrit,
  withFavoniusCrit,
} from '../../favoniusCrit'
import { createFavoniusCrit } from '../../favoniusProgram'
import { teamOptMembers } from '../../members'
import { weaponCalculatorImpact } from '../../weapons'
import { writtenEnergy } from '../../writtenEnergy'
import type { WrittenOptions } from '../../writtenRotation'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  simulateWritten,
} from '../../writtenRotation'

describe('a shared reaction hit CRITs as its top contributor once rolled (kqmsim)', () => {
  it('the DPS CRITs, or a lower one CRITs past its damage', () => {
    // (a 6-stack Stellar Vortex: Vesna 24.2%, Anastasya 65%, Faruzan 35% CRIT Rate)
    expect(
      topContributorCrit([
        { base: 6329, crit: 9494, chance: 0.242 },
        { base: 8586, crit: 16177, chance: 0.65 },
        { base: 6329, crit: 9494, chance: 0.35 },
      ])
    ).toBeCloseTo(0.65 + 0.35 * (1 - 0.758 * 0.65), 9)
  })

  it("a lower one's CRIT counts only when it outdamages the top's non-CRIT", () => {
    expect(
      topContributorCrit([
        { base: 100, crit: 150, chance: 0.2 },
        { base: 90, crit: 130, chance: 0.6 },
      ])
    ).toBeCloseTo(0.2 + 0.8 * 0.6, 9)
    expect(
      topContributorCrit([
        { base: 100, crit: 150, chance: 0.2 },
        { base: 60, crit: 95, chance: 0.6 },
      ])
    ).toBeCloseTo(0.2, 9)
  })
})

const WEAPON_OF_TYPE: Record<string, WeaponKey> = {
  sword: 'TheFlute',
  claymore: 'Rainslasher',
  polearm: 'DragonsBane',
  bow: 'TheStringless',
  catalyst: 'TheWidsith',
}

/** A Stellar Swirl team at level 90, Faruzan with Favonius Warbow R5, the others a 4★ of their type */
function stellarTeam(text: string) {
  const members = ['Faruzan', 'Anastasya', 'Sandrone', 'Vesna'] as const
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
      key:
        key === 'Faruzan'
          ? 'FavoniusWarbow'
          : WEAPON_OF_TYPE[getCharStat(key).weaponType],
      level: 90,
      ascension: 6,
      refinement: 5,
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  const teamMembers = teamOptMembers(database, teamId)
  const args: WrittenOptions = {
    text,
    opener: '',
    timing: parseTiming(null),
    frameData: parseFrameData(null),
    team: simTeamOf(teamMembers, database),
    names: members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members: teamMembers,
    database,
    teamId,
    gender: 'F',
    openerWarning: (w) => w,
  }
  const played = simulateWritten(args)!
  const counted = played.counted?.rotations ?? 2
  const sim = played.counted?.sim ?? played.sim!
  const energy = writtenEnergy(sim, counted, args, true, false)
  const settings = withRotationEnergy(
    defaultEnergyCalculator(members, sim.frames / 60 / counted, members[0], {}),
    members,
    energy
  )
  return { database, teamId, members, settings }
}

describe('Favonius CRIT chances for the builds', () => {
  const rotation =
    'Faruzan E Q -> Anastasya E Q -> Sandrone E Q -> Vesna E Q N3 N3 N3 N3 N3 N3 N3'
  const { database, teamId, members, settings } = stellarTeam(rotation)
  const trace = settings.timeline!.rotation!
  const crit = { Faruzan: { critRate_: 30 }, Anastasya: { critRate_: 60 } }

  it("keeps each Favonius hit's CRIT context in the trace", () => {
    const favonius = trace.events.filter((e) => e.kind === 'favonius')
    expect(favonius.length).toBeGreaterThan(0)
    expect(favonius.every((e) => e.crit !== undefined)).toBe(true)
    expect(
      trace.critHits!.some(
        (h) =>
          h.characterKey === 'Faruzan' &&
          h.attack.path.join('.') === 'reaction.stellarswirl'
      )
    ).toBe(true)
  })

  it("a hit's own: the attack's CRIT Rate with its buffs; a Stellar Swirl's: its top contributor's", () => {
    const chances = favoniusCritChances(
      database,
      teamId,
      'F',
      [trace],
      ['Faruzan'],
      { bonusStats: crit }
    )
    const of = (path: string) =>
      trace
        .critHits!.filter(
          (h) =>
            h.characterKey === 'Faruzan' && h.attack.path.join('.') === path
        )
        .map((h) => chances[h.key])
    // (5% base + 30%; Cryo Resonance adds 15% against a Cryo-affected enemy, the game's
    // Shattering Ice)
    expect(of('skill.skillDmg').sort()).toEqual([
      expect.closeTo(0.35, 9),
      expect.closeTo(0.5, 9),
    ])
    for (const swirl of of('reaction.stellarswirl'))
      expect(swirl).toBeGreaterThan(0.65)
    // (only the holders' hits)
    expect(
      Object.keys(chances).every(
        (key) =>
          trace.critHits!.find((h) => h.key === key)?.characterKey === 'Faruzan'
      )
    ).toBe(true)
  })

  it('with builds given, effects of gear its owner does not hold change nothing; held gear’s still count', () => {
    const weaponOf = (k: CharacterKey) => ({
      id: `w-${k}`,
      key:
        k === 'Faruzan'
          ? 'FavoniusWarbow'
          : WEAPON_OF_TYPE[getCharStat(k).weaponType],
      level: 90,
      ascension: 6,
      refinement: 5,
      location: k,
      lock: false,
    })
    // (a KQM state's: every member's weapon and artifacts; Faruzan's 4 Blizzard Strayer)
    const builds = {
      weapons: Object.fromEntries(members.map((k) => [k, weaponOf(k)])),
      arts: Object.fromEntries(
        members.map((k) => [
          k,
          {
            art: {},
            artSet: k === 'Faruzan' ? { BlizzardStrayer: constant(4) } : {},
          } as Data,
        ])
      ),
    }
    const skill = trace.critHits!.filter(
      (h) =>
        h.characterKey === 'Faruzan' &&
        h.attack.path.join('.') === 'skill.skillDmg'
    )
    const chances = (states: TeamOptBuffState[]) => {
      const withStates = {
        ...trace,
        critHits: skill.map((h) => ({
          ...h,
          attack: {
            ...h.attack,
            states: [...(h.attack.states ?? []), ...states],
          },
        })),
      }
      const found = favoniusCritChances(
        database,
        teamId,
        'F',
        [withStates],
        ['Faruzan'],
        builds
      )
      return skill.map((h) => found[h.key])
    }
    const base = chances([])
    expect(base.every((c) => c !== undefined)).toBe(true)
    expect(
      chances([
        {
          owner: 'Faruzan',
          path: ['ThrillingTalesOfDragonSlayers', 'Heritage'],
          value: 'on',
        },
      ])
    ).toEqual(base)
    // (its effect on by rule; turned off, its 20% CRIT Rate goes)
    chances([
      { owner: 'Faruzan', path: ['BlizzardStrayer', 'state'], value: '' },
    ]).forEach((c, i) => expect(c).toBeCloseTo(base[i]! - 0.2, 9))
  })

  it('has the same chances for many builds from one set of formulas', () => {
    const held = (k: CharacterKey, key: WeaponKey) => ({
      id: `w-${k}-${key}`,
      key,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: k,
      lock: false,
    })
    const own = (k: CharacterKey) =>
      k === 'Faruzan'
        ? 'FavoniusWarbow'
        : WEAPON_OF_TYPE[getCharStat(k).weaponType]
    const setup = {
      teamId,
      gender: 'F' as const,
      settings: {},
      weapons: Object.fromEntries(members.map((k) => [k, [held(k, own(k))]])),
    }
    const critOf = createFavoniusCrit(database)
    const builds = [0, 0.2, 0.55].flatMap((critRate_) =>
      (['BlizzardStrayer', 'NoblesseOblige'] as const).flatMap((set) =>
        (['Faruzan', 'Anastasya', 'Vesna'] as const).map((member) => ({
          weapons: Object.fromEntries(
            members.map((k) => [
              k,
              // (a weapon that the setup doesn't name yet, for one of them)
              held(
                k,
                k === member && critRate_ > 0.5 ? 'FavoniusWarbow' : own(k)
              ),
            ])
          ),
          arts: Object.fromEntries(
            members.map((k) => [
              k,
              {
                art: {
                  critRate_: constant(k === member ? critRate_ : 0.1),
                  eleMas: constant(critRate_ * 300),
                },
                artSet: { [set]: constant(4) },
              } as Data,
            ])
          ),
        }))
      )
    )
    const seen = new Set<number>()
    for (const gear of builds) {
      const together = critOf(setup, settings, ['Faruzan'], gear).favoniusCrit!
      const alone = withFavoniusCrit(
        database,
        teamId,
        'F',
        settings,
        ['Faruzan'],
        gear
      ).favoniusCrit!
      expect(Object.keys(together).sort()).toEqual(Object.keys(alone).sort())
      for (const [key, chance] of Object.entries(alone)) {
        expect(together[key]).toBeCloseTo(chance, 9)
        seen.add(chance)
      }
    }
    expect(seen.size).toBeGreaterThan(5)
  })

  it('moves the ER targets off the 50% assumption', () => {
    const weapons = { Faruzan: 'FavoniusWarbow' as const }
    const refinements = { Faruzan: 5 }
    const assumed = calculateEnergyRecharge(
      members,
      settings,
      weapons,
      refinements
    )
    const lowCrit = calculateEnergyRecharge(
      members,
      withFavoniusCrit(database, teamId, 'F', settings, ['Faruzan']),
      weapons,
      refinements
    )
    // (5% CRIT Rate everywhere: fewer triggers than at 50%, more ER needed)
    expect(lowCrit.targets.Anastasya!).toBeGreaterThan(
      assumed.targets.Anastasya!
    )
  })

  it('a member without Favonius is counted as if it held one of its type (no CRIT stat)', () => {
    const chances = teamFavoniusCrit(database, teamId, 'F', settings, {
      bonusStats: { Anastasya: { critRate_: 60 } },
    })!
    const own = trace.critHits!.filter(
      (h) => h.characterKey === 'Anastasya' && !h.attack.reactionContributors
    )
    expect(own.length).toBeGreaterThan(0)
    // (5% + 60% with a Favonius Warbow for her bow, and Shattering Ice where it applies)
    for (const hit of own)
      expect(
        [0.65, 0.8].some((v) => Math.abs(chances[hit.key] - v) < 1e-9)
      ).toBe(true)
  })
})

describe('a Favonius weapon’s ER impact says how it was worked out', () => {
  it('timed with a written rotation, else the rotation average (its count set by hand too)', () => {
    const keys: CharacterKey[] = ['Bennett', 'Xiangling', 'Xingqiu', 'Sucrose']
    const calc = defaultEnergyCalculator(keys, 20)
    calc.members.Bennett!.favoniusProcs = 1
    const timed = () =>
      weaponCalculatorImpact(keys, calc, 'Bennett', 'FavoniusSword', 5)?.timed
    expect(timed()).toBe(false)
    calc.timeline = {
      rotation: {
        members: keys,
        frames: 1200,
        repeat: true,
        active: [{ frame: 0, character: 'Bennett' }],
        events: [
          { kind: 'burst', frame: 50, character: 'Bennett', amount: 60 },
          { kind: 'favonius', frame: 100, character: 'Bennett' },
          {
            kind: 'particle',
            frame: 400,
            catcher: 'Bennett',
            element: 'pyro',
            amount: 10,
          },
        ],
      },
    }
    expect(timed()).toBe(true)
    calc.members.Bennett!.edited = ['favoniusProcs']
    expect(timed()).toBe(false)
  })
})
