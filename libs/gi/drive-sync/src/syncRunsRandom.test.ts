import {
  copyKeyOf,
  loadJsonOrB64GzipFromStorage,
} from '@genshin-optimizer/common/database'
import { unzipFromB64Gzip } from '@genshin-optimizer/common/util'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { Texts } from './entries'
import { unpack } from './pack'
import {
  isForTeam,
  placeOf,
  RUN_KINDS,
  type Run,
  type RunKind,
  readRun,
  runsIn,
} from './runs'
import { find, foundIn, HU_TAO, RAIDEN, setMembers, teamOf } from './runsKit'
import { isBetaSite } from './site'
import { FakeDevice, FakeDrive, randomOf, seedsOf } from './testKit'
import { type Slot, versionsIn } from './versions'

/**
 * Three devices that run their teams, discard and change them, in two databases and in any order,
 * with rounds that break off at any point, a Drive that lists new files late, and clocks that are
 * off. Now and then the copy in Drive is deleted: each device is asked which database stays, or
 * saves its own there again
 */
const STEPS = 110
const SITES = ['2.3.0', '2.3.0+beta']
const DAY = 86_400_000

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it.each(
  seedsOf(10)
)('has the last result of each team on every device in the end (%i)', async (seed) => {
  const random = randomOf(seed)
  const below = (n: number) => Math.floor(random() * n)
  const oneOf = <T>(list: readonly T[]): T => list[below(list.length)]

  // (the same ids in each run of a seed)
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((values) => {
    ;(values as unknown as Uint32Array).fill(below(2 ** 32))
    return values
  })
  const drive = new FakeDrive()
  vi.setSystemTime(drive.now)
  const devices = ['PC', 'Phone', 'Tablet'].map(
    (name) => new FakeDevice(name, drive)
  )
  const hasBoth = random() < 0.4
  for (const device of devices) {
    device.site = hasBoth ? oneOf(SITES) : SITES[0]
    if (random() < 0.3) device.clockOffset = below(4 * DAY) - 2 * DAY
  }

  /** Every result there was: `<slot> <place>`, and its damage, which no other one has */
  interface Found {
    total: number
    at: number
    isBeta: boolean
    /** It is nowhere any longer */
    isGone?: boolean
  }
  const all = new Map<string, Found[]>()
  /** The last one of each place that a device had */
  const had = new Map(
    devices.map((device) => [device, new Map<string, number>()])
  )
  let lastTotal = 0

  const runsHere = (device: FakeDevice) =>
    device.use(({ db, env }) =>
      runsIn(env.device.stored).map((run) => ({
        ...run,
        place: `${db.dbIndex} ${placeOf(run)}`,
        total: foundIn(db, run.team, run.kind)!,
      }))
    )
  const storedIn = ({ db, env }: FakeDevice, slot: Slot) => {
    if (slot === db.dbIndex) return env.device.stored
    const copy = loadJsonOrB64GzipFromStorage(copyKeyOf(slot))
    return (key: string) => copy[key]
  }
  const note = async (device: FakeDevice) => {
    for (const run of await runsHere(device)) {
      const last = had.get(device)!
      last.set(run.place, Math.max(last.get(run.place) ?? 0, run.at))
      const list = all.get(run.place) ?? []
      all.set(run.place, list)
      if (!list.some(({ total }) => total === run.total))
        list.push({
          total: run.total,
          at: run.at,
          isBeta: isBetaSite(device.site),
        })
    }
  }
  const totals = new Map<string, number>()
  const totalIn = (kind: RunKind, texts: Texts): number => {
    const { gzip } = JSON.parse(texts.get('result')!)
    if (!totals.has(gzip)) {
      const { result } = JSON.parse(unzipFromB64Gzip(gzip)).data
      totals.set(gzip, (kind === 'kqm' ? result : result.after).total)
    }
    return totals.get(gzip)!
  }
  const inDrive = new Map<string, number>()
  /** What is on some device or in Drive (by `<slot> <place> <total>`), and where */
  interface There {
    slot: Slot
    run: Run
    total: number
    devices: FakeDevice[]
    /** Of those, where the team has the characters it is for */
    shown: FakeDevice[]
    /** When Drive got it */
    savedAt?: number
  }
  const world = async () => {
    const world = new Map<string, There>()
    const add = (slot: Slot, run: Run, total: number) => {
      const id = `${slot} ${placeOf(run)} ${total}`
      const there = world.get(id) ?? {
        slot,
        run,
        total,
        devices: [],
        shown: [],
      }
      world.set(id, there)
      return there
    }
    for (const device of devices)
      await device.use(() => {
        for (const slot of [1, 2] as const) {
          const stored = storedIn(device, slot)
          for (const run of runsIn(stored)) {
            const { texts } = readRun(run, stored)!
            const there = add(slot, run, totalIn(run.kind, texts))
            there.devices.push(device)
            if (isForTeam(run, stored)) there.shown.push(device)
          }
        }
      })
    for (const run of drive.runs) {
      if (!inDrive.has(run.file)) {
        const texts = await unpack(drive.files.get(run.file)!.content)
        inDrive.set(run.file, totalIn(run.kind, texts))
      }
      const total = inDrive.get(run.file)!
      add(run.slot, run, total).savedAt = run.savedAt
      // (it is the beta's from then on where that saves it again, after the copy was deleted)
      const found = all.get(`${run.slot} ${placeOf(run)}`) ?? []
      for (const one of found)
        if (one.total === total) one.isBeta = isBetaSite(run.site)
    }
    return world
  }
  /** Notes those that are nowhere any longer, as something was done: `true` for a round */
  const noteGone = async (before: Map<string, There>, isRound: boolean) => {
    const now = await world()
    for (const [id, { slot, run, total, devices, savedAt }] of before) {
      if (now.has(id)) continue
      const place = `${slot} ${placeOf(run)}`
      const list = all.get(place)!
      const found = list.find((one) => one.total === total)!
      found.isGone = true
      const isFollowed = list.some(
        ({ at, isBeta, isGone }) =>
          !isGone && at > run.at && (found.isBeta || !isBeta)
      )
      if (!isRound || isFollowed) continue
      // (a round loses one only with its team, or with the characters the team had)
      for (const device of devices)
        expect([
          id,
          device.name,
          await device.use(() => isForTeam(run, storedIn(device, slot))),
        ]).toEqual([id, device.name, false])
      if (savedAt) expect(drive.now - savedAt).toBeGreaterThan(30 * DAY)
    }
  }

  const acts: ((db: ArtCharDatabase) => void)[] = [
    (db) => void teamOf(db, oneOf([HU_TAO, RAIDEN])),
    ...Array.from({ length: 6 }, () => (db: ArtCharDatabase) => {
      const team = oneOf(db.teams.keys)
      if (team) find(db, team, ++lastTotal, oneOf(RUN_KINDS))
    }),
    // (its equipment is ranked)
    (db) => {
      const team = oneOf(Object.keys(db.teamOptResults.get().runs))
      const run = team ? db.teamOptResults.getRun(team) : undefined
      if (!run) return
      const result = { ...run.result, after: { total: ++lastTotal } }
      db.teamOptResults.setRun(team, { ...run, result })
    },
    (db) => {
      const kind = oneOf(RUN_KINDS)
      const results = kind === 'kqm' ? db.teamKqmResults : db.teamOptResults
      const team = oneOf(Object.keys(results.get().runs))
      if (team) results.setRun(team, undefined)
    },
    (db) => {
      const team = oneOf(db.teams.keys)
      if (team && !below(2)) setMembers(db, team, oneOf([HU_TAO, RAIDEN]))
    },
    (db) => {
      const team = oneOf(db.teams.keys)
      if (team && !below(3)) db.teams.remove(team)
    },
    (db) => {
      const team = oneOf(db.teams.keys)
      if (team) db.teams.set(team, { name: `Team ${below(1000)}` })
    },
  ]
  const setAside = () =>
    new Map(
      versionsIn([...drive.files.values()]).flatMap((version) =>
        version.isAside ? [[version.id, version]] : []
      )
    )
  /** The databases that a device is asked about */
  const asked = new Map<FakeDevice, Slot[]>()
  const round = async (device: FakeDevice) => {
    const slots = asked.get(device) ?? []
    const choice = oneOf(['drive', 'device'] as const)
    const [before, asides] = [await world(), setAside()]
    const results = await device
      .sync(Object.fromEntries(slots.map((slot) => [slot, choice])))
      .catch(() => undefined)
    if (!results) return
    const open = [...results].flatMap(([slot, result]) =>
      result === 'waiting' ||
      (typeof result === 'object' && 'question' in result)
        ? [slot]
        : []
    )
    asked.set(
      device,
      open.filter(
        (slot) => results.get(slot) !== 'waiting' || slots.includes(slot)
      )
    )
    if ([...results.values()].includes('gone')) device.startAnew()
    // (what this device had is among the earlier versions, and its results are in Drive for them)
    const aside = [...setAside()]
      .filter(([id, { device: by }]) => !asides.has(id) && by === device.name)
      .map(([, { slot }]) => slot)
    if (!aside.length) return
    const now = [...(await world()).values()]
    for (const { slot, run, shown } of before.values()) {
      if (!aside.includes(slot) || !shown.includes(device)) continue
      const isKept = now.some(
        (one) =>
          one.slot === slot &&
          placeOf(one.run) === placeOf(run) &&
          one.run.at >= run.at
      )
      expect([slot, placeOf(run), isKept]).toEqual([slot, placeOf(run), true])
    }
  }

  for (const slot of [2, 1] as const) {
    await devices[0].switchTo(slot)
    await devices[0].use(({ db }) => {
      for (let i = 0; i < 3; i++) acts[0](db)
    })
  }
  for (const device of devices) await device.sync()

  for (let step = 0; step < STEPS; step++) {
    drive.now += random() < 0.03 ? below(20 * DAY) : below(90_000)
    vi.setSystemTime(drive.now)
    const device = oneOf(devices)
    const what = random()
    if (what < 0.05) {
      await device.switchTo(
        (await device.use(({ db }) => db.dbIndex)) === 1 ? 2 : 1
      )
      continue
    }
    const before = await world()
    if (what < 0.065) {
      drive.files.clear()
      for (const each of devices) if (random() < 0.5) each.startAnew()
      await noteGone(before, false)
      continue
    }
    if (what < 0.5) {
      await device.use(({ db }) => oneOf(acts)(db))
      await note(device)
      await noteGone(before, false)
      continue
    }
    const luck = random()
    device.isFree = random() > 0.2
    if (luck < 0.15) device.closesAfter = below(18)
    if (luck > 0.9) drive.failAfter = below(3)
    else if (luck > 0.8) drive.failIn = below(6)
    else if (luck > 0.6) {
      const other = oneOf(devices.filter((d) => d !== device))
      drive.meanwhile = async () => void (await round(other))
    }
    if (random() < 0.15) drive.listedAfter = below(180_000)
    if (random() < 0.3) device.reload()
    await round(device)
    device.closesAfter = Number.POSITIVE_INFINITY
    drive.meanwhile = undefined
    drive.listedAfter = 0
    drive.failAfter = drive.failIn = Number.POSITIVE_INFINITY
    for (const each of devices) await note(each)
    await noteGone(before, true)
  }

  for (const device of devices) device.isFree = true
  for (const slot of [1, 2] as const) {
    drive.now += 180_000
    vi.setSystemTime(drive.now)
    for (const device of devices) await device.switchTo(slot)
    let rounds = 0
    for (let isQuiet = false; !isQuiet; rounds++) {
      expect(rounds).toBeLessThan(12)
      isQuiet = true
      for (const device of devices) {
        const before = await world()
        drive.requests = []
        await round(device)
        await note(device)
        await noteGone(before, true)
        if (drive.requests.join() !== 'versions' || asked.get(device)?.length)
          isQuiet = false
        expect(device.left).toEqual({ hasMore: false, isWaiting: false })
      }
    }

    for (const device of devices) {
      const here = new Map(
        (await runsHere(device)).map((run) => [run.place, run])
      )
      const places = await device.use(({ db }) =>
        db.teams.entries.flatMap(([team, { loadoutData }]) => {
          const members = loadoutData.flatMap(
            (datum) => db.teamChars.get(datum?.teamCharId)?.key ?? []
          )
          return RUN_KINDS.map((kind: RunKind) =>
            [slot, placeOf({ kind, team, members: members.sort() })].join(' ')
          )
        })
      )
      for (const place of places) {
        const [last] = (all.get(place) ?? [])
          .filter(({ isBeta }) => isBetaSite(device.site) || !isBeta)
          .filter(({ isGone }) => !isGone)
          .sort((a, b) => b.at - a.at)
        const own = here.get(place)
        if (!last) continue
        // (it had that one, or a later one, and it is gone since)
        const isDiscarded = (had.get(device)!.get(place) ?? 0) >= last.at
        if (isDiscarded && own?.total !== last.total) continue
        expect([place, own?.total]).toEqual([place, last.total])
      }
    }
    const files = drive.runs
      .filter((run) => run.slot === slot)
      .map((run) => `${placeOf(run)} ${isBetaSite(run.site)}`)
    expect(new Set(files).size).toBe(files.length)
  }
}, 60_000)
