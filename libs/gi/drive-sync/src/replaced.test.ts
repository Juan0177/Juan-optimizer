import type { IArtifact } from '@genshin-optimizer/gi/good'
import { pack, unpack } from './pack'
import { restore } from './sync'
import { FakeDevice, FakeDrive } from './testKit'
import { headsOf, SLOTS, type Slot, type Version, versionsIn } from './versions'

/*
 * What a sync takes away: a change that gives way to a newer one, another database in the place of
 * this one. It is kept, and never happens unasked where two devices began with their own.
 */

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const artifact = (level: number, setKey: IArtifact['setKey']): IArtifact => ({
  setKey,
  rarity: 5,
  level,
  slotKey: 'flower',
  mainStatKey: 'hp',
  substats: [],
  location: '',
  lock: false,
})

let drive: FakeDrive
let pc: FakeDevice
let phone: FakeDevice
let tablet: FakeDevice
beforeEach(() => {
  drive = new FakeDrive()
  pc = new FakeDevice('PC', drive)
  phone = new FakeDevice('Phone', drive)
  tablet = new FakeDevice('Tablet', drive)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(drive.now)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const wait = (ms: number) => {
  drive.now += ms
  vi.setSystemTime(drive.now)
}
const on = <T>(device: FakeDevice, act: (db: FakeDevice['db']) => T) => {
  wait(MINUTE)
  return device.use(({ db }) => act(db))
}
const addArtifact = (device: FakeDevice, level = 0) =>
  on(device, (db) => db.arts.new(artifact(level, 'GladiatorsFinale')))
/** Puts a database with the usual ids in the place of what is there */
const putDatabase = (
  device: FakeDevice,
  setKey: IArtifact['setKey'],
  count = 8
) =>
  on(device, (db) => {
    for (const id of db.arts.keys) db.storage.remove(id)
    for (let i = 0; i < count; i++)
      db.storage.setString(`artifact_${i}`, JSON.stringify(artifact(i, setKey)))
    db.dbMeta.set({ lastEdit: Date.now() })
  })
const dataOf = async (device: FakeDevice, slot?: Slot) => {
  const texts = await device.entries(slot)
  texts.delete('dbMeta')
  return Object.fromEntries(texts)
}
/** The set that all of a database's artifacts are of */
const setIn = async (device: FakeDevice, slot?: Slot) => {
  const sets = Object.entries(await dataOf(device, slot))
    .filter(([key]) => key.startsWith('artifact_'))
    .map(([, text]) => JSON.parse(text).setKey)
  return [...new Set(sets)]
}
const versions = () => versionsIn([...drive.files.values()])
const contentOf = ({ file }: Version) => unpack(drive.files.get(file)!.content)
async function settle(...devices: FakeDevice[]) {
  for (let i = 0; i < 6; i++) {
    let isQuiet = true
    for (const device of devices)
      for (const result of (await device.sync()).values())
        if (result !== 'same') isQuiet = false
    if (isQuiet) return
  }
  throw new Error('The devices do not come to rest')
}

describe('a change that gives way to a newer one', () => {
  it('is told and kept for a while, once', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { level: 4 }))
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    await pc.sync()
    expect((await phone.sync()).get(1)).toEqual({
      from: 'PC',
      isMuchGone: false,
      isReplaced: true,
    })
    await settle(phone, pc)
    for (const device of [pc, phone])
      expect(JSON.parse((await dataOf(device))[id]).level).toBe(8)
    const asides = versions().filter(({ isAside }) => isAside)
    expect(asides).toHaveLength(1)
    expect(asides[0]).toMatchObject({ device: 'Phone', replaces: 'some' })
    expect(JSON.parse((await contentOf(asides[0])).get(id)!).level).toBe(4)
  })

  it('is no news where both changed something else', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { lock: true }))
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    await pc.sync()
    expect((await phone.sync()).get(1)).toMatchObject({ isReplaced: false })
    expect(versions().some(({ isAside }) => isAside)).toBe(false)
  })

  it('stays in the version it was saved with, for 30 days', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { level: 4 }))
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    // (both save theirs at the same moment)
    drive.meanwhile = async () => void (await phone.sync())
    await pc.sync()
    const other = versions().find((v) => v.device === 'Phone')!
    await settle(pc, phone)
    const [head] = headsOf(versions(), 1)
    expect(head.replaces).toBe('some')
    for (let day = 0; day < 29; day++) {
      wait(DAY)
      await addArtifact(pc)
      await pc.sync()
    }
    const isKept = () => versions().some((v) => v.id === other.id)
    expect(isKept()).toBe(true)
    wait(3 * DAY)
    for (let i = 0; i < 3; i++) {
      await addArtifact(pc)
      await pc.sync()
    }
    expect(isKept()).toBe(false)
  })

  it('is told once it is taken in, when the player was busy till then', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { level: 4 }))
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    await pc.sync()
    phone.isFree = false
    expect((await phone.sync()).get(1)).toBe('waiting')
    phone.reload()
    expect((await phone.sync()).get(1)).toBe('waiting')
    phone.isFree = true
    expect((await phone.sync()).get(1)).toEqual({
      from: 'PC',
      isMuchGone: false,
      isReplaced: true,
    })
    expect(versions().filter(({ isAside }) => isAside)).toHaveLength(1)
  })

  it('is kept from the day it is taken in, when that is long after', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { level: 4 }))
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    await pc.sync()
    phone.isFree = false
    await phone.sync()
    wait(40 * DAY)
    await addArtifact(pc)
    await pc.sync()
    phone.isFree = true
    await phone.sync()
    await addArtifact(pc)
    await pc.sync()
    const asides = versions().filter(({ isAside }) => isAside)
    expect(asides).toHaveLength(1)
    expect(JSON.parse((await contentOf(asides[0])).get(id)!).level).toBe(4)
  })

  it('is kept where a device changes it again after it lost its last changes', async () => {
    const id = await addArtifact(pc)
    await pc.sync()
    const goOff = await pc.beforeGoingOff()
    await on(pc, (db) => db.arts.set(id, { level: 4 }))
    await pc.sync()
    const [before] = headsOf(versions(), 1)
    goOff()
    await on(pc, (db) => db.arts.set(id, { level: 8 }))
    await pc.sync()
    for (let day = 0; day < 29; day++) {
      wait(DAY)
      await addArtifact(pc)
      await pc.sync()
    }
    expect(JSON.parse((await dataOf(pc))[id]).level).toBe(8)
    expect(versions().map((v) => v.id)).toContain(before.id)
  })

  it('pushes no whole database out, however many there are', async () => {
    await putDatabase(pc, 'GladiatorsFinale')
    await settle(pc, phone)
    const [before] = versions()
    await putDatabase(pc, 'WanderersTroupe')
    await settle(pc, phone)
    for (let i = 0; i < 40; i++) {
      await on(phone, (db) => db.arts.set('artifact_1', { level: 4 + (i % 8) }))
      await on(pc, (db) => db.arts.set('artifact_1', { level: 12 + (i % 8) }))
      await settle(pc, phone)
    }
    expect(versions().map(({ id }) => id)).toContain(before.id)
    expect(versions().length).toBeLessThan(80)
  })
})

