/** Sets whose 4 pieces change how the rotation plays: each build is weighed on its own rotation */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion, LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptRotationForRun } from '../runRotation'
import { recalculateTeamOpt } from '../runTeam'
import { rulesWearing } from '../setChoices'
import { fourPieceSet, meetsSetRules } from '../setRules'
import { optimizeTeam } from '../solve'
import type { TeamOptBuilds } from '../solveTypes'
import { localSolve } from './teamOptCertificate'

const TEAM = ['Cyno', 'Fischl', 'Nahida'] as const
const TEXT =
  'Fischl N1 E -> Nahida E Q N1 -> Fischl N2 Q -> Cyno E Q 6[N2 E N3 D] N2 E -> Fischl'
const MAINS = {
  flower: 'hp',
  plume: 'atk',
  sands: 'eleMas',
  goblet: 'electro_dmg_',
  circlet: 'critRate_',
} as const

/** Everyone wears 5 pieces of a set; spare ones of `spare` have twice the CRIT DMG */
function team({
  cyno,
  spare,
}: {
  cyno: ArtifactSetKey
  spare: ArtifactSetKey
}) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const five = (
    setKey: ArtifactSetKey,
    critDMG_: number,
    wearer?: CharacterKey
  ) =>
    Object.fromEntries(
      allArtifactSlotKeys.map((slotKey) => [
        slotKey,
        database.arts.new({
          setKey,
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey: MAINS[slotKey],
          location: wearer ? charKeyToLocCharKey(wearer) : '',
          lock: false,
          substats: [
            { key: 'critDMG_', value: critDMG_ },
            { key: 'atk_', value: 5 },
          ],
        }),
      ])
    )
  const worn = {
    Cyno: cyno,
    Fischl: 'GoldenTroupe',
    Nahida: 'DeepwoodMemories',
  }
  for (const key of TEAM) {
    database.chars.getWithInitWeapon(key)
    database.chars.set(key, {
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    five(worn[key] as ArtifactSetKey, 14, key)
  }
  const builds = { Cyno: five(spare, 28) } as TeamOptBuilds
  const teamId = database.teams.new({
    loadoutData: TEAM.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const teamOpt = { ...initTeamOpt(), levelLow: 0, useOtherChars: true }
  const job = {
    teamId,
    gender: 'F' as const,
    teamOpt,
    rotation: {
      names: TEAM.map((key) => ({ characterKey: key, name: key })),
      text: TEXT,
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  }
  const played = teamOptRotationForRun(database, job)!
  /** Its damage per second as the page shows it: these builds' own replay */
  const replayed = (found: TeamOptBuilds) => {
    const { after, rotationTime } = recalculateTeamOpt(
      database,
      { ...job, maxWorkers: 1, lowImpact: false },
      { builds: found, weapons: {}, optimized: [...TEAM] }
    )
    return { dps: after.total / rotationTime!, rotationTime }
  }
  const run = () =>
    optimizeTeam({
      ...job,
      database,
      teamOpt: { ...teamOpt, attacks: played.base.attacks },
      solve: localSolve,
      skipRankings: true,
      rotationForWeapons: played.forWeapons,
      rotationKey: played.key,
    })
  const setOf = (found: TeamOptBuilds, key: CharacterKey) =>
    fourPieceSet(
      Object.values(found[key] ?? {}).map((id) => database.arts.get(id!)!)
    )
  return { builds, database, played, replayed, run, setOf }
}

describe('a set that cuts Skill cooldowns', () => {
  it('is played by the builds that wear it, and by no others', () => {
    const { builds, played } = team({
      cyno: 'ThunderingFury',
      spare: 'GildedDreams',
    })
    const own = played.forWeapons!({}, { builds: {}, weaponIds: {} })!
    const spare = { builds, weaponIds: {} }
    const other = played.forWeapons!({}, spare)!
    expect(other.rotationTime!).toBeGreaterThan(own.rotationTime! + 5)
    expect(played.forWeapons!.playKey!({}, spare)).not.toBe(
      played.forWeapons!.playKey!({}, { builds: {}, weaponIds: {} })
    )
    // (asked to wear it in their place)
    expect(
      played.forWeapons!({}, { ...spare, wears: { Cyno: 'ThunderingFury' } })
        ?.rotationTime
    ).toBe(own.rotationTime)
    expect(played.forWeapons!.setsAsked!({}, spare)).toContainEqual({
      member: 'Cyno',
      set: 'ThunderingFury',
    })
  })

  it('stays on where pieces with better stats would make the rotation longer', async () => {
    const { database, replayed, run, setOf } = team({
      cyno: 'ThunderingFury',
      spare: 'GildedDreams',
    })
    const worn = Object.fromEntries(
      TEAM.map((key) => [key, database.chars.get(key)!.equippedArtifacts])
    ) as TeamOptBuilds
    const result = (await run())!
    const shown = result.after.total / result.rotationTime!
    expect(replayed(result.builds).dps).toBeCloseTo(shown, 3)
    expect(shown).toBeGreaterThan(replayed(worn).dps)
    expect(setOf(result.builds, 'Cyno')).toBe('ThunderingFury')
  })

  it('is put on by a member who starts without it', async () => {
    const { replayed, run, setOf } = team({
      cyno: 'GildedDreams',
      spare: 'ThunderingFury',
    })
    const result = (await run())!
    expect(setOf(result.builds, 'Cyno')).toBe('ThunderingFury')
    expect(replayed(result.builds).dps).toBeCloseTo(
      result.after.total / result.rotationTime!,
      3
    )
  })
})

describe('the set rules of a search for one choice of sets', () => {
  const rulesOf = (
    rules: ArtSetExclusion,
    set: string,
    build: readonly string[]
  ) =>
    meetsSetRules(
      build.map((setKey) => ({ setKey: setKey as ArtifactSetKey })),
      rulesWearing(rules, set, ['ThunderingFury', 'ArchaicPetra'])
    )
  const [fury, petra, gilded] = [
    'ThunderingFury',
    'ArchaicPetra',
    'GildedDreams',
  ]

  it('4 pieces of the set, any fifth', () => {
    expect(rulesOf({}, fury, [fury, fury, fury, fury, gilded])).toBe(true)
    expect(rulesOf({}, fury, [fury, fury, fury, fury, fury])).toBe(true)
    expect(rulesOf({}, fury, [fury, fury, fury, gilded, gilded])).toBe(false)
    expect(rulesOf({}, fury, [petra, petra, petra, petra, fury])).toBe(false)
  })

  it('none of the sets asked about, everything else as before', () => {
    expect(rulesOf({}, '', [fury, fury, fury, fury, gilded])).toBe(false)
    expect(rulesOf({}, '', [petra, petra, petra, petra, petra])).toBe(false)
    expect(rulesOf({}, '', [fury, fury, petra, petra, gilded])).toBe(true)
    expect(rulesOf({}, '', [gilded, gilded, gilded, gilded, fury])).toBe(true)
  })

  it("with the member's own rules on top", () => {
    const own: ArtSetExclusion = { GildedDreams: [2, 4], rainbow: [2] }
    expect(rulesOf(own, '', [gilded, gilded, fury, fury, fury])).toBe(false)
    expect(rulesOf(own, fury, [fury, fury, fury, fury, gilded])).toBe(true)
    expect(own).toEqual({ GildedDreams: [2, 4], rainbow: [2] })
  })
})
