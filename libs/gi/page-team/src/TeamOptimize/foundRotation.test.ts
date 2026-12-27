import { SandboxStorage } from '@genshin-optimizer/common/database'
import { kqmRunner, kqmSets } from '@genshin-optimizer/engine/optimizers/kqm'
import { parseFrameData, teamOptMembers } from '@genshin-optimizer/engine/team'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { createInstance } from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setGameMode, setGameModeEnergy } from '../Enemy/gameMode'
import { applyFoundRotation, searchSettingsKey } from './foundRotation'
import {
  kqmEnergyRotationKey,
  kqmEnergyUpdate,
  kqmRotationEnergyOf,
} from './kqmEnergy'
import { kqmOwnSetUp } from './kqmOwn'
import { searchMemory } from './rotationSearchMemory'
import type {
  FindBuilds,
  FoundRun,
  RotationPlayed,
} from './rotationSearchSource'
import { kqmBuilds, teamBuilds } from './rotationSearchSource'
import { searchSettings } from './rotationSearchStart'
import {
  copyRotationToKqm,
  draftKey,
  kqmRotationId,
  readStored,
  rotationIdOf,
  runPlayedRotationKey,
  savedPlayedRotationKey,
  savedTimingOf,
  saveRotationTiming,
  setRotationDraft,
  writtenRotationOf,
} from './rotationStore'
import { runSettingsChanged } from './runCurrent'
import { kqmRunCurrent, startKqmRun } from './useKqmRun'
import { kqmRotationSetUp, kqmRunTeamOpt } from './useTeamOpt'

const WEAPONS = ['AmenomaKageuchi', 'FavoniusLance']
const SETS = ['BlizzardStrayer', 'NoblesseOblige']
const names = [
  { characterKey: 'KamisatoAyaka' as const, name: 'Ayaka' },
  { characterKey: 'Shenhe' as const, name: 'Shenhe' },
]
const TEXT = 'Shenhe E Q -> Ayaka E Q N2 CA'

async function makeTab() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    ['KamisatoAyaka', 'AmenomaKageuchi'],
    ['Shenhe', 'Deathmatch'],
  ] as const) {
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
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: database.teamChars.new('KamisatoAyaka') },
      { teamCharId: database.teamChars.new('Shenhe') },
    ] as LoadoutDatum[],
    teamOpt: {
      ...initTeamOpt(),
      keep: ['KamisatoAyaka', 'Shenhe'],
      kqm: {
        ...defaultTeamOptKqm,
        excludedWeapons: allWeaponKeys.filter((k) => !WEAPONS.includes(k)),
        excludedSets: kqmSets().filter((k) => !SETS.includes(k)),
      },
    },
  })
  copyRotationToKqm(database, teamId, {})
  database.teams.set(teamId, (team) => {
    kqmRotationSetUp(team.teamOpt!)
  })
  kqmOwnSetUp(database, teamId)
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: { KamisatoAyaka: 'Ayaka', Shenhe: 'Shenhe' } },
    },
  })
  return { database, teamId, i18n, gender: 'F' as const }
}
type Tab = Awaited<ReturnType<typeof makeTab>>

const savedOf = ({ database, teamId }: Tab, tab: 'kqm' | 'team') => ({
  opener: '',
  timing: savedTimingOf(database, rotationIdOf(teamId, tab === 'kqm')),
  frameData: parseFrameData(null),
})

async function found(
  own: Tab,
  tab: 'kqm' | 'team',
  rotation: RotationPlayed,
  how: Pick<Parameters<FindBuilds>[1], 'from' | 'way'> = {}
) {
  const { database, teamId, gender } = own
  const stored = database.teams.get(teamId)!.teamOpt
  const args = {
    database,
    teamId,
    gender,
    names,
    saved: savedOf(own, tab),
    attackStates: () => undefined,
  }
  const find =
    tab === 'kqm'
      ? kqmBuilds({
          ...args,
          teamOpt: searchSettings('kqm', kqmRunTeamOpt(stored)),
          runner: kqmRunner(database),
        })
      : teamBuilds({
          ...args,
          teamOpt: stored!,
          rankingBonusStats: () => undefined,
          maxWorkers: { alone: 1, beside: 1 },
        })
  const builds = await find(rotation, { ...how, isCancelled: () => false })
  if (!builds) throw new Error('no builds')
  return 'short' in builds ? builds.nearest! : builds
}

const use = (
  { database, teamId, gender, i18n }: Tab,
  tab: 'kqm' | 'team',
  rotation: RotationPlayed,
  run: FoundRun | undefined,
  saved: ReturnType<typeof savedOf>,
  adoptTeamRun = () => () => undefined
) =>
  applyFoundRotation({
    database,
    teamId,
    gender,
    i18n,
    tab,
    rotation,
    saved,
    run,
    adoptTeamRun,
  })