describe('devices that each began with their own', () => {
  beforeEach(async () => {
    await putDatabase(phone, 'WanderersTroupe')
    await putDatabase(pc, 'GladiatorsFinale')
    // (they connect at the same moment: neither sees the other's)
    drive.meanwhile = async () => void (await phone.sync())
    await pc.sync()
    expect(headsOf(versions(), 1)).toHaveLength(2)
  })

  it('are asked, and nothing is mixed or saved before', async () => {
    for (const [device, other] of [
      [pc, phone],
      [phone, pc],
    ]) {
      const before = await dataOf(device)
      await on(device, (db) => db.arts.set('artifact_1', { lock: true }))
      expect((await device.sync()).get(1)).toMatchObject({
        question: {
          here: { counts: { artifacts: 8 } },
          drive: { device: other.name },
          free: SLOTS.slice(1),
        },
      })
      expect(Object.keys(await dataOf(device))).toEqual(Object.keys(before))
    }
    expect(await setIn(pc)).toEqual(['GladiatorsFinale'])
    expect(await setIn(phone)).toEqual(['WanderersTroupe'])
    expect(versions()).toHaveLength(2)
  })

  it.each([
    'drive',
    'device',
  ] as const)('have the one picked on both after one of them answers: %s', async (choice) => {
    await phone.sync({ 1: choice })
    await settle(pc, phone)
    const set = choice === 'drive' ? 'GladiatorsFinale' : 'WanderersTroupe'
    for (const device of [pc, phone]) expect(await setIn(device)).toEqual([set])
    // (the other one can be had again)
    for (const version of versions()) {
      const text = (await contentOf(version)).get('artifact_1')!
      if (JSON.parse(text).setKey === set) continue
      await pc.use(({ env }) => restore(env, version))
      break
    }
    await settle(pc, phone)
    for (const device of [pc, phone]) {
      const sets = await setIn(device)
      expect(sets).toHaveLength(1)
      expect(sets).not.toEqual([set])
    }
  })

  it('keep what gives way from the day it does, when that is long after the answer', async () => {
    // (the player goes on with something else right after it)
    drive.meanwhile = async () => {
      phone.isFree = false
    }
    expect((await phone.sync({ 1: 'drive' })).get(1)).toBe('waiting')
    expect(await setIn(phone)).toEqual(['WanderersTroupe'])
    wait(40 * DAY)
    phone.isFree = true
    await phone.sync()
    expect(await setIn(phone)).toEqual(['GladiatorsFinale'])
    await addArtifact(pc)
    await settle(pc, phone)
    const sets: string[] = []
    for (const version of versions())
      if (version.isAside)
        for (const [key, text] of await contentOf(version))
          if (key === 'artifact_1') sets.push(JSON.parse(text).setKey)
    expect(sets).toEqual(['WanderersTroupe'])
  })

  it('have both, in two databases', async () => {
    await phone.sync({ 1: 'both' })
    await settle(pc, phone)
    for (const device of [pc, phone]) {
      expect(await setIn(device, 1)).toEqual(['GladiatorsFinale'])
      expect(await setIn(device, 2)).toEqual(['WanderersTroupe'])
    }
  })

  it('come to rest when both are answered at the same moment', async () => {
    drive.meanwhile = async () => void (await phone.sync({ 1: 'device' }))
    await pc.sync({ 1: 'device' })
    await settle(pc, phone)
    expect(await dataOf(pc)).toEqual(await dataOf(phone))
    expect(await setIn(pc)).toHaveLength(1)
    const sets = new Set<string>()
    for (const version of versions()) {
      const text = (await contentOf(version)).get('artifact_1')!
      sets.add(JSON.parse(text).setKey)
    }
    expect([...sets].sort()).toEqual(['GladiatorsFinale', 'WanderersTroupe'])
  })

  it('leave a new device one of them, and the question', async () => {
    await tablet.sync()
    expect(await setIn(tablet)).toHaveLength(1)
    expect((await tablet.sync()).get(1)).toHaveProperty('question')
    await phone.sync({ 1: 'device' })
    await settle(tablet, pc, phone)
    for (const device of [pc, phone, tablet])
      expect(await setIn(device)).toEqual(['WanderersTroupe'])
  })
})

