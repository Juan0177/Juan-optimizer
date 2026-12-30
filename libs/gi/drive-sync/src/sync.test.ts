import type { IArtifact } from '@genshin-optimizer/gi/good'
import { pack, unpack } from './pack'
import { restore } from './sync'
import { FakeDevice, FakeDrive } from './testKit'
import { headsOf, SLOTS, type Slot, versionsIn } from './versions'

const artifact = (level = 0): IArtifact => ({
  setKey: 'GladiatorsFinale',
  rarity: 5,
  level,
  slotKey: 'flower',
  mainStatKey: 'hp',
  substats: [],
  location: '',
  lock: false,
})
const MINUTE = 60_000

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
afterEach(() => vi.useRealTimers())

/** Changes made on a device, a while after the last ones */
const on = <T>(device: FakeDevice, act: (db: FakeDevice['db']) => T) => {
  drive.now += MINUTE
  vi.setSystemTime(drive.now)
  return device.use(({ db }) => act(db))
}
const addArtifact = (device: FakeDevice, level?: number) =>
  on(device, (db) => db.arts.new(artifact(level)))
const dataOf = async (device: FakeDevice, slot?: Slot) => {
  const texts = await device.entries(slot)
  texts.delete('dbMeta')
  return Object.fromEntries(texts)
}
const versions = () => versionsIn([...drive.files.values()])
/** Rounds on all devices until none has anything to do */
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

describe('two devices', () => {
  it('has a new device get what the first one has', async () => {
    const id = await addArtifact(pc)
    expect((await pc.sync()).get(1)).toBe('sent')
    expect((await phone.sync()).get(1)).toMatchObject({
      from: 'Chrome on Windows',
    })
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    expect(await dataOf(phone)).toHaveProperty(id)
    expect((await pc.sync()).get(1)).toBe('same')
    expect(versions()).toHaveLength(1)
  })

  it('saves nothing for a database without anything', async () => {
    await on(pc, (db) => db.displayArtifact.set({ ascending: true }))
    await settle(pc)
    expect(versions()).toHaveLength(0)
  })

  it('puts together what both changed', async () => {
    const first = await addArtifact(pc)
    await settle(pc, phone)
    const here = await addArtifact(pc)
    const there = await addArtifact(phone)
    await on(phone, (db) => db.arts.set(first, { lock: true }))
    await settle(pc, phone)
    const data = await dataOf(pc)
    expect(Object.keys(data)).toEqual(expect.arrayContaining([here, there]))
    expect(JSON.parse(data[first]).lock).toBe(true)
    expect(await dataOf(phone)).toEqual(data)
  })

  it('puts together what both saved at the same moment', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    const here = await addArtifact(pc)
    const there = await addArtifact(phone)
    drive.meanwhile = async () => {
      await phone.sync()
    }
    await pc.sync()
    expect(headsOf(versions(), 1)).toHaveLength(2)
    await settle(pc, phone)
    expect(headsOf(versions(), 1)).toHaveLength(1)
    const data = await dataOf(pc)
    expect(Object.keys(data)).toEqual(expect.arrayContaining([here, there]))
    expect(await dataOf(phone)).toEqual(data)
  })

  it('takes a deletion along, but keeps what was changed since', async () => {
    const gone = await addArtifact(pc)
    const kept = await addArtifact(pc)
    await settle(pc, phone)
    await on(pc, (db) => {
      db.arts.remove(gone)
      db.arts.remove(kept)
    })
    await on(phone, (db) => db.arts.set(kept, { level: 4 }))
    await settle(pc, phone)
    for (const device of [pc, phone]) {
      const data = await dataOf(device)
      expect(data).not.toHaveProperty(gone)
      expect(data).toHaveProperty(kept)
    }
  })

  it('takes the newer change where both changed the same', async () => {
    const id = await addArtifact(pc)
    await settle(pc, phone)
    await on(phone, (db) => db.arts.set(id, { level: 8, lock: true }))
    await on(pc, (db) => db.arts.set(id, { level: 12 }))
    await settle(phone, pc)
    for (const device of [pc, phone]) {
      const { level, lock } = JSON.parse((await dataOf(device))[id])
      expect({ level, lock }).toEqual({ level: 12, lock: true })
    }
  })

  it('has one piece in each place when both put another one on', async () => {
    const ids = [
      await addArtifact(pc),
      await addArtifact(pc),
      await addArtifact(pc),
    ]
    await on(pc, (db) => db.arts.set(ids[0], { location: 'Amber' }))
    await settle(pc, phone)
    await on(pc, (db) => db.arts.set(ids[1], { location: 'Amber' }))
    await on(phone, (db) => db.arts.set(ids[2], { location: 'Amber' }))
    await settle(pc, phone)
    const data = await dataOf(pc)
    const locations = ids.map((id) => JSON.parse(data[id]).location)
    expect(locations).toEqual(['', '', 'Amber'])
    expect(await dataOf(phone)).toEqual(data)
    await phone.use(({ db }) =>
      expect(db.chars.get('Amber')?.equippedArtifacts.flower).toBe(ids[2])
    )
  })

  it('keeps a team changed on one and deleted on the other, with its loadouts', async () => {
    const team = await on(pc, (db) => {
      db.chars.getWithInitWeapon('Amber')
      const loadout = db.teamChars.new('Amber')
      const id = db.teams.new({ name: 'First' })
      db.teams.set(id, (team) => {
        team.loadoutData[0] = { teamCharId: loadout } as never
        return team
      })
      return id
    })
    await settle(pc, phone)
    const before = await dataOf(phone)
    await on(pc, (db) => {
      for (const id of db.teamChars.keys) db.teamChars.remove(id)
      db.teams.remove(team)
    })
    await on(phone, (db) => db.teams.set(team, { name: 'Renamed' }))
    await settle(pc, phone)
    const data = await dataOf(pc)
    expect(Object.keys(data).sort()).toEqual(Object.keys(before).sort())
    expect(JSON.parse(data[team]).name).toBe('Renamed')
    expect(JSON.parse(data[team]).loadoutData[0]?.teamCharId).toMatch(
      /^teamchar_/
    )
  })

  it('leaves each device its own filters and sorting, and shares the order of the teams', async () => {
    const team = await on(pc, (db) => {
      const id = db.teams.new({ name: 'Team' })
      db.displayTeam.set({ teamOrder: [id], searchTerm: 'only here' })
      return id
    })
    await on(phone, (db) => db.displayTeam.set({ listView: true }))
    await settle(pc, phone)
    await phone.use(({ db }) => {
      const { teamOrder, searchTerm, listView } = db.displayTeam.get()
      expect({ teamOrder, searchTerm, listView }).toEqual({
        teamOrder: [team],
        searchTerm: '',
        listView: true,
      })
    })
    await on(phone, (db) => db.displayArtifact.set({ ascending: true }))
    drive.requests = []
    await settle(phone, pc)
    expect(drive.requests).not.toContain('save')
  })
})

