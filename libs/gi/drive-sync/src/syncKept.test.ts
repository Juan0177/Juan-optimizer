import type { IArtifact } from '@genshin-optimizer/gi/good'
import { unpack } from './pack'
import { type Choice, restore } from './sync'
import { FakeDevice, FakeDrive, randomOf, seedsOf } from './testKit'
import {
  allIn,
  headsOf,
  isAmong,
  SLOTS,
  type Slot,
  type Version,
  versionsIn,
} from './versions'

/**
 * Devices that each began with a database of their own, all with the same ids for different things.
 * They change them, put another one in their place, go back to earlier versions, answer the questions
 * any way, close in the middle of a round, and go off before their last changes are on the disk. Each
 * change can be told by its text: it is there in the end, or was put aside by a later one made with it
 * in sight, or is in a version that Drive keeps for 30 days
 */
const STEPS = 70
const DAY = 86_400_000
const KEPT = 30 * DAY
const SETS: IArtifact['setKey'][] = [
  'GladiatorsFinale',
  'WanderersTroupe',
  'NoblesseOblige',
  'BloodstainedChivalry',
  'MaidenBeloved',
  'ViridescentVenerer',
  'ArchaicPetra',
  'RetracingBolide',
  'Thundersoother',
  'Lavawalker',
]
const CHOICES: Choice[] = ['both', 'drive', 'device']
/** Artifacts that a database keeps, of the six it comes with */
const LEFT = 4

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

interface Change {
  /** Which part of an entry it is */
  field: string
  /** Something else was put there by someone who saw it */
  isOver: boolean
  /**
   * When it was last in a latest version in Drive, and none had something else in its place; on a
   * device, as long as it was in none
   */
  seenAt: number
  isSaved: boolean
  /** The database that an artifact came with */
  origin?: number
}

