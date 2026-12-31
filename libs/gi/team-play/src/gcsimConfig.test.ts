import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ArtifactSlotKey, MainStatKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  firstExportOption,
  gcsimBuildOf,
  gcsimBuildText,
  gcsimSettingsText,
  gcsimTeamText,
} from './gcsimConfig'

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.set('Diona', {
    key: 'Diona',
    level: 90,
    ascension: 6,
    constellation: 6,
    talent: { auto: 1, skill: 9, burst: 10 },
  })
  database.weapons.new({
    key: 'FavoniusWarbow',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: 'Diona',
    lock: false,
  })
  const piece = (
    slotKey: ArtifactSlotKey,
    mainStatKey: MainStatKey,
    setKey: 'NoblesseOblige' | 'TenacityOfTheMillelith',
    location: 'Diona' | '' = 'Diona'
  ) =>
    database.arts.new({
      setKey,
      slotKey,
      rarity: 5,
      level: 20,
      mainStatKey,
      location,
      lock: false,
      substats: [
        { key: 'critRate_', value: 3.9 },
        { key: 'enerRech_', value: 6.5 },
      ],
    })
  piece('flower', 'hp', 'NoblesseOblige')
  piece('plume', 'atk', 'NoblesseOblige')
  piece('sands', 'hp_', 'NoblesseOblige')
  piece('goblet', 'hp_', 'TenacityOfTheMillelith')
  const saved = database.builds.new({
    characterKey: 'Diona',
    artifactIds: {
      flower: undefined,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: piece('circlet', 'heal_', 'NoblesseOblige', ''),
    },
  })
  const teamCharId = database.teamChars.new('Diona')
  const datum = (extra: Partial<LoadoutDatum>) =>
    ({ teamCharId, buildType: 'equipped', ...extra }) as LoadoutDatum
  return { database, saved, datum }
}