describe('the first round of a device that has data', () => {
  beforeEach(async () => {
    await on(pc, (db) => db.dbMeta.set({ name: 'Main' }))
    await addArtifact(pc)
    await pc.sync()
    await addArtifact(phone)
  })

  it('asks which one it is to be, and changes nothing before', async () => {
    const data = await dataOf(phone)
    expect((await phone.sync()).get(1)).toMatchObject({
      question: {
        slot: 1,
        here: { name: 'Database 1', counts: { artifacts: 1 } },
        drive: { name: 'Main', device: 'Chrome on Windows' },
        free: SLOTS.slice(1),
      },
    })
    expect(await dataOf(phone)).toEqual(data)
    expect(versions()).toHaveLength(1)
  })

  it('keeps both, in a free slot', async () => {
    const data = await dataOf(phone)
    await phone.sync({ 1: 'both' })
    await settle(pc, phone)
    for (const device of [pc, phone]) {
      expect(await dataOf(device, 1)).toEqual(await dataOf(pc, 1))
      expect(await dataOf(device, 2)).toEqual(data)
      expect(JSON.parse((await device.entries(2)).get('dbMeta')!).name).toBe(
        'Database 2'
      )
    }
  })

  /** Gives a device something in each of these databases */
  const fill = async (device: FakeDevice, slots: readonly Slot[]) => {
    for (const slot of slots) {
      await device.switchTo(slot)
      await addArtifact(device, slot)
    }
    await device.switchTo(1)
  }

  it('keeps both where the first four are taken, in the fifth', async () => {
    await fill(pc, [2, 3])
    await fill(phone, [4])
    await pc.sync()
    const data = await dataOf(phone)
    const results = await phone.sync({ 1: 'both' })
    expect(results.get(1)).toMatchObject({ from: 'Chrome on Windows' })
    await settle(pc, phone)
    for (const device of [pc, phone])
      expect(await dataOf(device, 5)).toEqual(data)
    for (const slot of SLOTS)
      expect(await dataOf(phone, slot)).toEqual(await dataOf(pc, slot))
  })

  it('offers no place for both where all ten are taken, and changes nothing', async () => {
    await fill(pc, SLOTS.slice(1, 6))
    await fill(phone, SLOTS.slice(6))
    await pc.sync()
    const data = await dataOf(phone)
    const answer = (await phone.sync({ 1: 'both' })).get(1)
    expect(answer).toHaveProperty('question.free', [])
    expect(await dataOf(phone)).toEqual(data)
  })

  it('takes the answers for all databases in one round, each to a slot of its own', async () => {
    await fill(pc, [3, 4, 5])
    await fill(phone, [3, 4, 5])
    await pc.sync()
    const [data, ofPc] = [new Map(), new Map()]
    for (const slot of [1, 3, 4, 5] as const) {
      data.set(slot, await dataOf(phone, slot))
      ofPc.set(slot, await dataOf(pc, slot))
    }
    const asked = await phone.sync()
    expect(
      [...asked].filter(([, result]) => typeof result === 'object')
    ).toEqual(
      [1, 3, 4, 5].map((slot) => [
        slot,
        {
          question: expect.objectContaining({
            slot,
            free: [2, 6, 7, 8, 9, 10],
          }),
        },
      ])
    )
    await phone.sync({ 1: 'both', 3: 'drive', 4: 'both', 5: 'device' })
    // (the first of them is in a slot before the others: saved in the same round too)
    await pc.sync()
    for (const device of [phone, pc]) {
      expect(await dataOf(device, 1)).toEqual(ofPc.get(1))
      expect(await dataOf(device, 2)).toEqual(data.get(1))
      expect(await dataOf(device, 3)).toEqual(ofPc.get(3))
      expect(await dataOf(device, 4)).toEqual(ofPc.get(4))
      expect(await dataOf(device, 5)).toEqual(data.get(5))
      expect(await dataOf(device, 6)).toEqual(data.get(4))
    }
    drive.requests = []
    await settle(phone, pc)
    expect(drive.requests).not.toContain('save')
  })

  it('reads nothing again for a question that is still the same', async () => {
    const asked = (await phone.sync()).get(1)
    drive.requests = []
    expect((await phone.sync()).get(1)).toEqual(asked)
    expect(drive.requests).toEqual(['versions'])
    await addArtifact(phone)
    expect((await phone.sync()).get(1)).toMatchObject({
      question: { here: { counts: { artifacts: 2 } } },
    })
    await addArtifact(pc)
    await pc.sync()
    expect((await phone.sync()).get(1)).toMatchObject({
      question: { drive: { counts: { artifacts: 2 } } },
    })
    await fill(phone, [2])
    drive.requests = []
    expect((await phone.sync()).get(1)).toHaveProperty(
      'question.free',
      SLOTS.slice(2)
    )
    expect(drive.requests).not.toContain('read')
  })

  it("takes Drive's, with the one here among the earlier versions", async () => {
    const data = await dataOf(phone)
    await phone.sync({ 1: 'drive' })
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    const aside = versions().find(({ isAside }) => isAside)!
    await phone.use(({ env }) => restore(env, aside))
    await settle(phone, pc)
    expect(await dataOf(phone)).toEqual(data)
    expect(await dataOf(pc)).toEqual(data)
  })

  it('takes the one here, with the other among the earlier versions', async () => {
    const [before] = versions()
    const theirs = await dataOf(pc)
    const data = await dataOf(phone)
    await phone.sync({ 1: 'device' })
    await settle(pc, phone)
    expect(await dataOf(pc)).toEqual(data)
    await pc.use(({ env }) => restore(env, before))
    await settle(pc, phone)
    expect(await dataOf(phone)).toEqual(theirs)
  })

  it('asks nothing when both have the same', async () => {
    const tablet = new FakeDevice('Safari on iPad', drive)
    await tablet.use(async () => {
      for (const [key, text] of await pc.entries())
        localStorage.setItem(key, text)
    })
    expect((await tablet.sync()).get(1)).toBe('same')
  })
})

