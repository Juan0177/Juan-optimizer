/**
 * A rotation draft's DPS (the rotation window) is the one its tab shows once it is used, and on the
 * KQM tab the one its run found for the same builds and rotation.
 */
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  previewEvaluation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { WrittenRotation } from '@genshin-optimizer/engine/team'
import { simTeamOf, simulateWritten } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import type { IWeapon } from '@genshin-optimizer/gi/good'
import { describe, expect, it } from 'vitest'
import { type DraftPlayArgs, kqmDraftDps, teamDraftDps } from './draftPlay'
import { applyWritten, kqmRotationReplay, usedRotation } from './rotationReplay'
import { replayTeam, withMemoryLocalStorage } from './tests/replayTeam'

withMemoryLocalStorage()

const never = () => false

const WEAPONS: Partial<Record<CharacterKey, WeaponKey>> = {
  HuTao: 'StaffOfHoma',
  Bennett: 'AquilaFavonia',
  Xingqiu: 'SacrificialSword',
  Klee: 'LostPrayerToTheSacredWinds',
  Durin: 'AquilaFavonia',
  Venti: 'ElegyForTheEnd',
}
/** `replayTeam` with a weapon each */
function armedTeam(keys: CharacterKey[], text: string) {
  const team = replayTeam(keys, text)
  for (const location of keys)
    team.database.weapons.new({
      key: WEAPONS[location]!,
      level: 90,
      ascension: 6,
      refinement: 1,
      location,
      lock: false,
    } as IWeapon)
  return team
}

function draftOf(
  { database, teamId, members }: ReturnType<typeof replayTeam>,
  text: string,
  timing: DraftPlayArgs['timing'] = { edits: {} }
) {
  const args: DraftPlayArgs = {
    database,
    teamId,
    members,
    gender: 'F',
    names: members.map(({ characterKey }) => ({
      characterKey,
      name: characterKey,
    })),
    text,
    opener: '',
    timing,
    frameData: {},
  }
  return args
}
const played = (args: DraftPlayArgs) =>
  simulateWritten({
    ...args,
    team: simTeamOf(args.members, args.database),
    openerWarning: (w) => w,
  })!

/** Uses the draft, and gives what the tab then has */
async function used(
  team: ReturnType<typeof replayTeam>,
  args: DraftPlayArgs,
  result: WrittenRotation
) {
  const { database, teamId, members, setTeamOpt } = team
  applyWritten({
    ...args,
    database: database as never,
    members,
    setTeamOpt,
    result,
    constellations: simTeamOf(members, database).constellations,
  })
  const teamOpt = database.teams.get(teamId)!.teamOpt!
  const evaluation = await previewEvaluation(
    database,
    teamId,
    'F',
    teamOptCurrentSettings(database, teamId, teamOpt),
    never
  )
  return { evaluation: evaluation!, seconds: teamOpt.rotationTime!, teamOpt }
}

const TEAM: CharacterKey[] = ['HuTao', 'Bennett', 'Xingqiu']
const SAVED = 'Bennett E Q -> Xingqiu E Q -> HuTao E 5[N1 CA]'
const DRAFT = 'Xingqiu E Q -> Bennett Q E -> HuTao E 7[N1 CA] Q'

describe('a draft on Team optimize', () => {
  it.each([
    ['at its steady pace', undefined],
    ['the first rotations', { edits: {}, rotations: 3, countOpener: true }],
  ])('deals what the tab shows once it is used: %s', async (_, timing) => {
    const team = armedTeam(TEAM, SAVED)
    team.apply()
    const before = structuredClone(
      team.database.teams.get(team.teamId)!.teamOpt
    )
    const args = draftOf(team, DRAFT, timing)
    const result = played(args)
    const dps = await teamDraftDps(args, result, undefined, never)
    expect(team.database.teams.get(team.teamId)!.teamOpt).toEqual(before)
    const { evaluation, seconds } = await used(team, args, result)
    expect(dps!.seconds).toBe(seconds)
    expect(dps!.evaluation.total).toBeGreaterThan(0)
    expect(dps!.evaluation.total).toBe(evaluation.total)
    expect(dps!.evaluation.members).toEqual(evaluation.members)
  })

  it('counts the homework of Hexerei members as done, as using it does', async () => {
    const text = 'Venti E Q -> Durin E Q -> Klee E N1 CA N1 CA Q'
    const team = armedTeam(['Klee', 'Durin', 'Venti'], text)
    const args = draftOf(team, text)
    const result = played(args)
    // (a team without a rotation yet has no settings of its own)
    team.setTeamOpt(() => {})
    const dps = await teamDraftDps(args, result, undefined, never)
    const { evaluation } = await used(team, args, result)
    expect(dps!.evaluation.total).toBeGreaterThan(0)
    expect(dps!.evaluation.total).toBe(evaluation.total)
  })

  it('keeps what was entered by hand for a member the simulation can’t play', async () => {
    const team = armedTeam(TEAM, SAVED)
    team.apply()
    const args = draftOf(team, DRAFT)
    const result = played(args)
    const without = <T extends { unsupported: CharacterKey[] }>(sim: T) => ({
      ...sim,
      unsupported: ['Xingqiu' as const],
    })
    const odd: WrittenRotation = {
      ...result,
      sim: without(result.sim!),
      ...(result.counted && {
        counted: { ...result.counted, sim: without(result.counted.sim) },
      }),
    }
    const kept = team.database.teams.get(team.teamId)!.teamOpt!.attacks
    const left = usedRotation(odd, TEAM, kept)!
    expect(left.attacks['Xingqiu']!.map((a) => a.hits)).toEqual(
      kept['Xingqiu']!.map((a) => a.hits)
    )
    const { teamOpt } = await used(team, args, odd)
    expect(left.attacks).toEqual(teamOpt.attacks)
    expect(left.seconds).toBe(teamOpt.rotationTime)
  })
})

describe('a draft on the KQM tab', () => {
  it('deals what its run found, for the same builds and rotation', async () => {
    const team = armedTeam(['HuTao', 'Bennett'], SAVED)
    const { database, teamId, members } = team
    const text = 'Bennett E Q -> HuTao E 5[N1 CA]'
    const weapons = ['StaffOfHoma', 'AquilaFavonia', 'SkywardBlade']
    const sets = ['CrimsonWitchOfFlames', 'NoblesseOblige']
    const teamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement4: 5,
        refinement5: 1,
        talents: 9,
        energyRecharge: { HuTao: 100, Bennett: 180 },
        excludedWeapons: allWeaponKeys.filter((k) => !weapons.includes(k)),
        excludedSets: allArtifactSetKeys.filter((k) => !sets.includes(k)),
        weaponList: 2 as const,
      },
    }
    database.teams.set(teamId, { teamOpt })
    database.teams.setRotationField(`${teamId}_kqm`, 'Text', text)
    const args = draftOf(team, text)
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay: kqmRotationReplay({
        database: database as never,
        teamId,
        members,
        gender: 'F',
        names: [...args.names],
        teamOpt,
      }),
    })
    const run = { teamOpt, result: result! }
    const same = await kqmDraftDps(args, run, never)
    expect(same!.seconds).toBe(result!.played!.rotationTime)
    expect(same!.evaluation.total).toBeCloseTo(result!.after.total, 6)
    const longer = await kqmDraftDps(
      { ...args, text: text.replace('5[', '6[') },
      run,
      never
    )
    expect(longer!.evaluation.total).toBeGreaterThan(same!.evaluation.total)
    expect(await kqmDraftDps(args, run, () => true)).toBeUndefined()
  })
})