describe('gcsim config', () => {
  it("a Traveler as gcsim knows it, by the player's gender (as the rotation names it)", () => {
    const { database, datum } = setup()
    const build = {
      ...gcsimBuildOf(database, datum({}))!,
      characterKey: 'TravelerAnemo' as const,
    }
    expect(gcsimBuildText(build, { gender: 'F' }).split('\n')[0]).toMatch(
      /^lumineanemo char /
    )
    expect(gcsimTeamText([build], { gender: 'M' })).toMatch(
      /^aetheranemo char /
    )
  })
  it('equipped gear: its pieces only, repeated main stats added, a set from 2 pieces', () => {
    const { database, datum } = setup()
    const text = gcsimBuildText(gcsimBuildOf(database, datum({}))!)
    expect(text.split('\n')).toEqual([
      'diona char lvl=90/90 cons=6 talent=1,9,10;',
      'diona add weapon="favoniuswarbow" refine=5 lvl=90/90;',
      'diona add set="noblesseoblige" count=2;',
      'diona add stats hp=4780 atk=311 hp%=0.932;',
      'diona add stats cr=0.1556 er=0.2592;',
    ])
    expect(text).not.toContain('#')
  })

  it('a saved build: its own pieces and weapon (a starter weapon when saved without one)', () => {
    const { database, datum, saved } = setup()
    expect(
      gcsimBuildText(
        gcsimBuildOf(database, datum({ buildType: 'real', buildId: saved }))!
      ).split('\n')
    ).toEqual([
      'diona char lvl=90/90 cons=6 talent=1,9,10;',
      'diona add weapon="huntersbow" refine=1 lvl=70/70;',
      'diona add stats heal=0.359;',
      'diona add stats cr=0.0389 er=0.0648;',
    ])
  })

  it('a theorycraft build: its own levels, rolls as fractions; Direct stats have no gear to export', () => {
    const { database, datum } = setup()
    const tc = database.buildTcs.newFromBuild(
      'Diona',
      database.weapons.values[0],
      Object.values(database.teams.getLoadoutArtifacts(datum({})))
    )!
    database.buildTcs.set(tc, (b) => {
      b.character = {
        level: 80,
        ascension: 5,
        constellation: 2,
        talent: { auto: 6, skill: 8, burst: 8 },
      }
    })
    const text = gcsimBuildText(
      gcsimBuildOf(database, datum({ buildType: 'tc', buildTcId: tc }))!
    )
    // (a theorycraft build has all five main stats: the empty circlet keeps its default)
    expect(text.split('\n')).toEqual([
      'diona char lvl=80/80 cons=2 talent=6,8,8;',
      'diona add weapon="favoniuswarbow" refine=5 lvl=90/90;',
      'diona add set="noblesseoblige" count=2;',
      'diona add stats hp=4780 atk=311 hp%=0.932 atk%=0.466;',
      'diona add stats er=0.2592 cr=0.1556;',
    ])

    database.buildTcs.set(tc, (b) => {
      b.directStats = { totals: { hp: 20000 }, adjustments: {} }
    })
    expect(
      gcsimBuildOf(database, datum({ buildType: 'tc', buildTcId: tc }))
    ).toBeUndefined()
  })

  it('a team: one block per member, a blank line between', () => {
    const { database, datum, saved } = setup()
    const builds = [
      gcsimBuildOf(database, datum({}))!,
      gcsimBuildOf(database, datum({ buildType: 'real', buildId: saved }))!,
    ]
    expect(gcsimTeamText(builds).split('\n\n')).toEqual(
      builds.map((build) => gcsimBuildText(build))
    )
  })

  it("sets how a member starts in its char line's +params, the only place gcsim reads it", () => {
    const { database, datum } = setup()
    const build = gcsimBuildOf(database, datum({}))!
    const key = build.characterKey
    const [line] = gcsimTeamText([build], { startHp: { [key]: 40.4 } }).split(
      '\n'
    )
    // (a bare start_hp%=40 is read by neither gcsim nor kqmsim: checked in both)
    expect(line).toMatch(/ talent=\d+,\d+,\d+ \+params=\[start_hp%=40\];$/)
    expect(
      gcsimTeamText([build], { startHp: { [key]: 40 }, noEnergy: true }).split(
        '\n'
      )[0]
    ).toMatch(/ \+params=\[start_hp%=40,start_energy=0\];$/)
    expect(gcsimTeamText([build]).split('\n')[0]).not.toContain('params')
  })

  it("the options, the tab's enemy and energy drops that gcsim needs to run", () => {
    expect(gcsimSettingsText({ swapFrames: 12 }).split('\n')).toEqual([
      'options iteration=1000 duration=90 swap_delay=12;',
      'target lvl=100 resist=0.1 radius=2 pos=0,2.4;',
      'energy every interval=480,720 amount=1;',
    ])
    // (RES most elements share as `resist`, the others after it; a freeze-immune boss)
    const enemy = {
      enemyLevel: 95,
      pyro_enemyRes_: 10,
      hydro_enemyRes_: 10,
      electro_enemyRes_: 10,
      cryo_enemyRes_: 70,
      anemo_enemyRes_: 10,
      geo_enemyRes_: 10,
      dendro_enemyRes_: 10,
      physical_enemyRes_: -20,
    }
    expect(
      gcsimSettingsText({ enemy, freezeImmune: true, swapFrames: 4.4 }).split(
        '\n'
      )
    ).toEqual([
      'options iteration=1000 duration=90 swap_delay=4;',
      'target lvl=95 resist=0.1 physical=-0.2 cryo=0.7 freeze_resist=1 radius=2 pos=0,2.4;',
      'energy every interval=480,720 amount=1;',
    ])
  })

  it('names the sets keyed from the beta’s provisional names as gcsim does (player report)', () => {
    const build = {
      characterKey: 'Anastasya',
      character: {
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 10, skill: 10, burst: 10 },
      },
      sets: { LegacyOfTheFirstChronicle: 4, PreludeOfTheKingfisherCanopy: 2 },
      mains: {},
      substats: {},
    } as const
    const sets = gcsimBuildText(build)
      .split('\n')
      .filter((line) => line.includes(' set='))
    expect(sets).toEqual([
      'anastasya add set="epochaladvent" count=4;',
      'anastasya add set="empyreansojourn" count=2;',
    ])
  })

  it('starts each member on the build it uses, on Equipped when that is Direct stats', () => {
    const equipped = { key: 'equipped', kind: 'equipped', active: false }
    const saved = { key: 'real:1', kind: 'saved', active: true }
    const direct = { key: 'tc:1', kind: 'directStats', active: false }
    expect(firstExportOption([equipped, saved, direct])).toBe(saved)
    expect(
      firstExportOption([
        equipped,
        { ...saved, active: false },
        { ...direct, active: true },
      ])
    ).toBe(equipped)
    expect(firstExportOption([equipped, { ...saved, active: false }])).toBe(
      equipped
    )
  })
})