describe('what can go wrong', () => {
  it('finds the same again when a save was lost on the way back', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    const id = await addArtifact(pc)
    drive.failAfter = 0
    await expect(pc.sync()).rejects.toThrow()
    await settle(pc, phone)
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    expect(await dataOf(phone)).toHaveProperty(id)
    expect(headsOf(versions(), 1)).toHaveLength(1)
  })

  it('counts a version once that is in Drive twice', async () => {
    drive.savesTwice = true
    await addArtifact(pc)
    await pc.sync()
    expect(drive.files.size).toBe(2)
    expect(versions()).toHaveLength(1)
    await settle(phone, pc)
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
    expect(drive.files.size).toBe(2)
    for (let i = 0; i < 9; i++) {
      drive.savesTwice = true
      const [saves, other] = i % 2 ? [pc, phone] : [phone, pc]
      await addArtifact(saves)
      await saves.sync()
      await other.sync()
      expect(await dataOf(other)).toEqual(await dataOf(saves))
    }
    // (neither of the two stays longer than one would)
    for (let i = 0; i < 9; i++) {
      drive.now += 3 * 24 * 60 * MINUTE
      await addArtifact(pc)
      await settle(pc, phone)
    }
    expect(drive.files.size).toBe(versions().length)
  })

  it('leaves the data alone while they are in use, and still saves what changed', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    const there = await addArtifact(phone)
    await phone.sync()
    pc.isFree = false
    const here = await addArtifact(pc)
    expect((await pc.sync()).get(1)).toBe('waiting')
    expect(await dataOf(pc)).not.toHaveProperty(there)
    await phone.sync()
    expect(await dataOf(phone)).toHaveProperty(here)
    pc.isFree = true
    await settle(pc, phone)
    expect(await dataOf(pc)).toEqual(await dataOf(phone))
    expect(Object.keys(await dataOf(pc))).toEqual(
      expect.arrayContaining([here, there])
    )
  })

  it('does nothing in a tab that has not heard yet what another one of the device did', async () => {
    await addArtifact(pc)
    await settle(pc)
    const id = await addArtifact(pc)
    await pc.sync()
    // (the other tab's round had this artifact; here it looks deleted)
    await on(pc, (db) => db.arts.remove(id))
    pc.isCurrent = false
    drive.requests = []
    expect((await pc.sync()).get(1)).toBe('waiting')
    expect(drive.requests).toEqual([])
  })

  it('takes nothing in over a change made meanwhile', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    const there = await addArtifact(phone)
    await phone.sync()
    const here = await addArtifact(pc)
    let later = ''
    drive.meanwhile = async () => {
      later = pc.db.arts.new(artifact(4))
    }
    expect((await pc.sync()).get(1)).toBe('waiting')
    await settle(pc, phone)
    for (const device of [pc, phone])
      expect(Object.keys(await dataOf(device))).toEqual(
        expect.arrayContaining([here, there, later])
      )
  })

  it('takes cleared data for a new device, not for deletions', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    await pc.use(() => localStorage.clear())
    pc.reload()
    await pc.sync()
    expect(await dataOf(pc)).toEqual(await dataOf(phone))
    expect(Object.keys(await dataOf(pc))).not.toHaveLength(0)
  })

  it('gets back what a device lost as it went off, and takes it for no change', async () => {
    const old = await addArtifact(pc)
    await settle(pc, phone)
    const goesOff = await pc.beforeGoingOff()
    await on(pc, (db) => db.arts.set(old, { level: 16 }))
    const mine = await addArtifact(pc)
    await pc.sync()
    const theirs = await addArtifact(phone)
    await settle(phone, pc)
    const all = await dataOf(phone)
    expect(all).toHaveProperty(mine)
    expect(all).toHaveProperty(theirs)

    goesOff()
    expect(await dataOf(pc)).not.toHaveProperty(mine)
    await settle(pc, phone)
    expect(await dataOf(pc)).toEqual(all)
    expect(await dataOf(phone)).toEqual(all)
    // (and a deletion is one again)
    await on(pc, (db) => db.arts.remove(mine))
    await settle(pc, phone)
    expect(await dataOf(phone)).not.toHaveProperty(mine)
  })

  it('gets it back in a database that is not the active one too', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    const goesOff = await pc.beforeGoingOff()
    await addArtifact(phone)
    await phone.switchTo(2)
    await addArtifact(phone)
    await pc.switchTo(2)
    await settle(phone, pc)
    const all = [await dataOf(phone, 1), await dataOf(phone, 2)]
    goesOff()
    expect(await dataOf(pc, 1)).not.toEqual(all[0])
    await settle(pc, phone)
    for (const device of [pc, phone])
      expect([await dataOf(device, 1), await dataOf(device, 2)]).toEqual(all)
  })

  it('does not save again what was removed from Drive', async () => {
    await addArtifact(pc)
    await settle(pc)
    drive.files.clear()
    await addArtifact(pc)
    expect((await pc.sync()).get(1)).toBe('gone')
    expect(drive.files.size).toBe(0)
  })

  it('knows a file that Drive does not list yet', async () => {
    await addArtifact(pc)
    drive.listedAfter = 5 * MINUTE
    await pc.sync()
    drive.listedAfter = 0
    expect((await pc.sync()).get(1)).toBe('same')
    await addArtifact(pc)
    expect((await pc.sync()).get(1)).toBe('sent')
    await settle(pc, phone)
    drive.now += 5 * MINUTE
    await settle(pc, phone)
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
  })

  it('leaves a database of a newer version of the site alone', async () => {
    await addArtifact(pc)
    await pc.sync()
    for (const file of drive.files.values()) file.appProperties!['db'] = '9999'
    await addArtifact(phone)
    expect((await phone.sync()).get(1)).toBe('newer')
    expect(versions()).toHaveLength(1)
  })

  it('asks Drive for one list when nothing changed', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    drive.requests = []
    await pc.sync()
    phone.reload()
    await phone.sync()
    expect(drive.requests).toEqual(['versions', 'versions'])
  })
})

