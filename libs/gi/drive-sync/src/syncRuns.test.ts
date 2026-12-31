import { unzipFromB64Gzip } from '@genshin-optimizer/common/util'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'
import { DriveError } from './drive'
import { fieldsIn } from './json'
import {
  find,
  found,
  HU_TAO,
  RAIDEN,
  setMembers,
  stored,
  teamOf,
} from './runsKit'
import { timed } from './sendRuns'
import { type Env, restore } from './sync'
import { FakeDevice, FakeDrive } from './testKit'
import { SLOTS } from './versions'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

let drive: FakeDrive
let pc: FakeDevice
let phone: FakeDevice
beforeEach(() => {
  drive = new FakeDrive()
  pc = new FakeDevice('Chrome on Windows', drive)
  phone = new FakeDevice('Chrome on Android', drive)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(drive.now)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Something done on a device, a while after the last one */
const on = <T>(device: FakeDevice, act: (db: ArtCharDatabase) => T) => {
  drive.now += MINUTE
  vi.setSystemTime(drive.now)
  return device.use(({ db }) => act(db))
}
const newTeam = (device: FakeDevice, members = HU_TAO) =>
  on(device, (db) => teamOf(db, members))
/** From now on each save to Drive takes so long */
function savesTake(ms: number) {
  const add = drive.files.set.bind(drive.files)
  vi.spyOn(drive.files, 'set').mockImplementation((id, file) => {
    drive.now += ms
    return add(id, file)
  })
}
/** Rounds on all devices until none has anything to do */
async function settle(...devices: FakeDevice[]) {
  for (let i = 0; i < 6; i++) {
    const { size } = drive.files
    let isQuiet = true
    for (const device of devices) {
      const had = JSON.stringify(await stored(device))
      for (const result of (await device.sync()).values())
        if (result !== 'same') isQuiet = false
      if (device.left?.hasMore || JSON.stringify(await stored(device)) !== had)
        isQuiet = false
    }
    if (isQuiet && size === drive.files.size) return
  }
  throw new Error('The devices do not come to rest')
}

describe('what a run found', () => {
  it.each([
    'teamOpt',
    'kqm',
  ] as const)('comes to the other device (%s)', async (kind) => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    await on(pc, (db) => find(db, team, 100, kind))
    await settle(pc, phone)
    expect(await found(phone, team, kind)).toBe(100)
    const [here, there] = await Promise.all(
      [pc, phone].map((device) =>
        device.use(({ db }) =>
          kind === 'kqm' ? db.teamKqmResults.get() : db.teamOptResults.get()
        )
      )
    )
    expect(there).toEqual(here)
  })

  it('comes to a new device along with the database', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100, 'kqm'))
    await pc.sync()
    await phone.sync()
    expect(await found(phone, team, 'kqm')).toBe(100)
    const summary = await phone.use(({ db }) =>
      db.teamKqmResults.getSummary(team)
    )
    expect(summary?.total).toBe(100)
  })

  it('takes the place of an earlier one, on every device and in Drive', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await on(phone, (db) => find(db, team, 200))
    await settle(phone, pc)
    expect(await found(pc, team)).toBe(200)
    expect(drive.runs).toHaveLength(1)
  })

  it('is the later one where both ran the team', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    await on(pc, (db) => find(db, team, 100))
    await on(phone, (db) => find(db, team, 200))
    await settle(pc, phone)
    expect(await found(pc, team)).toBe(200)
    expect(await found(phone, team)).toBe(200)
  })

  it('is new again with its equipment ranked, and as Undo puts it back', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    const undo = await on(pc, (db) => {
      const run = db.teamOptResults.getRun(team)!
      db.teamOptResults.setRun(team, {
        ...run,
        result: { ...run.result, rankingsComplete: true },
      })
      return run
    })
    await settle(pc, phone)
    const isRanked = () =>
      phone.use(
        ({ db }) => db.teamOptResults.getRun(team)?.result['rankingsComplete']
      )
    expect(await isRanked()).toBe(true)
    await on(pc, (db) => db.teamOptResults.setRun(team, undo))
    await settle(pc, phone)
    expect(await isRanked()).toBeUndefined()
  })

  it('takes one of an older version of the site along, in less space', async () => {
    const team = await newTeam(pc)
    const key = `teamOptRun_${team}`
    await on(pc, (db) => {
      find(db, team, 100)
      const { runs } = db.teamOptResults.get()
      const { changedAt: _, ...run } = runs[team]
      db.teamOptResults.set({ runs: { [team]: run } })
      const { gzip } = JSON.parse(db.storage.getString(key)!)
      db.storage.setString(key, unzipFromB64Gzip(gzip))
    })
    await settle(pc, phone)
    expect(await found(pc, team)).toBe(100)
    expect(await found(phone, team)).toBe(100)
    const [text] = await phone.use(({ env }) => [env.device.stored(key)!])
    const { gzip } = JSON.parse(text)
    expect(JSON.parse(unzipFromB64Gzip(gzip))).toHaveProperty('$packed')
  })

  it('is not saved, read or changed again in a quiet round', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => {
      find(db, team, 100)
      find(db, team, 200, 'kqm')
    })
    await settle(pc, phone)
    for (const device of [pc, phone]) {
      drive.requests = []
      const before = await stored(device)
      await device.sync()
      expect(drive.requests).toEqual(['versions'])
      expect(await stored(device)).toEqual(before)
    }
  })
})