it.each(
  seedsOf(24)
)('has each change in the end, or keeps it for a while (%i)', async (seed) => {
  const random = randomOf(seed + 5000)
  const below = (n: number) => Math.floor(random() * n)
  const oneOf = <T>(list: readonly T[]): T | undefined =>
    list[below(list.length)]
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((values) => {
    ;(values as unknown as Uint32Array).fill(below(2 ** 32))
    return values
  })
  const drive = new FakeDrive()
  vi.setSystemTime(drive.now)
  const devices = ['PC', 'Phone', 'Tablet'].map(
    (name) => new FakeDevice(name, drive)
  )
  for (const device of devices)
    if (random() < 0.2) device.clockOffset = below(4 * DAY) - 2 * DAY
  for (const device of devices) device.isNarrow = random() < 0.3
  const isClockRight = devices.every(({ clockOffset }) => !clockOffset)
  // (each of these in some of the runs)
  const [isLong, goesBack, goesOff, hasEmpty, isMixed] = Array.from(
    { length: 5 },
    () => random() < 0.3
  )
  // (the released site, which does not know all that the beta has)
  if (isMixed) {
    devices[2].site = '2.1.0'
    devices[2].unknown = /^artifact_5$/
  }
  const isKnownToAll = (key: string) =>
    !devices.some(({ unknown }) => unknown?.test(key))

  const changes = new Map<string, Change>()
  let count = 0
  const noted = (
    token: string,
    field: string,
    before = '',
    origin?: number
  ) => {
    for (const [other, change] of changes)
      if (change.field === field && before.includes(other)) {
        change.isOver = true
        origin = change.origin
      }
    changes.set(token, {
      field,
      isOver: false,
      seenAt: drive.now,
      isSaved: false,
      origin,
    })
  }
  const isGone = (before = '') => {
    for (const [token, change] of changes)
      if (before.includes(token)) change.isOver = true
  }
  /** Substats that no other artifact has */
  const newSubstats = (): [IArtifact['substats'], string] => {
    const n = count++
    const substats: IArtifact['substats'] = [
      { key: 'eleMas', value: 20 + (n % 70) },
      { key: 'def', value: 30 + Math.floor(n / 70) },
    ]
    return [substats, JSON.stringify(substats).slice(1, -1)]
  }
  const newName = () => `Name ${count++}.`

  /** Puts a database in the place of the one there: its ids are the same, what they are of is not */
  let databases = 0
  const clear = ({ db }: FakeDevice) => {
    isGone([...db.storage.entries].flat().join('\n'))
    for (const manager of db.dataManagers)
      for (const id of [...(manager.keys as string[])])
        db.storage.remove(manager.toStorageKey(id as never))
    db.dbMeta.set({ lastEdit: Date.now() })
  }
  const replace = (device: FakeDevice) => {
    const { db } = device
    databases++
    clear(device)
    for (let i = 0; i < 6; i++) {
      if (device.unknown?.test(`artifact_${i}`)) continue
      const slotKey = databases > SETS.length ? 'plume' : 'flower'
      const [substats, token] = newSubstats()
      noted(token, 'substats', '', databases)
      const artifact: IArtifact = {
        setKey: SETS[(databases + i) % SETS.length],
        rarity: 5,
        level: 0,
        slotKey,
        mainStatKey: slotKey === 'flower' ? 'hp' : 'atk',
        substats,
        location: '',
        lock: false,
      }
      db.storage.setString(`artifact_${i}`, JSON.stringify(artifact))
    }
  }

  const acts: ((device: FakeDevice) => void)[] = [
    ({ db }) => {
      const id = oneOf(db.arts.keys)
      const before = id && db.storage.getString(id)
      if (!id || !before) return
      const [substats, token] = newSubstats()
      if (db.arts.set(id, { substats })) noted(token, 'substats', before)
    },
    ({ db }) => {
      const id = oneOf(db.arts.keys)
      // (two databases with hardly an id in common can not be told apart)
      if (!id || below(3) || db.arts.keys.length <= LEFT) return
      isGone(db.storage.getString(id))
      db.arts.remove(id)
    },
    ({ db }) => {
      const id = oneOf(db.arts.keys)
      if (id) db.arts.set(id, { location: 'Amber' })
    },
    ({ db }) => {
      const { key } = db.chars.getWithInitWeapon('Amber')
      const teamCharId = db.teamChars.new(key)
      const name = newName()
      const id = db.teams.new({ name })
      db.teams.set(id, (team) => {
        team.loadoutData[0] = { teamCharId } as never
        return team
      })
      noted(name, 'team')
    },
    ({ db }) => {
      const id = oneOf(db.teams.keys)
      const before = id && db.storage.getString(id)
      const name = newName()
      if (id && db.teams.set(id, { name })) noted(name, 'team', before)
    },
    ({ db }) => {
      const id = oneOf(db.teams.keys)
      const before = id && db.storage.getString(id)
      const description = newName()
      if (id && db.teams.set(id, { description }))
        noted(description, 'notes', before)
    },
    ({ db }) => {
      const id = oneOf(db.teamChars.keys)
      const before = id && db.storage.getString(id)
      const name = newName()
      if (id && db.teamChars.set(id, { name })) noted(name, 'loadout', before)
    },
    ({ db }) => {
      const id = oneOf(db.teams.keys)
      if (!id || below(3)) return
      isGone(db.storage.getString(id))
      db.teams.remove(id)
    },
  ]

  const contents = new Map<string, string>()
  const contentOf = async (file: string) => {
    if (!contents.has(file)) {
      const texts = await unpack(drive.files.get(file)!.content)
      contents.set(file, [...texts.values()].join('\n'))
    }
    return contents.get(file)!
  }
  const versions = () => versionsIn([...drive.files.values()])
  /** All that is in the versions Drive has now */
  const textsIn = async () => {
    const all: string[] = []
    for (const { file } of versions()) all.push(await contentOf(file))
    return all.join('\n')
  }
  const textsOn = async (device: FakeDevice) => {
    const all: string[] = []
    for (const slot of SLOTS) all.push(...(await device.entries(slot)).values())
    return all.join('\n')
  }
  const see = async (device: FakeDevice) => {
    const here = await textsOn(device)
    await textsIn()
    const all = versions()
    const heads = SLOTS.flatMap((slot) => headsOf(all, slot))
    for (const [token, change] of changes) {
      if (change.isOver) continue
      const isIn = ({ file }: Version) => contents.get(file)!.includes(token)
      const isSaved = heads.some(isIn)
      const gaveUp = (head: Version) =>
        !isIn(head) &&
        all.some(
          (v) =>
            v.slot === head.slot &&
            !v.isAside &&
            isAmong(v, allIn(head)) &&
            isIn(v)
        )
      if (
        isSaved ? !heads.some(gaveUp) : !change.isSaved && here.includes(token)
      )
        change.seenAt = drive.now
      if (isSaved) change.isSaved = true
    }
  }
  const answers = () =>
    Object.fromEntries(SLOTS.map((slot) => [slot, oneOf(CHOICES)]))
  const check = async (when: string) => {
    const all: string[] = [await textsIn()]
    for (const device of devices) all.push(await textsOn(device))
    const texts = all.join('\n')
    for (const [token, { isOver, seenAt }] of changes)
      if (!isOver && drive.now - seenAt < KEPT && !texts.includes(token))
        throw new Error(`${token} is lost ${when}`)
  }

  /** What a device had some time ago, for it to go off with */
  const earlier = new Map<
    FakeDevice,
    Awaited<ReturnType<FakeDevice['beforeGoingOff']>>
  >()

  for (const device of devices) {
    if (hasEmpty && random() < 0.4) continue
    await device.use(replace)
    drive.now += below(90_000)
    vi.setSystemTime(drive.now)
  }

  for (let step = 0; step < STEPS; step++) {
    drive.now +=
      random() < (isLong ? 0.2 : 0.05) ? below(12) * DAY : below(90_000)
    vi.setSystemTime(drive.now)
    const device = oneOf(devices)!
    const what = random()
    if (goesOff && isClockRight && random() < 0.08) {
      const goOff = earlier.get(device)
      earlier.delete(device)
      if (!goOff) earlier.set(device, await device.beforeGoingOff())
      else {
        await see(device)
        goOff(oneOf(['data', 'data', 'notes', 'both'] as const))
        // (what was on its way to the disk only is gone)
        const all = [await textsIn()]
        for (const each of devices) all.push(await textsOn(each))
        const texts = all.join('\n')
        for (const [token, change] of changes)
          if (!change.isSaved && !texts.includes(token)) change.isOver = true
      }
      // (it takes a while to start again: Drive lists all by then)
      drive.now += 180_000
      vi.setSystemTime(drive.now)
    }
    if (goesBack && random() < 0.04) {
      const version = oneOf(versions())
      await see(device)
      if (version) await device.use(({ env }) => restore(env, version))
    }
    if (what < 0.02)
      await device.use(hasEmpty && random() < 0.5 ? clear : replace)
    else if (what < 0.05) await device.switchTo(oneOf([1, 2, 3] as const)!)
    else if (what < 0.6) await device.use(oneOf(acts)!)
    else {
      const luck = random()
      device.isFree = random() > 0.2
      if (luck < 0.15) device.closesAfter = below(20)
      if (luck > 0.9) drive.failAfter = 0
      else if (luck > 0.8) drive.failIn = below(5)
      else if (luck > 0.6) {
        const other = oneOf(devices.filter((d) => d !== device))!
        drive.meanwhile = async () => {
          await see(other)
          await other
            .sync(random() < 0.3 ? answers() : {})
            .catch(() => undefined)
        }
      }
      if (random() < 0.15) drive.listedAfter = below(180_000)
      drive.savesTwice = random() < 0.1
      if (random() < 0.3) device.reload()
      await see(device)
      await device.sync(random() < 0.3 ? answers() : {}).catch(() => undefined)
      device.closesAfter = Number.POSITIVE_INFINITY
      drive.meanwhile = undefined
      drive.listedAfter = 0
      drive.savesTwice = false
      drive.failAfter = drive.failIn = Number.POSITIVE_INFINITY
      await check(`in step ${step}`)
    }
  }

  for (const device of devices) device.isFree = true
  drive.now += 180_000
  vi.setSystemTime(drive.now)
  for (const device of devices) await see(device)
  const settle = async () => {
    let rounds = 0
    for (let isQuiet = false; !isQuiet; rounds++) {
      expect(rounds).toBeLessThan(15)
      isQuiet = true
      for (const device of devices)
        for (const result of (await device.sync(answers())).values())
          if (result !== 'same') isQuiet = false
    }
    await check('in the end')
  }
  await settle()
  // (what each device put right for itself as it opened them is the same with the next change)
  for (const slot of SLOTS) {
    if (!headsOf(versions(), slot).length) continue
    await devices[0].switchTo(slot)
    await devices[0].use(({ db }) =>
      db.dbMeta.set({ name: `Name ${count++}.` })
    )
    await settle()
  }

  const dataOn = async (device: FakeDevice, slot: Slot) => {
    const { dbMeta, ...data } = Object.fromEntries(
      [...(await device.entries(slot))].filter(([key]) => isKnownToAll(key))
    )
    return { ...data, dbMeta: { ...JSON.parse(dbMeta ?? '{}'), lastEdit: 0 } }
  }
  for (const slot of SLOTS) {
    if (!headsOf(versions(), slot).length) continue
    const data = await dataOn(devices[0], slot)
    for (const device of devices.slice(1))
      expect(await dataOn(device, slot)).toEqual(data)
    // (one that has nothing left can't be told from another)
    if (hasEmpty) continue
    const texts = JSON.stringify(Object.values(data))
    const origins = new Set<number>()
    for (const [token, { origin }] of changes)
      if (origin && texts.includes(JSON.stringify(token).slice(1, -1)))
        origins.add(origin)
    expect([...origins].length).toBeLessThan(2)
  }
}, 60_000)