describe('the other databases', () => {
  it('go along, and a new device opens on the one last used', async () => {
    for (const slot of [3, 1, 2] as const) {
      await pc.switchTo(slot)
      for (let i = 0; i < slot; i++) await addArtifact(pc, i)
    }
    const opensOn = async (name: string) => {
      const device = new FakeDevice(name, drive)
      // (nothing before the player is through with something else)
      device.isFree = false
      const first = [...(await device.sync()).values()]
      expect(first).toContain('waiting')
      expect(first.some((result) => typeof result === 'object')).toBe(false)
      device.isFree = true
      await device.sync()
      const { slot, count } = await device.use(({ db }) => ({
        slot: db.dbIndex,
        count: db.arts.keys.length,
      }))
      expect(count).toBe(slot)
      for (const other of SLOTS)
        expect(await dataOf(device, other)).toEqual(await dataOf(pc, other))
      await settle(pc, device)
      return slot
    }
    // (all are saved in one round: the one in use is not the last of them)
    await pc.switchTo(1)
    await pc.sync()
    expect(await opensOn('Phone 1')).toBe(1)
    // (an old backup is as good: its own last edit says nothing of when it was used)
    await pc.switchTo(3)
    await pc.use(({ db }) => db.dbMeta.set({ name: 'Mine', lastEdit: 1 }))
    await pc.sync()
    expect(await opensOn('Phone 2')).toBe(3)
  })

  it('stay as they are where a new device has something of its own', async () => {
    await pc.switchTo(3)
    await addArtifact(pc)
    await pc.sync()
    await addArtifact(phone, 4)
    await phone.sync()
    await phone.use(({ db }) => {
      expect(db.dbIndex).toBe(1)
      expect(db.arts.keys).toHaveLength(1)
    })
    expect(await dataOf(phone, 3)).toEqual(await dataOf(pc, 3))
  })

  it('knows a database again after another one was made the active one', async () => {
    await addArtifact(pc)
    await settle(pc, phone)
    await phone.switchTo(2)
    await addArtifact(phone, 4)
    drive.requests = []
    const results = await phone.sync()
    expect([results.get(1), results.get(2)]).toEqual(['same', 'sent'])
    await addArtifact(pc)
    await settle(pc, phone)
    expect(await dataOf(phone, 1)).toEqual(await dataOf(pc, 1))
    expect(await dataOf(phone, 2)).toEqual(await dataOf(pc, 2))
  })
})

