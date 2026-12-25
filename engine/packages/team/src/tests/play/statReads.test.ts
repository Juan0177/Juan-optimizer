/** A play's stat reads and hit damage, kept between sets of builds, against the team calculated for each */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  CharacterKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  type ICachedArtifact,
  type LoadoutDatum,
  type TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data } from '@genshin-optimizer/gi/wr'
import { percent, read } from '@genshin-optimizer/gi/wr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamDataOverrides } from '../../data'
import { getTeamDataWith } from '../../data'
import {
  artifactData,
  hasAmounts,
  rotationCalculation,
  StatReadsKept,
} from '../../rotationCalculation'
import { attackDamageOutcomes } from '../../teamRotationHits'

const MEMBERS = ['HuTao', 'Sucrose', 'Bennett', 'Furina'] as const
const SETS: ArtifactSetKey[] = [
  'NoblesseOblige',
  'CrimsonWitchOfFlames',
  'EmblemOfSeveredFate',
]

type Arts = Partial<Record<CharacterKey, ICachedArtifact[]>>
type States = NonNullable<TeamOptAttack['states']>

const on = (owner: string, path: string[], value: string) =>
  ({ owner, path, value }) as States[number]
const mastery = on('Sucrose', ['Sucrose', 'skillHit'], 'hit')
const noblesse = on('Bennett', ['NoblesseOblige', 'set4'], 'on')
const fanfare = on('Furina', ['Furina', 'burstFanfare'], '300')

/** What a play reads, and the buffs on then */
const reads: [CharacterKey, string[], States][] = [
  ['HuTao', ['total', 'hp'], []],
  ['HuTao', ['total', 'hp'], [mastery, fanfare]],
  ['HuTao', ['total', 'atk'], []],
  // (another member's set)
  ['HuTao', ['total', 'atk'], [noblesse]],
  ['HuTao', ['total', 'eleMas'], []],
  // (another member's Elemental Mastery)
  ['HuTao', ['total', 'eleMas'], [mastery]],
  ['Furina', ['total', 'hp'], [fanfare]],
  ['Bennett', ['total', 'heal_'], []],
  ['Bennett', ['total', 'incHeal_'], []],
  ['Bennett', ['total', 'incHeal_'], [fanfare, noblesse]],
  ['Sucrose', ['total', 'critRate_'], [noblesse, mastery]],
]