describe('a result that is gone', () => {
  it('stays away where it was discarded, and on the others till they discard it', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await on(phone, (db) => db.teamOptResults.setRun(team, undefined))
    phone.reload()
    await settle(phone, pc)
    expect(await found(phone, team)).toBeUndefined()
    expect(await found(pc, team)).toBe(100)
    await on(pc, (db) => find(db, team, 200))
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(200)
  })

  it('goes with its team, and comes back with it', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => {
      find(db, team, 100)
      find(db, team, 100, 'kqm')
    })
    await settle(pc, phone)
    const undo = await on(pc, (db) => {
      const kept = { ...db.teams.get(team)! }
      const run = db.teamOptResults.getRun(team)!
      db.teams.remove(team)
      return { kept, run }
    })
    await settle(pc, phone)
    const { env } = phone
    const left = await phone.use(() =>
      Object.keys(localStorage).filter(
        (key) =>
          key.includes(team) || env.device.stored(key)?.includes(team) === true
      )
    )
    expect(left).toEqual([])
    await on(pc, (db) => {
      db.teams.set(team, undo.kept)
      db.teamOptResults.setRun(team, undo.run)
    })
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(100)
    // (Undo had nothing of this one: Drive still did)
    expect(await found(pc, team, 'kqm')).toBe(100)
  })

  it('is no longer in Drive a while after its team, or the characters it had', async () => {
    const team = await newTeam(pc)
    const other = await newTeam(pc)
    const third = await newTeam(pc)
    await on(pc, (db) => {
      find(db, team, 100)
      find(db, other, 200)
    })
    await settle(pc)
    const placesIn = () =>
      drive.runs.map((run) => `${run.team} ${run.members}`).sort()
    const before = [`${team} ${HU_TAO}`, `${other} ${HU_TAO}`].sort()
    expect(placesIn()).toEqual(before)
    await on(pc, (db) => {
      db.teams.remove(team)
      setMembers(db, other, RAIDEN)
      find(db, other, 300)
      find(db, third, 400)
    })
    await settle(pc)
    const now = [`${other} ${RAIDEN}`, `${third} ${HU_TAO}`].sort()
    expect(placesIn()).toEqual([...before, ...now].sort())
    drive.now += 31 * DAY
    await settle(pc)
    await on(pc, (db) => find(db, third, 500))
    await settle(pc)
    expect(placesIn()).toEqual(now)
  })

  it('comes back with its team from an earlier version of the database', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100, 'kqm'))
    await settle(pc, phone)
    const [version] = await pc.env.drive.versions()
    await on(pc, (db) => db.teams.remove(team))
    await settle(pc, phone)
    expect(await stored(phone)).toEqual([])
    drive.now += MINUTE
    await phone.use(({ env }) => restore(env, version))
    await settle(phone, pc)
    expect(await found(pc, team, 'kqm')).toBe(100)
    expect(await found(phone, team, 'kqm')).toBe(100)
  })
})

