import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { kqmRunner, kqmSets } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  BurstChoices,
  BurstEvery,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  burstMembers,
  burstPlan,
  setBurstCadences,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { parseFrameData, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allWeaponKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import type {
  BurstEntry,
  FindBuilds,
  FoundBuilds,
  FoundRun,
  RotationPlayed,
} from '@genshin-optimizer/gi/rotation-search'
import {
  burstStore,
  forgetBursts,
  kqmBuilds,
  searchSettings,
  teamBuilds,
  withBurstEvery,
} from '@genshin-optimizer/gi/rotation-search'
import { createInstance } from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setGameMode, setGameModeEnergy } from '../Enemy/gameMode'
import type { AdoptTeamRun } from './foundRotation'
import {
  applyFoundRotation,
  burstSettingsKey,
  searchSettingsKey,
} from './foundRotation'
import {
  kqmEnergyRotationKey,
  kqmEnergyUpdate,
  kqmRotationEnergyOf,
} from './kqmEnergy'
import { kqmOwnSetUp } from './kqmOwn'
import { searchMemory } from './rotationSearchMemory'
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

const WEAPONS: WeaponKey[] = ['AmenomaKageuchi', 'FavoniusLance']
const SETS = ['BlizzardStrayer', 'NoblesseOblige']
const names: { characterKey: CharacterKey; name: string }[] = [
  { characterKey: 'KamisatoAyaka', name: 'Ayaka' },
  { characterKey: 'Shenhe', name: 'Shenhe' },
]
const TEXT = 'Shenhe E Q -> Ayaka E Q N2 CA'