/** Everything saved of the team, but when it was last changed */
const savedTeam = ({ database, teamId }: Tab) => {
  const { lastEdit: _, ...team } = database.teams.get(teamId)!
  return structuredClone([
    team,
    teamOptMembers(database, teamId).map(
      (m) => database.teamChars.get(m.teamCharId)?.conditional
    ),
  ])
}

const kqmRunOf = ({ database, teamId }: Tab) =>
  vi.waitFor(() => {
    const kept = database.teamKqmResults.getRun(teamId)
    expect(kept).toBeDefined()
    return kept!.run as unknown as Parameters<typeof kqmRunCurrent>[2]
  })
const dpsOf = ({ result }: Awaited<ReturnType<typeof kqmRunOf>>) =>
  result.after.total / result.played!.rotationTime!

afterEach(() => vi.unstubAllGlobals())

describe('a rotation a search found, used on the KQM tab', () => {
  it('shows the DPS it was listed with: its run is the tab’s last one, as if run there', async () => {
    const own = await makeTab()
    const { database, teamId, i18n, gender } = own
    saveRotationTiming(database, kqmRotationId(teamId), {
      edits: {},
      rotations: 2,
    })
    const enemy = structuredClone(
      database.teams.get(teamId)!.teamOpt!.kqm!.enemy!
    )
    setGameModeEnergy(enemy, 'stygian')
    database.teams.set(teamId, (team) => {
      const teamOpt = structuredClone(team.teamOpt!)
      setGameMode(teamOpt, true, ['KamisatoAyaka', 'Shenhe'], 'stygian')
      teamOpt.kqm!.enemy = enemy
      team.teamOpt = teamOpt
    })
    const saved = savedOf(own, 'kqm')
    const rotation = {
      text: TEXT,
      opener: { text: 'Shenhe E -> Ayaka E N2 CA', counted: true },
    }
    const { next, run } = await found(own, 'kqm', rotation)
    expect(await use(own, 'kqm', rotation, run, saved)).toBeDefined()

    const rid = kqmRotationId(teamId)
    expect(writtenRotationOf(database, rid)).toMatchObject({
      text: TEXT,
      opener: rotation.opener.text,
    })
    expect(savedTimingOf(database, rid)).toEqual({
      ...saved.timing,
      countOpener: true,
    })
    const kept = await kqmRunOf(own)
    expect(kqmRunCurrent(database, teamId, kept)).toBe(true)
    expect(dpsOf(kept)).toBeCloseTo(next.shown.dps, 6)

    // (the tab works its Automatic ER out from the rotation written: nothing new)
    const teamOpt = kqmRunTeamOpt(database.teams.get(teamId)!.teamOpt)
    const members = teamOptMembers(database, teamId)
    const energy = kqmRotationEnergyOf(
      database,
      gender,
      i18n,
      teamId,
      teamOpt,
      members
    )
    expect(energy.energy).toBeDefined()
    expect(
      kqmEnergyUpdate({
        members,
        teamOpt,
        written: kqmEnergyRotationKey(
          savedPlayedRotationKey(database, rid),
          teamOpt,
          database.teams.get(teamId)
        ),
        ready: true,
        rotationEnergy: energy.energy,
        playedTime: energy.rotationTime,
      })
    ).toBeUndefined()

    await startKqmRun(database, gender, i18n, teamId, teamOpt)
    await vi.waitFor(async () => {
      const again = await kqmRunOf(own)
      expect(again).not.toBe(kept)
      expect(dpsOf(again)).toBeCloseTo(next.shown.dps, 6)
    })
  })

  it('Undo puts the rotation, what was typed, the settings and the last run back', async () => {
    const own = await makeTab()
    const { database, teamId } = own
    const saved = savedOf(own, 'kqm')
    const rid = kqmRotationId(teamId)
    const first = await found(own, 'kqm', { text: TEXT })
    await use(own, 'kqm', { text: TEXT }, first.run, saved)
    const run = await kqmRunOf(own)
    const settings = searchSettingsKey(database, teamId, 'kqm', saved)
    setRotationDraft(database, rid, `${TEXT} N1`)
    const other = {
      text: 'Ayaka E Q N2 CA -> Shenhe E Q',
      opener: { text: 'Shenhe E' },
    }
    const next = await found(own, 'kqm', other)
    const before = savedTeam(own)
    const memory = searchMemory('kqm', teamId)
    const from = { seed: TEXT, opener: '', settings, builds: '' }
    memory.from = from
    const undo = await use(own, 'kqm', other, next.run, saved)
    await vi.waitFor(async () => expect(await kqmRunOf(own)).not.toEqual(run))
    expect(memory.from.settings).toBe(
      searchSettingsKey(database, teamId, 'kqm', savedOf(own, 'kqm'))
    )
    expect(readStored(database, draftKey(rid))).toBeNull()

    undo!()
    expect(readStored(database, draftKey(rid))).toBe(`${TEXT} N1`)
    expect(await kqmRunOf(own)).toEqual(run)
    expect(kqmRunCurrent(database, teamId, run)).toBe(true)
    expect(searchSettingsKey(database, teamId, 'kqm', saved)).toBe(settings)
    expect(memory.from).toBe(from)
    const [team, switches] = savedTeam(own)
    expect(switches).toEqual(before[1])
    expect(team).toEqual({
      ...(before[0] as object),
      rotationDocuments: expect.anything(),
    })
  })

  it('with quick builds it shows those, and goes on from them to what its own run finds', async () => {
    const own = await makeTab()
    const { database, teamId } = own
    const { next: from } = await found(own, 'kqm', { text: TEXT })
    const rotation = { text: `${TEXT} N1` }
    const quick = await found(own, 'kqm', rotation, { from, way: 'quick' })
    await use(own, 'kqm', rotation, quick.run, savedOf(own, 'kqm'))
    const kept = await kqmRunOf(own)
    expect(dpsOf(kept)).toBeCloseTo(quick.next.shown.dps, 6)
    expect(kept.result.rankings).toEqual({})

    const finished = await vi.waitFor(async () => {
      const last = await kqmRunOf(own)
      expect(Object.keys(last.result.rankings)).toHaveLength(names.length)
      return last
    })
    expect(dpsOf(finished)).toBeGreaterThanOrEqual(dpsOf(kept))
    expect(kqmRunCurrent(database, teamId, finished)).toBe(true)
  })

  it('without its builds, only the rotation changes; one that does not play changes nothing', async () => {
    const own = await makeTab()
    const { database, teamId } = own
    const saved = savedOf(own, 'kqm')
    const before = savedTeam(own)
    const nobody = { text: 'Nobody E' }
    expect(await use(own, 'kqm', nobody, undefined, saved)).toBeUndefined()
    expect(savedTeam(own)).toEqual(before)

    const rotation = { text: TEXT }
    expect(await use(own, 'kqm', rotation, undefined, saved)).toBeDefined()
    expect(runPlayedRotationKey(database, teamId)).toContain(TEXT)
    expect(database.teamKqmResults.getRun(teamId)).toBeUndefined()
  })
})

