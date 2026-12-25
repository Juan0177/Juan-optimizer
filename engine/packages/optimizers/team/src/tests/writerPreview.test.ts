import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { STEADY_REPEATS } from '@genshin-optimizer/engine/sim'
import {
  assumeRotation,
  parseTiming,
  replayWithEnergy,
  simTeamOf,
  simulateWritten,
  teamOptMembers,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, expect, it, vi } from 'vitest'
import { evaluateTeamRotation } from '../evaluate'
import { memberSubstats } from '../memberTarget'
import type { WriterMessage, WriterReply } from '../writerJobs'
import { runWriterJob, teamEnergyOf } from '../writerJobs'
import {
  previewEnergy,
  previewEvaluation,
  previewMeasurement,
  previewRotation,
  previewSubstats,
} from '../writerPreview'

function input(equipped = true) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const keys: CharacterKey[] = ['Varka', 'Prune', 'Durin', 'Nicole']
  for (const key of keys)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
  if (equipped) database.weapons.ensureEquipments()
  const teamId = database.teams.new({
    loadoutData: keys.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
    teamOpt: initTeamOpt(),
  })
  const members = teamOptMembers(database, teamId)
  return {
    database,
    teamId,
    members,
    team: simTeamOf(members, database),
    gender: 'F' as const,
    names: keys.map((characterKey) => ({ characterKey, name: characterKey })),
    text: 'Nicole E -> Durin E Q E -> Prune Q? -> Varka E N3 W1',
    timing: parseTiming(null),
    frameData: {},
    auraTimeline: true,
    opener: 'Unknown E',
    openerWarning: (w: string) => `Localized ${w}`,
  }
}

class LocalWorker {
  database?: ArtCharDatabase
  onmessage?: (event: { data: WriterReply | undefined }) => void
  cancelled = false
  terminate = vi.fn()
  messages: WriterMessage[] = []
  postMessage(message: WriterMessage) {
    const copy = structuredClone(message)
    this.messages.push(copy)
    if ('cancel' in copy) {
      this.cancelled = true
      return
    }
    this.cancelled = false
    const { snapshot, job } = copy
    if (snapshot)
      this.database = new ArtCharDatabase(
        snapshot.dbIndex,
        new SandboxStorage(snapshot.entries)
      )
    void runWriterJob(this.database!, job, () => this.cancelled).then(
      (result) => this.onmessage?.({ data: structuredClone(result) })
    )
  }
}