describe('another database in the place of the one synced', () => {
  beforeEach(async () => {
    await putDatabase(pc, 'GladiatorsFinale')
    await settle(pc, phone)
  })

  it('takes its place everywhere, and the player hears of it', async () => {
    await putDatabase(pc, 'WanderersTroupe')
    await pc.sync()
    expect((await phone.sync()).get(1)).toEqual({
      from: 'PC',
      isMuchGone: true,
      isReplaced: false,
    })
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    expect(headsOf(versions(), 1)[0].replaces).toBe('most')
  })

  it('is not mixed with what was changed in the old one', async () => {
    await on(phone, (db) => db.arts.set('artifact_3', { lock: true }))
    await putDatabase(pc, 'WanderersTroupe')
    await on(phone, (db) => db.arts.set('artifact_4', { lock: true }))
    await pc.sync()
    expect((await phone.sync()).get(1)).toEqual({
      from: 'PC',
      isMuchGone: true,
      isReplaced: true,
    })
    await settle(phone, pc)
    for (const device of [pc, phone])
      expect(await setIn(device)).toEqual(['WanderersTroupe'])
    const [aside] = versions().filter(({ isAside }) => isAside)
    const texts = await contentOf(aside)
    for (const id of ['artifact_3', 'artifact_4'])
      expect(JSON.parse(texts.get(id)!)).toMatchObject({
        setKey: 'GladiatorsFinale',
        lock: true,
      })
  })

  it('leaves a copy when a device has the last one of the old', async () => {
    await putDatabase(pc, 'WanderersTroupe')
    await pc.sync()
    for (let day = 0; day < 45; day += 5) {
      wait(5 * DAY)
      await addArtifact(pc)
      await pc.sync()
    }
    const setsKept = async () => {
      const sets = new Set<string>()
      for (const version of versions())
        for (const [key, text] of await contentOf(version))
          if (key === 'artifact_1') sets.add(JSON.parse(text).setKey)
      return [...sets]
    }
    expect(await setsKept()).toEqual(['WanderersTroupe'])
    expect((await phone.sync()).get(1)).toMatchObject({ isMuchGone: true })
    expect((await setsKept()).sort()).toEqual([
      'GladiatorsFinale',
      'WanderersTroupe',
    ])
  })
})