describe('a site that can not read it all', () => {
  /** What a newer version of the site, or the beta one, has more */
  const unread = async () => {
    for (const [key, file] of drive.files) {
      const texts = new Map(await unpack(file.content))
      texts.set('char_Newcomer', '{"key":"Newcomer","level":90}')
      for (const [id, text] of texts)
        if (id.startsWith('team_'))
          texts.set(id, JSON.stringify({ ...JSON.parse(text), mood: 'good' }))
      const content = await pack(texts)
      const size = String(content.byteLength)
      const appProperties = { ...file.appProperties, size, site: '9.0.0' }
      drive.files.set(key, { ...file, content, size, appProperties })
    }
  }

  it('keeps what it can not read of it', async () => {
    const team = await on(pc, (db) => db.teams.new({ name: 'Team' }))
    await pc.sync()
    await unread()
    await phone.sync()
    expect(await dataOf(phone)).not.toHaveProperty('char_Newcomer')
    await on(phone, (db) => db.teams.set(team, { name: 'Renamed' }))
    expect((await phone.sync()).get(1)).toBe('sent')
    const [head] = headsOf(versions(), 1)
    const texts = await unpack(drive.files.get(head.file)!.content)
    expect(texts.has('char_Newcomer')).toBe(true)
    expect(JSON.parse(texts.get(team)!)).toMatchObject({
      name: 'Renamed',
      mood: 'good',
    })
    expect(head.site).toBe('9.0.0+beta')
    await settle(phone)
  })
})