const keep = () => false
const data = (played: ReturnType<typeof simulateWritten>) => {
  const { own: _, ...rest } = played!
  return rest
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('round-trips the counted and whole plays, damage, ER and timed gauges through a scoped database', async () => {
  const args = input()
  const { database, teamId, gender } = args
  const worker = new LocalWorker()
  vi.stubGlobal(
    'Worker',
    vi.fn(() => worker)
  )
  const original = simulateWritten(args)!
  const played = await previewRotation(args, keep, true)
  expect(data(played?.result)).toEqual(data(original))
  expect(played?.result?.own?.('team', ['reaction', 'swirl'])).toEqual(
    original.own?.('team', ['reaction', 'swirl'])
  )
  expect(data(played?.whole)).toEqual(
    data(
      simulateWritten({
        ...args,
        repeats: STEADY_REPEATS,
        keep: 'play',
        timelineOnly: true,
        samples: 1,
      })
    )
  )
  const settings = { arts: {}, attacks: original.attacks! }
  const evaluation = await previewEvaluation(
    database,
    teamId,
    gender,
    settings,
    keep
  )
  expect(evaluation?.total).toBeGreaterThan(0)
  expect(evaluation).toEqual(
    evaluateTeamRotation(database, teamId, gender, settings)
  )
  const measured = {
    ...args,
    burstEvery: {},
    keep: 'last2' as const,
    repeats: 4,
    sacrificial: false,
  }
  expect(await previewMeasurement(measured, undefined, keep)).toEqual(
    teamEnergyOf(measured, simulateWritten(measured))
  )
  const energy = {
    settings: defaultEnergyCalculator(args.team.members, 20),
    er: { Varka: 1.1, Durin: 1.3, Nicole: 1.7, Prune: 1.5 },
    empty: false,
  }
  const replay = await previewEnergy(args, energy, keep)
  const baseline = await replayWithEnergy(args, energy, keep)
  expect({ ...replay, played: data(replay?.played) }).toEqual({
    ...baseline,
    played: data(baseline?.played),
  })
  expect(worker.messages.map((m) => 'snapshot' in m && !!m.snapshot)).toEqual([
    true,
    false,
    false,
    false,
  ])
  vi.useFakeTimers()
  database.chars.set('Varka', { constellation: 1 })
  await previewRotation({ ...args, text: '' }, keep)
  expect(worker.messages[4]).toHaveProperty('snapshot.entries')
  vi.advanceTimersByTime(16000)
  expect(worker.terminate).toHaveBeenCalledOnce()
})

it('finds the substats that count for a member, once the team has a rotation', async () => {
  const args = input()
  const { database, teamId, gender } = args
  vi.stubGlobal(
    'Worker',
    vi.fn(() => new LocalWorker())
  )
  vi.useFakeTimers()
  const find = () =>
    previewSubstats(database, teamId, gender, 'Varka', undefined, keep)
  expect(await find()).toBeUndefined()
  const attacks = simulateWritten(args)!.attacks!
  // (the worker's copy of the team does not have what the page assumes for it)
  assumeRotation(database, teamId, { attacks })
  expect((await find())?.by).toBe('assumed')
  database.teams.set(teamId, { teamOpt: { ...initTeamOpt(), attacks } })
  const found = await find()
  expect(found?.by).toBe('team')
  expect(found?.keys).toContain('critRate_')
  expect(found).toEqual(memberSubstats(database, teamId, gender, 'Varka'))
  // (the worker is let go before the next test's)
  vi.advanceTimersByTime(16000)
})

it('skips obsolete drafts and falls back to the same play when a worker cannot start', async () => {
  const args = input()
  const worker = vi.fn(() => {
    throw new Error('Unavailable')
  })
  vi.stubGlobal('Worker', worker)
  const obsolete = previewRotation(args, () => true)
  const latest = previewRotation(args, keep)
  expect(await obsolete).toBeUndefined()
  expect(data((await latest)?.result)).toEqual(data(simulateWritten(args)))
  expect(worker).toHaveBeenCalledOnce()
})

function mizukiInput(weapon: WeaponKey, text: string) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const keys: CharacterKey[] = [
    'YumemizukiMizuki',
    'Faruzan',
    'Bennett',
    'Sucrose',
  ]
  for (const key of keys)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
  database.weapons.ensureEquipments()
  database.weapons.new({
    key: weapon,
    level: 90,
    ascension: 6,
    refinement: 5,
    lock: false,
    location: 'YumemizukiMizuki',
  })
  const teamId = database.teams.new({
    loadoutData: keys.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
    teamOpt: initTeamOpt(),
  })
  const members = teamOptMembers(database, teamId)
  const args = {
    database,
    teamId,
    members,
    team: simTeamOf(members, database),
    gender: 'F' as const,
    names: keys.map((characterKey) => ({ characterKey, name: characterKey })),
    text,
    timing: parseTiming(null),
    frameData: {},
    opener: '',
    openerWarning: (w: string) => w,
  }
  // (as Automatic ER measures it: `teamRotationEnergyAsync`)
  const measured = {
    ...args,
    keep: 'last2' as const,
    repeats: 4,
    samples: 32,
    sacrificial: false,
  }
  return { args, measured }
}

/** The second plain E relies on a reset: without one it waits for the Skill's cooldown */
const RESET_E =
  'Faruzan Q -> YumemizukiMizuki E W1 -> Bennett E Q -> YumemizukiMizuki E W2 -> Faruzan E'

it('measures Automatic ER without Sacrificial resets and gives the time with them when they change it', async () => {
  const sac = mizukiInput('SacrificialFragments', RESET_E)
  const withResets = writtenSeconds(simulateWritten(sac.args)!)!
  expect(await previewMeasurement(sac.measured, undefined, keep)).toEqual({
    ...teamEnergyOf(sac.measured, simulateWritten(sac.measured)),
    sacrificialRotationTime: Math.round(withResets * 10) / 10,
  })
  expect(await previewMeasurement(sac.measured, undefined, keep)).toMatchObject(
    { rotationTime: 29.3, sacrificialRotationTime: 19.1 }
  )

  const widsith = mizukiInput('TheWidsith', RESET_E)
  const plain = await previewMeasurement(widsith.measured, undefined, keep)
  expect(plain?.rotationTime).toBe(29.3)
  expect(plain).not.toHaveProperty('sacrificialRotationTime')

  const optional = mizukiInput(
    'SacrificialFragments',
    'Faruzan E Q -> YumemizukiMizuki E W2 E E? W8'
  )
  const same = await previewMeasurement(optional.measured, undefined, keep)
  expect(same?.rotationTime).toBe(19)
  expect(same).not.toHaveProperty('sacrificialRotationTime')
})

it('keeps unarmed characters unarmed when evaluating a draft', async () => {
  const args = input(false)
  const { database, teamId, gender } = args
  const settings = { arts: {}, attacks: simulateWritten(args)!.attacks! }
  const worker = vi.fn()
  vi.stubGlobal('Worker', worker)
  expect(
    await previewEvaluation(database, teamId, gender, settings, keep)
  ).toEqual(evaluateTeamRotation(database, teamId, gender, settings))
  expect(worker).not.toHaveBeenCalled()
})