describe('a team with other characters', () => {
  it('has no result of the ones before, and gets those of its own', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await on(phone, (db) => {
      setMembers(db, team, RAIDEN)
      find(db, team, 200)
    })
    await settle(phone, pc)
    expect(await found(pc, team)).toBe(200)
  })

  it('does not lose its result to one for others', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    // (found and changed back before a round saw either)
    await on(pc, (db) => {
      const before = [...db.teams.get(team)!.loadoutData]
      setMembers(db, team, RAIDEN)
      find(db, team, 200)
      db.teams.set(team, { loadoutData: before })
    })
    await settle(pc, phone)
    expect(await found(pc, team)).toBe(200)
    expect(await found(phone, team)).toBe(100)
  })

  it('has a member on a theorycraft build left out of a Team optimize result', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => {
      const buildTcId = db.buildTcs.new(initCharTC('Xingqiu', 'DullBlade'))
      db.teams.set(team, (value) => {
        value.loadoutData[1] = {
          ...value.loadoutData[1]!,
          buildType: 'tc',
          buildTcId,
        }
        return value
      })
      find(db, team, 100)
      find(db, team, 200, 'kqm')
    })
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(100)
    expect(await found(phone, team, 'kqm')).toBe(200)
  })
})

describe('the player', () => {
  it('is not interrupted by what another device found', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    await on(pc, (db) => find(db, team, 100))
    await pc.sync()
    phone.isFree = false
    await phone.sync()
    expect(phone.left).toEqual({ hasMore: false, isWaiting: true })
    expect(await found(phone, team)).toBeUndefined()
    // (read once, whenever it can be taken in)
    phone.isFree = true
    drive.requests = []
    await phone.sync()
    expect(drive.requests).toEqual(['versions'])
    expect(await found(phone, team)).toBe(100)
  })

  it('keeps what a run found here while one was read', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    await on(pc, (db) => find(db, team, 100))
    await pc.sync()
    phone.isFree = false
    await phone.sync()
    phone.isFree = true
    await on(phone, (db) => find(db, team, 200))
    await settle(phone, pc)
    expect(await found(phone, team)).toBe(200)
    expect(await found(pc, team)).toBe(200)
  })
})

describe('two databases', () => {
  it('have their own results', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await pc.switchTo(2)
    const other = await newTeam(pc)
    await on(pc, (db) => find(db, other, 200))
    await settle(pc)
    await settle(phone)
    expect((await stored(phone)).map((run) => run.team)).toEqual([team])
    await phone.switchTo(2)
    await settle(phone)
    expect(await found(phone, other)).toBe(200)
    expect((await stored(phone)).map((run) => run.team)).toEqual([other])
  })

  it('keep them with "keep both"', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100, 'kqm'))
    await settle(pc)
    const own = await newTeam(phone, RAIDEN)
    await on(phone, (db) => find(db, own, 200, 'kqm'))
    await phone.sync()
    expect(await found(phone, own, 'kqm')).toBe(200)
    expect(drive.runs.map((run) => run.team)).toEqual([team])
    await phone.sync({ 1: 'both' })
    await settle(phone)
    expect(await found(phone, team, 'kqm')).toBe(100)
    expect((await stored(phone)).map((run) => run.team)).toEqual([team])
    const slot = SLOTS[1]
    await phone.switchTo(slot)
    await settle(phone)
    expect(await found(phone, own, 'kqm')).toBe(200)
    await pc.switchTo(slot)
    await settle(pc)
    expect(await found(pc, own, 'kqm')).toBe(200)
  })

  it.each([
    1, 2,
  ] as const)('leave none of the one that gives way to Drive’s, which has them again as it is restored (slot %i)', async (slot) => {
    if (slot === 2) for (const device of [pc, phone]) await device.switchTo(2)
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc)
    const own = await newTeam(phone, RAIDEN)
    await on(phone, (db) => {
      find(db, own, 200)
      find(db, own, 300, 'kqm')
    })
    // (it may be another one than the one in use)
    if (slot === 2) await phone.switchTo(1)
    await phone.sync({ [slot]: 'drive' })
    await settle(phone)
    await phone.switchTo(slot)
    await settle(phone)
    expect((await stored(phone)).map((run) => run.team)).toEqual([team])
    await settle(pc)
    expect((await stored(pc)).map((run) => run.team)).toEqual([team])
    const [aside] = (await pc.env.drive.versions()).filter((v) => v.isAside)
    await phone.use(({ env }) => restore(env, aside))
    await settle(phone, pc)
    for (const device of [pc, phone]) {
      expect(await found(device, own)).toBe(200)
      expect(await found(device, own, 'kqm')).toBe(300)
    }
  })
})