async function makeTab(
  members: [CharacterKey, WeaponKey][] = [
    ['KamisatoAyaka', 'AmenomaKageuchi'],
    ['Shenhe', 'Deathmatch'],
  ],
  weapons: readonly WeaponKey[] = WEAPONS
) {
  const keys = members.map(([key]) => key)
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of members) {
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
  }
  const teamId = database.teams.new({
    loadoutData: keys.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
    teamOpt: {
      ...initTeamOpt(),
      keep: keys,
      kqm: {
        ...defaultTeamOptKqm,
        excludedWeapons: allWeaponKeys.filter((k) => !weapons.includes(k)),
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
  return {
    database,
    teamId,
    i18n,
    gender: 'F' as const,
    names: keys.map(
      (characterKey) =>
        names.find((own) => own.characterKey === characterKey) ?? {
          characterKey,
          name: characterKey,
        }
    ),
  }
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
  how: Pick<Parameters<FindBuilds>[1], 'from' | 'way'> = {},
  burstEvery?: BurstEvery
) {
  const { database, teamId, gender, names } = own
  const stored = database.teams.get(teamId)!.teamOpt
  const settings = (teamOpt: TeamOpt) =>
    burstEvery
      ? withBurstEvery(tab, teamOpt, ['KamisatoAyaka', 'Shenhe'], burstEvery)
      : teamOpt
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
          teamOpt: settings(searchSettings('kqm', kqmRunTeamOpt(stored))),
          runner: kqmRunner(database),
        })
      : teamBuilds({
          ...args,
          teamOpt: settings(stored!),
          rankingBonusStats: () => undefined,
          maxWorkers: { alone: 1, beside: 1 },
        })
  const builds = await find(rotation, { ...how, isCancelled: () => false })
  if (!builds) throw new Error('no builds')
  return ('short' in builds ? builds.nearest : builds) as FoundBuilds
}

const use = (
  { database, teamId, gender, i18n }: Tab,
  tab: 'kqm' | 'team',
  rotation: RotationPlayed,
  run: FoundRun | undefined,
  saved: ReturnType<typeof savedOf>,
  adoptTeamRun: AdoptTeamRun = () => () => undefined,
  burstEvery?: BurstEvery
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
    burstEvery,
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

/** What a run of the tab itself finds now, where `kept` was its last one */
async function runInTab(own: Tab, kept: Awaited<ReturnType<typeof kqmRunOf>>) {
  const { database, teamId, i18n, gender } = own
  await startKqmRun(
    database,
    gender,
    i18n,
    teamId,
    kqmRunTeamOpt(database.teams.get(teamId)!.teamOpt)
  )
  return vi.waitFor(async () => {
    const run = await kqmRunOf(own)
    expect(run.startTime).not.toBe(kept.startTime)
    return run
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  forgetBursts()
})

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

    const again = await runInTab(own, kept)
    expect(dpsOf(again)).toBeCloseTo(next.shown.dps, 6)
  })

  it('was found with the buffs it times on, as a run there has them: what they give counts toward the ER', async () => {
    const own = await makeTab(
      [
        ['Bennett', 'FavoniusSword'],
        ['Furina', 'FleuveCendreFerryman'],
      ],
      ['FavoniusSword', 'FleuveCendreFerryman']
    )
    const { database, teamId } = own
    const rotation = { text: 'Furina E Q -> Bennett E Q N2 E W3' }
    const { next, run } = await found(own, 'kqm', rotation)
    await use(own, 'kqm', rotation, run, savedOf(own, 'kqm'))
    const { kqm } = database.teams.get(teamId)!.teamOpt!
    // (Bennett's constellation 2, as Furina takes the team's HP)
    expect(kqm!.passives!.Bennett!.Bennett).toMatchObject({
      underHP: 'underHP',
    })
    const kept = await kqmRunOf(own)
    expect(dpsOf(kept)).toBeCloseTo(next.shown.dps, 6)

    const again = await runInTab(own, kept)
    expect(again.result.energyRecharge).toEqual(kept.result.energyRecharge)
    expect(dpsOf(again)).toBeCloseTo(next.shown.dps, 6)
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

  it('Undo keeps nothing of the builds used: a visit has one for each variant', async () => {
    setFlagsFromString('--expose-gc')
    const collect = runInNewContext('gc') as () => void
    const own = await makeTab()
    const saved = savedOf(own, 'kqm')
    const useOne = async () => {
      const { run } = await found(own, 'kqm', { text: TEXT })
      const undo = await use(own, 'kqm', { text: TEXT }, run, saved)
      return { undo, run: new WeakRef(run) }
    }
    const { undo, run } = await useOne()
    await vi.waitFor(() => {
      collect()
      // (not the run itself: a failed check would hold on to it)
      expect(run.deref() === undefined).toBe(true)
    })
    expect(undo).toBeDefined()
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

  it.each([
    'kqm',
    'team',
  ] as const)('is an edit of the team, one that does not play is none (%s)', async (tab) => {
    const own = await makeTab()
    const { database, teamId } = own
    database.teams.set(teamId, { lastEdit: 1 })
    const editedAt = () => database.teams.get(teamId)!.lastEdit
    const saved = savedOf(own, tab)
    await use(own, tab, { text: 'Nobody E' }, undefined, saved)
    expect(editedAt()).toBe(1)
    await use(own, tab, { text: TEXT }, undefined, saved)
    expect(editedAt()).toBeGreaterThan(1)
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

describe('a Burst plan used', () => {
  const planOf = (choices: BurstChoices) => {
    const rotation = { text: TEXT, names }
    return burstPlan(rotation, burstMembers(rotation), choices)!
  }
  const cadencesOf = ({ database, teamId }: Tab, tab: 'kqm' | 'team') => {
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    const { energySource, energyCalculator } =
      tab === 'kqm' ? teamOpt.kqm! : teamOpt
    return [energySource, setBurstCadences(energyCalculator)]
  }

  it.each([
    'calculator',
    'manual',
  ] as const)('on the KQM tab, on %s ER: the tab has its cadences and its DPS, as a run there gets it', async (energySource) => {
    const own = await makeTab()
    const { database, teamId } = own
    database.teams.set(teamId, (team) => {
      const teamOpt = structuredClone(team.teamOpt!)
      teamOpt.kqm!.energySource = energySource
      team.teamOpt = teamOpt
    })
    const saved = savedOf(own, 'kqm')
    const plan = planOf({
      KamisatoAyaka: { cadence: 2, instead: 'N3' },
      Shenhe: { cadence: 0 },
    })
    const { next, run } = await found(own, 'kqm', plan, {}, plan.burstEvery)
    const before = savedTeam(own)
    const key = burstSettingsKey(database, teamId, 'kqm', saved)
    const store = burstStore('kqm', teamId)
    store.keep(key, 'one', {} as BurstEntry)
    const undo = await use(
      own,
      'kqm',
      plan,
      run,
      saved,
      undefined,
      plan.burstEvery
    )
    expect(cadencesOf(own, 'kqm')).toEqual(['calculator', { KamisatoAyaka: 2 }])
    const kept = await kqmRunOf(own)
    expect(kqmRunCurrent(database, teamId, kept)).toBe(true)
    expect(dpsOf(kept)).toBeCloseTo(next.shown.dps, 6)
    // (the others compared are still for the tab as it is now)
    expect(store.get().settings).toBe(
      burstSettingsKey(database, teamId, 'kqm', saved)
    )
    expect(store.get().built.size).toBe(1)

    const again = await runInTab(own, kept)
    expect(dpsOf(again)).toBeCloseTo(next.shown.dps, 6)
    undo!()
    expect(savedTeam(own)).toEqual(before)
    expect(store.get().settings).toBe(key)
  })

  it.each([
    'calculator',
    'manual',
  ] as const)('on Team optimize, on %s ER: its run is current with its cadences set', async (energySource) => {
    const own = await makeTab()
    const { database, teamId } = own
    database.teams.set(teamId, (team) => {
      team.teamOpt = { ...team.teamOpt!, energySource }
    })
    const saved = savedOf(own, 'team')
    const plan = planOf({ KamisatoAyaka: { cadence: 3 } })
    const { next, run } = await found(own, 'team', plan, {}, plan.burstEvery)
    const before = savedTeam(own)
    let taken: Parameters<typeof runSettingsChanged>[2] | undefined
    const undo = await use(
      own,
      'team',
      plan,
      run,
      saved,
      () => {
        taken = {
          teamOpt: database.teams.get(teamId)!.teamOpt!,
          rotationKey: runPlayedRotationKey(database, teamId, false),
        }
        return () => undefined
      },
      plan.burstEvery
    )
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    expect(cadencesOf(own, 'team')).toEqual([
      'calculator',
      { KamisatoAyaka: 3 },
    ])
    expect(runSettingsChanged(database, teamId, taken!, teamOpt)).toBe(false)
    // (found again for the rotation as the tab has it now: the same)
    const again = await found(own, 'team', plan)
    expect(again.next.shown.dps).toBeCloseTo(next.shown.dps, 6)
    undo!()
    expect(savedTeam(own)).toEqual(before)
  })
})

describe('the settings a tab’s builds are found with', () => {
  it.each([
    'kqm',
    'team',
  ] as const)('on %s are the same for every Burst plan, but not in another game mode', async (tab) => {
    const own = await makeTab()
    const { database, teamId } = own
    const saved = savedOf(own, tab)
    const key = (timing = saved.timing) =>
      burstSettingsKey(database, teamId, tab, { ...saved, timing })
    const now = key()
    const edit = { characterKey: 'Shenhe', text: 'E', frames: 10 } as const
    expect(key({ ...saved.timing, edits: { 3: edit } })).toBe(now)
    expect(key({ ...saved.timing, rotations: 6 })).not.toBe(now)
    const set = (change: (teamOpt: TeamOpt) => TeamOpt) =>
      database.teams.set(teamId, (team) => {
        team.teamOpt = change(structuredClone(team.teamOpt!))
      })
    const keys = ['KamisatoAyaka', 'Shenhe'] as const
    set((teamOpt) => withBurstEvery(tab, teamOpt, keys, { Shenhe: 1 }))
    const none = key()
    set((teamOpt) => withBurstEvery(tab, teamOpt, keys, { Shenhe: 3 }))
    expect(key()).toBe(none)
    set((teamOpt) => {
      const manual = { energySource: 'manual' as const }
      return tab === 'kqm'
        ? { ...teamOpt, kqm: { ...teamOpt.kqm!, ...manual } }
        : { ...teamOpt, ...manual }
    })
    expect(key()).toBe(none)
    set((teamOpt) => {
      setGameMode(teamOpt, tab === 'kqm', [...keys], 'stygian')
      return teamOpt
    })
    expect(key()).not.toBe(none)
  })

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

  it.each([
    'kqm',
    'team',
  ] as const)('on %s are the same however often an Energy weapon triggers as played, unless that is set by hand', async (tab) => {
    const own = await makeTab()
    const { database, teamId } = own
    const saved = savedOf(own, tab)
    const key = (played: number, entered = played) => {
      database.teams.set(teamId, (team) => {
        const teamOpt = structuredClone(team.teamOpt!)
        setGameMode(
          teamOpt,
          tab === 'kqm',
          ['KamisatoAyaka', 'Shenhe'],
          'stygian'
        )
        const { members } = (tab === 'kqm' ? teamOpt.kqm! : teamOpt)
          .energyCalculator!
        members.Shenhe!.weaponTriggers = { KitainCrossSpear: played }
        members.Shenhe!.weaponEnergyTriggers = entered
        team.teamOpt = teamOpt
      })
      return searchSettingsKey(database, teamId, tab, saved)
    }
    const now = key(2)
    expect(key(1.5)).toBe(now)
    expect(key(0)).toBe(now)
    expect(key(2, 3)).not.toBe(now)
  })
})