describe("a play's stat reads", () => {
  let database: ArtCharDatabase
  let teamId: string
  let random: () => number
  beforeEach(() => {
    let seed = 11
    random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of MEMBERS) {
      database.chars.getWithInitWeapon(key)
      database.chars.set(key, { level: 90, ascension: 6, constellation: 6 })
    }
    teamId = database.teams.new({
      loadoutData: MEMBERS.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
  })

  const pick = <T>(list: readonly T[]) =>
    list[Math.floor(random() * list.length)]
  const build = (sets = SETS): ICachedArtifact[] => {
    const setKey = pick(sets)
    return allArtifactSlotKeys.map((slotKey) => {
      const mainStatKey = pick(artSlotMainKeys[slotKey])
      const id = database.arts.new({
        setKey: random() < 0.8 ? setKey : pick(sets),
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: '',
        lock: false,
        substats: allSubstatKeys
          .filter((key) => key !== mainStatKey && random() < 0.4)
          .slice(0, 4)
          .map((key) => ({ key, value: Math.round(random() * 100) / 10 })),
      })
      return database.arts.get(id)!
    })
  }
  const builds = (): Arts =>
    Object.fromEntries(MEMBERS.map((key) => [key, build()]))

  /** The value with the team calculated for these builds and buffs alone */
  const anew = (
    overrides: TeamDataOverrides,
    [member, path, states]: (typeof reads)[number],
    onField: CharacterKey
  ) => {
    const data = getTeamDataWith(database, teamId, { ...overrides, states })!
    return uiDataForTeam(
      { [onField]: data[onField]!, ...data },
      'F',
      onField,
      {},
      true
    )[member]!.target.get({ ...read(), path }).value
  }

  it.each([
    ['the same weapons', false, false],
    ['another weapon in between', true, false],
    ["given as their stats' amounts", true, true],
  ])('are those of each set of builds: %s', (_, weapons, amounts) => {
    const shared = new StatReadsKept()
    const sets = [builds(), builds(), builds()]
    // (one member's build in common with the first)
    sets.push({ ...sets[1], HuTao: sets[0].HuTao })
    const other = database.weapons.get(
      database.weapons.new({
        key: 'StaffOfHoma',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: '',
        lock: false,
      })
    )!
    for (const [i, at] of [0, 1, 0, 2, 3, 1, 0].entries()) {
      const overrides: TeamDataOverrides = {
        arts: amounts ? artifactData(sets[at]) : sets[at],
        mainStatAssumptionLevel: 0,
        weapons: weapons && i % 2 ? { HuTao: other } : {},
      }
      const calculate = rotationCalculation(
        database,
        teamId,
        'F',
        overrides,
        shared
      )
      for (const stat of [...reads, ...[...reads].reverse()])
        for (const onField of ['HuTao', 'Bennett'] as const)
          expect(calculate(stat[0], stat[1], stat[2], onField)).toBe(
            anew(overrides, stat, onField)
          )
    }
  })

  it('are those of the buffs on, asked with one list for the same buffs, as a play does', () => {
    const lists = new Map<string, States>()
    const listOf = (states: States) => {
      const key = JSON.stringify(states)
      return lists.get(key) ?? lists.set(key, states).get(key)!
    }
    const shared = new StatReadsKept()
    for (const arts of [builds(), builds()]) {
      const overrides = { arts, mainStatAssumptionLevel: 0 }
      const calculate = rotationCalculation(
        database,
        teamId,
        'F',
        overrides,
        shared
      )
      const values = new Map(
        reads.map((stat) => [stat, anew(overrides, stat, 'HuTao')])
      )
      for (const stat of [...reads, ...[...reads].reverse(), ...reads]) {
        const [member, path, states] = stat
        const statesOf = (sheets?: ReadonlySet<string>) =>
          listOf(states.filter((s) => !sheets || sheets.has(s.path[0])))
        expect(calculate.read!(member, path, statesOf, 'HuTao')).toBe(
          values.get(stat)
        )
      }
    }
  })

  it("a hit's damage is that of each set of builds", () => {
    const attacks = rotationAttacks(
      simulateRotation({
        rotation: parseRotation(
          'Furina E Q -> Bennett E Q -> Sucrose E Q -> HuTao E N1 C N1 C Q',
          MEMBERS.map((key) => ({ characterKey: key, name: key }))
        ),
        members: [...MEMBERS],
        elements: Object.fromEntries(MEMBERS.map((m) => [m, getCharEle(m)])),
        constellations: Object.fromEntries(MEMBERS.map((m) => [m, 6])),
        repeats: 2,
      }),
      // (every buff on or off, as a play asks for a hit's damage)
      () => '__timeline__'
    )
    const hits = MEMBERS.flatMap((member) =>
      (attacks[member] ?? [])
        .filter((a) => !a.reactionContributors?.length)
        .map((attack) => [member, attack] as const)
    )
    for (const reaction of ['vaporize', undefined])
      expect(hits.some(([, a]) => a.reaction === reaction)).toBe(true)
    expect(hits.some(([, a]) => a.statSnapshots?.length)).toBe(true)
    expect(hits.some(([, a]) => a.limits?.length)).toBe(true)
    const shared = new StatReadsKept()
    const sets = [builds(), builds()]
    for (const at of [0, 1, 0]) {
      const overrides = { arts: sets[at], mainStatAssumptionLevel: 0 }
      const { damage } = rotationCalculation(
        database,
        teamId,
        'F',
        overrides,
        shared
      )
      for (const [i, [member, attack]] of hits.entries())
        if (i % 3 === at)
          expect(damage!(member, attack)).toEqual(
            attackDamageOutcomes(
              database,
              teamId,
              'F',
              member,
              attack,
              overrides
            )
          )
    }
  })

  it('asks only for the buffs a stat is known to depend on', () => {
    const shared = new StatReadsKept()
    const asked = vi.fn((sheets?: ReadonlySet<string>) =>
      [mastery, fanfare].filter((s) => !sheets || sheets.has(s.path[0]))
    )
    const calculate = rotationCalculation(
      database,
      teamId,
      'F',
      { arts: builds() },
      shared
    )
    const value = calculate.read!('HuTao', ['total', 'eleMas'], asked, 'HuTao')
    expect(asked).toHaveBeenCalledWith()
    asked.mockClear()
    expect(calculate.read!('HuTao', ['total', 'eleMas'], asked, 'HuTao')).toBe(
      value
    )
    expect(asked).toHaveBeenCalledTimes(1)
    const [sheets] = asked.mock.calls[0]
    expect(sheets).toContain('Sucrose')
    expect(sheets).not.toContain('Furina')
  })

  it('are the same with other builds as long as no stat read changes', () => {
    const arts = builds()
    const calculate = rotationCalculation(database, teamId, 'F', { arts })
    const same = (next: Arts) =>
      hasAmounts(artifactData({ ...arts, ...next }), calculate.inputs()!)
    /** `key`'s build with its flower's substats changed */
    const changed = (
      key: CharacterKey,
      substats: ICachedArtifact['substats']
    ): Arts => ({
      [key]: arts[key]!.map((art) =>
        art.slotKey === 'flower' ? { ...art, substats } : art
      ),
    })
    const { substats } = arts.HuTao!.find((a) => a.slotKey === 'flower')!
    const of = (key: SubstatKey) => ({ ...substats[0], key, accurateValue: 33 })
    const [crit, hp, em] = [of('critDMG_'), of('hp_'), of('eleMas')]
    // Nothing read: nothing can change it
    expect(same(builds())).toBe(true)

    calculate('HuTao', ['total', 'hp'], [], 'HuTao')
    const noHp = substats.filter((s) => !s.key.startsWith('hp'))
    const hpOnly = substats.filter((s) => s.key.startsWith('hp'))
    expect(same(changed('HuTao', [...hpOnly, crit]))).toBe(true)
    expect(same(changed('HuTao', [...noHp, hp]))).toBe(false)
    expect(same(changed('Sucrose', [em]))).toBe(true)

    // (her buff off, then on: only then does the stat take Sucrose's builds)
    calculate('HuTao', ['total', 'eleMas'], [], 'HuTao')
    expect(same(changed('Sucrose', [em]))).toBe(true)
    calculate('HuTao', ['total', 'eleMas'], [mastery], 'HuTao')
    expect(same(changed('Sucrose', [em]))).toBe(false)
    expect(same(arts)).toBe(true)
  })

  it('may depend on more in a build given as data', () => {
    const arts = artifactData(builds())
    const inputsWith = (HuTao: Data) => {
      const calculate = rotationCalculation(database, teamId, 'F', {
        arts: { ...arts, HuTao },
      })
      calculate('HuTao', ['total', 'hp'], [], 'HuTao')
      return calculate.inputs()
    }
    expect(inputsWith({})).toBeUndefined()
    expect(
      inputsWith({ ...arts.HuTao, premod: { hp_: percent(0.2) } })
    ).toBeUndefined()
    // (its stats' amounts alone: as pieces are)
    expect(hasAmounts(arts, inputsWith(arts.HuTao!)!)).toBe(true)
    expect(hasAmounts({ ...arts, HuTao: {} }, inputsWith(arts.HuTao!)!)).toBe(
      false
    )
  })
})