it('goes on with the other databases when one can not be read', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  await addArtifact(pc)
  await pc.switchTo(2)
  await addArtifact(pc)
  await pc.sync()
  const broken = versions().find(({ slot }) => slot === 1)!
  const file = drive.files.get(broken.file)!
  const whole = file.content
  file.content = new ArrayBuffer(whole.byteLength)
  const results = await phone.sync()
  expect(results.get(1)).toBe('failed')
  expect(results.get(2)).toMatchObject({ from: 'PC' })
  expect(errors).toHaveBeenCalled()
  file.content = whole
  await settle(pc, phone)
  for (const slot of [1, 2] as const)
    expect(await dataOf(phone, slot)).toEqual(await dataOf(pc, slot))
})

it('leaves a file alone that did not arrive whole', async () => {
  await addArtifact(pc)
  await pc.sync()
  for (const file of drive.files.values()) file.size = '7'
  expect(versions()).toEqual([])
  expect((await phone.sync()).get(1)).toBe('same')
})

describe('another version of the site', () => {
  let known: string
  let unknown: string
  const artifactsOf = async (device: FakeDevice) =>
    Object.keys(await dataOf(device)).filter((key) => /^artifact_/.test(key))
  beforeEach(async () => {
    known = await addArtifact(pc)
    unknown = await addArtifact(pc, 4)
  })

  it('takes in what it reads now and the one before did not', async () => {
    phone.site = '2.1.0'
    phone.unknown = new RegExp(unknown)
    await settle(pc, phone)
    expect(await artifactsOf(phone)).toEqual([known])
    phone.site = '2.2.0'
    phone.unknown = undefined
    phone.reload()
    drive.requests = []
    // (no other device did anything: it is no news)
    expect((await phone.sync()).get(1)).toEqual({
      from: '',
      isMuchGone: false,
      isReplaced: false,
    })
    expect(drive.requests).toEqual(['versions'])
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    expect((await phone.sync()).get(1)).toBe('same')
  })

  it('takes what an older one can not read for no deletion', async () => {
    await settle(pc, phone)
    phone.site = '2.0.0'
    phone.unknown = new RegExp(unknown)
    phone.reload()
    const later = await addArtifact(phone)
    await settle(phone, pc)
    expect((await artifactsOf(phone)).sort()).toEqual([known, later].sort())
    expect((await artifactsOf(pc)).sort()).toEqual(
      [known, unknown, later].sort()
    )
  })

  it('has nothing to save when all that differs is how it reads them', async () => {
    await settle(pc, phone)
    for (const site of ['2.0.0', '2.2.0', '2.2.0+beta', '2.1.0']) {
      phone.site = site
      phone.unknown = site === '2.2.0+beta' ? undefined : new RegExp(unknown)
      phone.reload()
      await settle(phone, pc)
    }
    expect(versions()).toHaveLength(1)
    expect(await artifactsOf(pc)).toHaveLength(2)
  })
})

it('keeps what a database of an older format has and this site can not read', async () => {
  await on(pc, (db) => db.chars.getWithInitWeapon('Amber'))
  await pc.sync()
  for (const [key, file] of drive.files) {
    const texts = new Map(await unpack(file.content))
    texts.set('char_Newcomer', '{"key":"Newcomer","level":90}')
    const content = await pack(texts)
    const size = String(content.byteLength)
    drive.files.set(key, {
      ...file,
      content,
      size,
      appProperties: { ...file.appProperties, size, db: '25', site: '9.0.0' },
    })
  }
  await phone.sync()
  await addArtifact(phone)
  await phone.sync()
  const [head] = headsOf(versions(), 1)
  expect(head.dbVersion).toBeGreaterThan(25)
  expect((await contentOf(head)).has('char_Newcomer')).toBe(true)
})