describe('a rotation a search found, used on Team optimize', () => {
  it('its run is taken over once the rotation and its Automatic ER are saved', async () => {
    const own = await makeTab()
    const { database, teamId } = own
    database.teams.set(teamId, (team) => {
      team.teamOpt = { ...team.teamOpt!, energySource: 'calculator' }
    })
    const saved = savedOf(own, 'team')
    const rotation = { text: TEXT, opener: { text: 'Shenhe E' } }
    const { run } = await found(own, 'team', rotation)
    const before = savedTeam(own)
    let isBack = false
    let taken: Parameters<typeof runSettingsChanged>[2] | undefined
    const undo = await use(own, 'team', rotation, run, saved, () => {
      taken = {
        teamOpt: database.teams.get(teamId)!.teamOpt!,
        rotationKey: runPlayedRotationKey(database, teamId, false),
      }
      return () => {
        isBack = true
        return undefined
      }
    })
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    expect(taken!.rotationKey).toContain(TEXT)
    expect(taken!.rotationKey).toContain('Shenhe E')
    expect(teamOpt.energyRotation).toBe(taken!.rotationKey)
    expect(teamOpt.energyCalculator?.timeline).toBeDefined()
    expect(runSettingsChanged(database, teamId, taken!, teamOpt)).toBe(false)
    undo!()
    expect(isBack).toBe(true)
    expect(savedTeam(own)).toEqual(before)
  })
})

describe('the settings a tab’s builds are found with', () => {
  it.each([
    'kqm',
    'team',
  ] as const)('on %s change with the game mode and how rotations are counted, not with who counts the first', async (tab) => {
    const own = await makeTab()
    const { database, teamId } = own
    const saved = savedOf(own, tab)
    const key = (timing = saved.timing) =>
      searchSettingsKey(database, teamId, tab, { ...saved, timing })
    const now = key()
    expect(key({ ...saved.timing, countOpener: true })).toBe(now)
    expect(key({ ...saved.timing, rotations: 6 })).not.toBe(now)
    database.teams.set(teamId, (team) => {
      const teamOpt = structuredClone(team.teamOpt!)
      setGameMode(
        teamOpt,
        tab === 'kqm',
        ['KamisatoAyaka', 'Shenhe'],
        'stygian'
      )
      team.teamOpt = teamOpt
    })
    expect(key()).not.toBe(now)
  })
})
