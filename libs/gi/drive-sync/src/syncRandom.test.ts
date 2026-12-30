import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { type ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { IArtifact } from '@genshin-optimizer/gi/good'
import { isChanged } from './compare'
import { fieldsIn } from './json'
import { settingsOf } from './team'
import { FakeDevice, FakeDrive, randomOf, seedsOf } from './testKit'
import { headsOf, lineOf, versionsIn } from './versions'

/**
 * Devices that do anything in two databases, in any order, with rounds that break off at any point,
 * a Drive that lists new files late, and devices that go off before their last changes are on the disk
 */
const STEPS = 90
const CHARACTERS: CharacterKey[] = ['Amber', 'Kaeya', 'Lisa']
const SLOTS: IArtifact['slotKey'][] = ['flower', 'plume']

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // (a page that is closed in the middle)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it.each(
  seedsOf(24)
)('ends with the same on every device, and nothing lost (%i)', async (seed) => {
  const random = randomOf(seed)
  const below = (n: number) => Math.floor(random() * n)
  const oneOf = <T>(list: readonly T[]): T | undefined =>
    list[below(list.length)]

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
  // (some with a clock that is off, by up to two days)
  for (const device of devices)
    if (random() < 0.3)
      device.clockOffset = below(4 * 86_400_000) - 2 * 86_400_000
  for (const device of devices) device.isNarrow = random() < 0.3
  /** What each artifact and team was given, and by whom: the keys are `<slot> <id>` */
  const made = new Set<string>()
  const removed = new Set<string>()
  const worn = new Set<string>()
  const changes = new Map<string, { by: Set<string>; last: unknown }>()
  /** The rotations written for each team */
  const written = new Map<string, { by: Set<string>; last: string }>()
  /** A page plays a team's rotation: its attacks are of its text, and tell who played it */
  const play = (db: ArtCharDatabase, id: string) => {
    const [text = ''] = [db.teams.get(id)?.rotationDocuments?.inventory?.Text]
    const member = db.teams.get(id)?.loadoutData[0]?.teamCharId
    const key = member && db.teamChars.get(member)?.key
    if (!text || !key) return
    const hits = Number(text.slice(1)) + (below(9) + 1) / 10
    db.teams.initializeSettings(id, (team) => {
      team.teamOpt = {
        ...(team.teamOpt ?? initTeamOpt()),
        attacks: {
          [key]: [{ path: ['normal', '0'], hits, hitMode: 'avgHit' }],
        },
        energyRotation: text,
      }
    })
    db.teams.setRotationFields(id, { Played: `${hits}`, Members: `${hits}` })
  }
  const keyOf = ({ dbIndex }: ArtCharDatabase, id: string) => `${dbIndex} ${id}`
  const note = (key: string, by: string, last: unknown) => {
    const change = changes.get(key) ?? { by: new Set(), last }
    change.by.add(by)
    change.last = last
    changes.set(key, change)
  }

  const acts: ((db: ArtCharDatabase, by: string) => void)[] = [
    (db) => {
      const id = db.arts.new({
        setKey: 'GladiatorsFinale',
        rarity: 5,
        level: 0,
        slotKey: oneOf(SLOTS)!,
        mainStatKey: 'hp',
        substats: [],
        location: '',
        lock: false,
      })
      made.add(keyOf(db, id))
    },
    (db, by) => {
      const id = oneOf(db.arts.keys)
      const level = below(20)
      if (id && db.arts.set(id, { level })) note(keyOf(db, id), by, level)
    },
    (db) => {
      const id = oneOf(db.arts.keys)
      if (id) db.arts.set(id, { location: oneOf(CHARACTERS) as 'Amber' })
      if (id) worn.add(keyOf(db, id))
    },
    (db) => {
      const id = oneOf(db.weapons.keys)
      if (id) db.weapons.set(id, { refinement: (below(5) + 1) as 1 })
    },
    (db) => {
      const id = oneOf(db.arts.keys)
      if (!id || below(3)) return
      db.arts.remove(id)
      removed.add(keyOf(db, id))
    },
    (db) => {
      const char = db.chars.getWithInitWeapon(oneOf(CHARACTERS)!)
      const teamCharId = db.teamChars.new(char.key)
      const id = db.teams.new({ name: 'Team' })
      db.teams.set(id, (team) => {
        team.loadoutData[0] = { teamCharId } as never
        return team
      })
      made.add(keyOf(db, id))
    },
    (db, by) => {
      const id = oneOf(db.teams.keys)
      if (!id) return
      // (mostly one of them, while the others open the team or change something else in it)
      const writer = devices[id.charCodeAt(id.length - 1) % devices.length]
      if (by !== writer.name && random() < 0.9) return
      const last = `夢${below(1000)}`
      db.teams.setRotationFields(id, { Text: last })
      play(db, id)
      if (random() < 0.7) db.teams.set(id, { lastEdit: Date.now() })
      const all = written.get(keyOf(db, id)) ?? { by: new Set(), last }
      all.by.add(by)
      all.last = last
      written.set(keyOf(db, id), all)
    },
    (db) => {
      const id = oneOf(db.teams.keys)
      if (id) play(db, id)
    },
    (db, by) => {
      const id = oneOf(db.teams.keys)
      const name = `팀 ${below(1000)}`
      // (from the team's own page, which plays its rotation again)
      if (id && random() < 0.7) play(db, id)
      if (id && db.teams.set(id, { name })) note(keyOf(db, id), by, name)
    },
    (db) => {
      const id = oneOf(db.teams.keys)
      if (!id || below(3)) return
      db.teams.remove(id)
      removed.add(keyOf(db, id))
    },
  ]
  const round = (device: FakeDevice) => device.sync().catch(() => undefined)
  const isClockRight = devices.every(({ clockOffset }) => !clockOffset)
  /** What a device had some time ago, for it to go off with; and what was deleted since then */
  const earlier = new Map<
    FakeDevice,
    Awaited<ReturnType<FakeDevice['beforeGoingOff']>>
  >()
  const back = new Set<string>()

  // (they start with the same)
  for (const slot of [2, 1] as const) {
    await devices[0].switchTo(slot)
    await devices[0].use(({ db }) => {
      for (let i = 0; i < 6; i++) acts[0](db, 'PC')
      acts[5](db, 'PC')
    })
  }
  for (const device of devices) await device.sync()

  for (let step = 0; step < STEPS; step++) {
    drive.now += random() < 0.03 ? below(20) * 86_400_000 : below(90_000)
    vi.setSystemTime(drive.now)
    const device = oneOf(devices)!
    const what = random()
    if (isClockRight && what > 0.96) {
      earlier.set(device, await device.beforeGoingOff())
      continue
    }
    if (what < 0.05)
      await device.switchTo(
        (await device.use(({ db }) => db.dbIndex)) === 1 ? 2 : 1
      )
    else if (what < 0.6)
      await device.use(({ db, name }) => oneOf(acts)!(db, name))
    else {
      const luck = random()
      device.isFree = random() > 0.2
      if (luck < 0.1) device.closesAfter = below(14)
      if (luck > 0.9) drive.failAfter = 0
      else if (luck > 0.8) drive.failIn = below(4)
      else if (luck > 0.6) {
        const other = oneOf(devices.filter((d) => d !== device))!
        drive.meanwhile = async () => void (await round(other))
      }
      if (random() < 0.15) drive.listedAfter = below(180_000)
      drive.savesTwice = random() < 0.1
      if (random() < 0.3) device.reload()
      const results = await round(device)
      device.closesAfter = Number.POSITIVE_INFINITY
      drive.meanwhile = undefined
      drive.listedAfter = 0
      drive.savesTwice = false
      drive.failAfter = drive.failIn = Number.POSITIVE_INFINITY
      const goesOff = earlier.get(device)
      if (goesOff && results && ![...results.values()].includes('waiting')) {
        earlier.delete(device)
        // (it takes a while to start again: Drive lists all by then)
        drive.now += 180_000
        vi.setSystemTime(drive.now)
        const had = new Set<string>()
        goesOff(oneOf(['data', 'data', 'notes', 'both'] as const))
        for (const slot of [1, 2] as const)
          for (const id of (await device.entries(slot)).keys())
            had.add(`${slot} ${id}`)
        for (const key of had) if (removed.has(key)) back.add(key)
        device.isFree = true
        await device.sync()
      }
    }
  }

  for (const device of devices) device.isFree = true
  drive.now += 180_000
  let rounds = 0
  for (let isQuiet = false; !isQuiet; rounds++) {
    expect(rounds).toBeLessThan(6)
    isQuiet = true
    for (const device of devices)
      for (const result of (await device.sync()).values())
        if (result !== 'same') isQuiet = false
  }

  const here: Record<string, string> = {}
  for (const slot of [1, 2] as const) {
    const texts = await devices[0].entries(slot)
    for (const device of devices.slice(1)) {
      const others = await device.entries(slot)
      expect([...others.keys()].sort()).toEqual([...texts.keys()].sort())
      // (each may have played a rotation again since)
      expect(isChanged(texts, others)).toBe(false)
    }
    for (const [id, text] of texts) here[`${slot} ${id}`] = text
    for (const device of devices)
      for (const [id, text] of await device.entries(slot)) {
        const {
          'rotationDocuments.inventory.Text': rotation,
          'rotationDocuments.inventory.Played': played,
          'teamOpt.energyRotation': energy,
          'teamOpt.attacks': attacks = {},
        } = id.startsWith('team_') ? settingsOf(fieldsIn(text)) : {}
        if (!rotation) continue
        const [[{ hits }]] = Object.values(
          attacks as Record<string, [{ hits: number }]>
        )
        expect(energy).toBe(rotation)
        expect(`夢${Math.floor(hits)}`).toBe(rotation)
        expect(played).toBe(`${hits}`)
      }
  }

  for (const key of made)
    if (!removed.has(key)) expect(here).toHaveProperty([key])
  for (const key of removed)
    if (
      !changes.has(key) &&
      !worn.has(key) &&
      !back.has(key) &&
      key.includes('artifact_')
    )
      expect(here).not.toHaveProperty([key])
  // (what was deleted stays where another device changed it, as that one had it)
  for (const [key, { by, last }] of changes)
    if (by.size === 1 && !removed.has(key)) {
      const { level, name } = JSON.parse(here[key])
      expect(key.includes('team_') ? name : level).toBe(last)
    }
  for (const [key, { by, last }] of written)
    if (by.size === 1 && !removed.has(key))
      expect(fieldsIn(here[key])['rotationDocuments']).toMatchObject({
        inventory: { Text: last },
      })
  for (const slot of [1, 2] as const) {
    await devices[0].switchTo(slot)
    await devices[0].use(({ db, env }) => {
      for (const { equippedArtifacts, equippedWeapon } of db.chars.values) {
        expect(equippedWeapon).toBeTruthy()
        for (const id of Object.values(equippedArtifacts))
          if (id) expect(db.arts.get(id)).toBeTruthy()
      }
      const places = db.arts.values.flatMap(({ location, slotKey }) =>
        location ? [`${location} ${slotKey}`] : []
      )
      expect(new Set(places).size).toBe(places.length)
      for (const team of db.teams.values)
        for (const loadout of team.loadoutData)
          if (loadout) expect(db.teamChars.get(loadout.teamCharId)).toBeTruthy()
      const { device } = env
      const texts = device.read(slot).texts
      expect(device.opened(slot, texts, device.dbVersion())).toEqual(texts)
    })
  }
  const versions = versionsIn([...drive.files.values()])
  for (const slot of [1, 2] as const) {
    expect(lineOf(versions, slot).length).toBeLessThan(45)
    // (several with the same data stay till the next change)
    expect(headsOf(versions, slot).length).toBeLessThan(5)
  }
}, 60_000)