describe('earlier versions', () => {
  it('keeps the last one before most of it was deleted', async () => {
    for (let i = 0; i < 10; i++) await addArtifact(pc)
    await pc.sync()
    const [full] = versions()
    await on(pc, (db) => db.arts.clear())
    await pc.sync()
    for (let i = 0; i < 25; i++) {
      drive.now += 20 * 60 * MINUTE
      await addArtifact(pc)
      await pc.sync()
    }
    expect(versions().map(({ id }) => id)).toContain(full.id)
    drive.now += 30 * 24 * 60 * MINUTE
    for (let i = 0; i < 3; i++) {
      await addArtifact(pc)
      await pc.sync()
    }
    expect(versions().map(({ id }) => id)).not.toContain(full.id)
  })

  it('keeps them as long on a device whose clock is years ahead', async () => {
    await addArtifact(pc)
    await pc.sync()
    phone.clockOffset = 3 * 365 * 24 * 60 * MINUTE
    await addArtifact(phone)
    await phone.sync({ 1: 'drive' })
    const [aside] = versions().filter(({ isAside }) => isAside)
    for (let i = 0; i < 8; i++) {
      drive.now += 24 * 60 * MINUTE
      await addArtifact(phone)
      await phone.sync()
    }
    expect(versions().map(({ id }) => id)).toContain(aside.id)
    expect(versions()).toHaveLength(10)
    await settle(pc, phone)
    expect(await dataOf(pc)).toEqual(await dataOf(phone))
  })

  it('keeps some of them, further apart the older they are', async () => {
    for (let day = 0; day < 20; day++) {
      for (let i = 0; i < 6; i++) {
        await addArtifact(pc)
        await pc.sync()
      }
      drive.now += 23 * 60 * MINUTE
    }
    const kept = versions()
    expect(kept.length).toBeLessThan(40)
    expect(kept.length).toBeGreaterThan(15)
    expect(headsOf(kept, 1)).toHaveLength(1)
    const oldest = Math.min(...kept.map(({ at }) => at))
    expect(drive.now - oldest).toBeGreaterThan(12 * 24 * 60 * MINUTE)
    // (a device last used long ago: the version it has is no longer there)
    await phone.sync()
    expect(await dataOf(phone)).toEqual(await dataOf(pc))
  })
})