describe('the beta site', () => {
  beforeEach(() => {
    pc.site = '2.3.0'
  })
  const ofSites = () => drive.runs.map(({ site }) => site).sort()

  it('has what the released one found, and keeps its own to itself', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    phone.site = '2.3.0+beta'
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(100)
    await on(phone, (db) => find(db, team, 200))
    await settle(phone, pc)
    expect(await found(pc, team)).toBe(100)
    expect(ofSites()).toEqual(['2.3.0', '2.3.0+beta'])
    await on(pc, (db) => find(db, team, 300))
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(300)
    expect(ofSites()).toEqual(['2.3.0'])
  })

  it('has one of a newer version of the site once it is that new', async () => {
    const team = await newTeam(pc)
    phone.site = '2.2.0'
    await settle(pc, phone)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    expect(await found(phone, team)).toBeUndefined()
    phone.site = '2.3.0'
    await settle(phone)
    expect(await found(phone, team)).toBe(100)
  })
})

describe('what can go wrong', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('goes on after a round that broke off anywhere', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    for (const [i, device] of [pc, phone, pc, phone, pc, phone].entries()) {
      const other = device === pc ? phone : pc
      await on(device, (db) => {
        find(db, team, i + 1)
        find(db, team, i + 1, 'kqm')
      })
      for (let step = 0; step < 6; step++) {
        device.closesAfter = step
        await device.sync().catch(() => undefined)
        device.closesAfter = step
        await other.sync().catch(() => undefined)
      }
      for (const each of [pc, phone])
        each.closesAfter = Number.POSITIVE_INFINITY
      await settle(device, other)
      for (const each of [pc, phone])
        for (const kind of ['teamOpt', 'kqm'] as const)
          expect(await found(each, team, kind)).toBe(i + 1)
      expect(drive.runs).toHaveLength(2)
    }
  })

  it('saves one again that got lost on the way back, and keeps it once', async () => {
    const team = await newTeam(pc)
    await settle(pc)
    await on(pc, (db) => find(db, team, 100))
    drive.failAfter = 0
    await expect(pc.sync()).rejects.toThrow(DriveError)
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(100)
    expect(drive.runs).toHaveLength(1)
  })

  it('does not save one twice that Drive lists late', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    drive.listedAfter = 5 * MINUTE
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    expect(drive.runs).toHaveLength(1)
    expect(await found(phone, team)).toBeUndefined()
    drive.now += 6 * MINUTE
    await settle(pc, phone)
    expect(drive.runs).toHaveLength(1)
    expect(await found(phone, team)).toBe(100)
  })

  it('saves one again that Drive does not list for long, and keeps it once', async () => {
    const team = await newTeam(pc)
    await settle(pc)
    drive.listedAfter = 5 * MINUTE
    await on(pc, (db) => find(db, team, 100))
    await settle(pc)
    drive.now += 2 * MINUTE
    await settle(pc)
    expect(drive.runs).toHaveLength(2)
    drive.now += 6 * MINUTE
    await settle(pc, phone)
    expect(drive.runs).toHaveLength(1)
    expect(await found(phone, team)).toBe(100)
  })

  it('is saved again after the copy in Drive was deleted', async () => {
    const team = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    drive.files.clear()
    expect((await pc.sync()).get(1)).toBe('gone')
    expect(drive.runs).toEqual([])
    pc.startAnew()
    await settle(pc)
    expect(drive.runs).toHaveLength(1)
  })

  it('is not removed from Drive for one that is gone itself', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    for (const [i, device] of [pc, phone, pc, phone].entries()) {
      const other = device === pc ? phone : pc
      await on(device, (db) => find(db, team, i))
      await device.sync()
      await other.sync()
      const [saved] = drive.runs
      drive.files.delete(saved.file)
      await other.sync()
      expect(drive.runs).toHaveLength(1)
      for (const each of [device, other, device]) await each.sync()
      expect(drive.runs).toHaveLength(1)
    }
  })

  it('leaves one alone that can not be read, and goes on with the others', async () => {
    const team = await newTeam(pc)
    const other = await newTeam(pc)
    await on(pc, (db) => {
      find(db, team, 100)
      find(db, other, 200)
    })
    await settle(pc)
    const [broken] = drive.runs.filter((run) => run.team === team)
    drive.files.get(broken.file)!.content = new ArrayBuffer(3)
    await phone.sync()
    expect(await found(phone, other)).toBe(200)
    expect(await found(phone, team)).toBeUndefined()
    drive.requests = []
    await phone.sync()
    expect(drive.requests).toEqual(['versions'])
    await on(pc, (db) => find(db, team, 300))
    await settle(pc, phone)
    expect(await found(phone, team)).toBe(300)
  })

  it('goes on without one that Drive does not find, and asks for it again', async () => {
    const team = await newTeam(pc)
    const other = await newTeam(pc)
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await on(pc, (db) => {
      find(db, team, 150)
      find(db, other, 200)
    })
    await settle(pc)
    // (another device just replaced it, or Drive is late with it)
    const { file } = drive.runs.find((run) => run.team === team)!
    const { files } = drive
    const get = files.get.bind(files)
    vi.spyOn(files, 'get').mockImplementation((id) =>
      id === file ? undefined : get(id)
    )
    await phone.sync()
    expect(await found(phone, team)).toBe(100)
    expect(await found(phone, other)).toBe(200)
    vi.restoreAllMocks()
    await phone.sync()
    expect(await found(phone, team)).toBe(150)
  })

  it('has the later one win where a clock is wrong', async () => {
    const team = await newTeam(pc)
    await settle(pc, phone)
    pc.clockOffset = 2 * DAY
    await on(pc, (db) => find(db, team, 100))
    await settle(pc, phone)
    await on(phone, (db) => find(db, team, 200))
    await settle(phone, pc)
    expect(await found(phone, team)).toBe(200)
    expect(await found(pc, team)).toBe(200)
  })
})

describe('many results', () => {
  it('has as many in Drive as the site keeps, the newest ones', async () => {
    const teams = await on(pc, (db) =>
      Array.from({ length: 104 }, () => teamOf(db, HU_TAO))
    )
    await settle(pc)
    await on(pc, (db) => {
      for (const [i, team] of teams.entries()) {
        drive.now += MINUTE
        vi.setSystemTime(drive.now)
        find(db, team, i)
      }
    })
    await settle(pc, phone)
    const kept = teams.slice(-100).sort()
    expect(drive.runs.map((run) => run.team).sort()).toEqual(kept)
    expect((await stored(phone)).map((run) => run.team).sort()).toEqual(kept)
    // (one that is back among the newest)
    await on(pc, (db) => find(db, teams[0], 1000))
    await settle(pc, phone)
    expect(drive.runs).toHaveLength(100)
    expect(await found(phone, teams[0])).toBe(1000)
    expect(await found(phone, teams[4])).toBe(4)
  })

  it('leaves what takes long to the next round', async () => {
    const teams: string[] = []
    for (let i = 0; i < 12; i++) teams.push(await newTeam(pc))
    await settle(pc, phone)
    await on(pc, (db) => {
      for (const [i, team] of teams.entries()) find(db, team, i)
    })
    savesTake(3000)
    await pc.sync()
    expect(pc.left).toEqual({ hasMore: true, isWaiting: false })
    const { length } = drive.runs
    expect(length).toBeGreaterThan(0)
    expect(length).toBeLessThan(12)
    vi.restoreAllMocks()
    await settle(pc, phone)
    expect(await stored(phone)).toHaveLength(12)
  })

  it('are fewer each time where a round has no time left for them: a slow device', async () => {
    let now = 0
    const inTime = timed({ now: () => now } as Env)
    now = 60_000
    const act = vi.fn(async () => undefined)
    expect(await inTime([1, 2, 3, 4, 5, 6], act)).toBe(false)
    expect(act).toHaveBeenCalledTimes(4)
    expect(await inTime([5, 6], act)).toBe(true)
  })

  it('are all saved of a database that gives way to Drive’s, however long that takes', async () => {
    await newTeam(pc)
    await settle(pc)
    for (let i = 0; i < 12; i++) {
      const team = await newTeam(phone, RAIDEN)
      await on(phone, (db) => find(db, team, i))
    }
    savesTake(3000)
    await phone.sync({ 1: 'drive' })
    expect(drive.runs).toHaveLength(12)
  })
})

it('notes nothing of teams that are gone', async () => {
  const team = await newTeam(pc)
  await on(pc, (db) => find(db, team, 100))
  await settle(pc)
  const seen = () =>
    pc.use(({ env }) =>
      Object.keys(fieldsIn(env.device.stored('driveSyncRuns_1')))
    )
  expect(await seen()).toEqual([`teamOpt ${team} HuTao,Xingqiu`])
  await on(pc, (db) => db.teams.remove(team))
  await settle(pc)
  expect(await seen()).toEqual([])
})
