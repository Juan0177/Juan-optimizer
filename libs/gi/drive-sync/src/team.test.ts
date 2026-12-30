import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { fieldsIn } from './json'
import {
  changedByPlayer,
  ROTATIONS,
  settingsOf,
  teamWith,
  weightOf,
} from './team'
import { FakeDevice, FakeDrive } from './testKit'
import { headsOf, versionsIn } from './versions'

const MINUTE = 60_000
type Tab = 'inventory' | 'kqm'

describe('the settings of a team', () => {
  const team = {
    name: 'A',
    loadoutData: [{ teamCharId: 'teamchar_1' }],
    rotationDocuments: { kqm: { Text: 'E', Draft: 'E Q' } },
    teamOptFrom: 1,
    teamOpt: {
      attacks: { Amber: [{ hits: 1 }] },
      energyCalculator: { rng: 'safe', members: { Amber: { fieldTime: 5 } } },
      kqm: { refinement5: 1, lockedSets: {} },
    },
    teamOptTo: 1,
  }

  it('have each their path, and make the same team again', () => {
    const settings = settingsOf(team)
    expect(settings).toEqual({
      name: 'A',
      loadoutData: [{ teamCharId: 'teamchar_1' }],
      'rotationDocuments.kqm.Text': 'E',
      'rotationDocuments.kqm.Draft': 'E Q',
      'teamOpt.attacks': { Amber: [{ hits: 1 }] },
      'teamOpt.energyCalculator.rng': 'safe',
      'teamOpt.energyCalculator.members': { Amber: { fieldTime: 5 } },
      'teamOpt.kqm.refinement5': 1,
      'teamOpt.kqm.lockedSets': {},
    })
    expect(JSON.stringify(teamWith(settings))).toBe(JSON.stringify(team))
    // (one saved by an older version, without its marks, gets them)
    const { teamOptFrom, teamOptTo, ...plain } = team
    expect(teamWith(settingsOf(plain))).toEqual(team)
    expect(teamWith({ name: 'A' })).toEqual({ name: 'A' })
  })

  it('leave out a part that is none', () => {
    const broken = { name: 'A', teamOpt: null, rotationDocuments: 'x' }
    expect(settingsOf(broken)).toEqual({ name: 'A' })
  })

  it('tell what the player did from what the pages did', () => {
    const before = settingsOf({ ...team, lastEdit: 1 })
    const [, kqm] = ROTATIONS
    const with_ = (changes: object, lastEdit = 1) => ({
      ...before,
      lastEdit,
      ...changes,
    })
    const text = { 'rotationDocuments.kqm.Text': 'Q' }
    const played = {
      'rotationDocuments.kqm.Played': '1:1',
      'teamOpt.kqm.attacks': {},
      'teamOpt.kqm.energySource': 'calculator',
    }
    expect(changedByPlayer(before, with_(played))).toEqual([])
    expect(weightOf(kqm, before, with_(played))).toBe(0)
    expect(changedByPlayer(before, with_({ ...text, ...played }))).toEqual([
      'rotationDocuments.kqm.Text',
      'rotationDocuments.kqm.Played',
      'teamOpt.kqm.attacks',
    ])
    expect(weightOf(kqm, before, with_({ ...text, ...played }))).toBe(3)
    const manual = { 'rotationDocuments.kqm.UseAttacks': '1' }
    expect(weightOf(kqm, before, with_(manual))).toBe(2)
    // (with an edit of the team, a page did not do it alone)
    expect(changedByPlayer(before, with_(played, 2))).toHaveLength(4)
    expect(weightOf(kqm, before, with_(played, 2))).toBe(1)
    // a page fills in what a team has no value for, and no more than that
    const first = {
      'teamOpt.keep': [],
      'rotationDocuments.kqm.Timing': '{}',
      'rotationDocuments.kqm.Opener': '',
    }
    expect(changedByPlayer(before, with_(first))).toEqual([])
    expect(weightOf(kqm, before, with_(first))).toBe(0)
    const draft = { 'rotationDocuments.kqm.Draft': 'E Q Q' }
    expect(changedByPlayer(before, with_(draft))).toEqual(Object.keys(draft))
    expect(changedByPlayer(with_(first), before)).toEqual(
      Object.keys(first).slice(0, 2)
    )
  })
})

describe('a rotation', () => {
  let drive: FakeDrive
  let pc: FakeDevice
  let phone: FakeDevice
  let team: string
  beforeEach(() => {
    drive = new FakeDrive()
    pc = new FakeDevice('PC', drive)
    phone = new FakeDevice('Phone', drive)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(drive.now)
  })
  afterEach(() => vi.useRealTimers())

  const on = <T>(device: FakeDevice, act: (db: ArtCharDatabase) => T) => {
    drive.now += MINUTE
    vi.setSystemTime(drive.now)
    return device.use(({ db }) => act(db))
  }
  const settle = async (...devices: FakeDevice[]) => {
    for (let i = 0; i < 6; i++) {
      let isQuiet = true
      for (const device of devices)
        for (const result of (await device.sync()).values())
          if (result !== 'same') isQuiet = false
      if (isQuiet) return
    }
    throw new Error('The devices do not come to rest')
  }
  const idOf = (tab: Tab) => (tab === 'kqm' ? `${team}_kqm` : team)
  /** What a play of a tab's rotation puts in the team */
  const play = (
    db: ArtCharDatabase,
    tab: Tab,
    hits: number,
    isUsed = false
  ) => {
    const { Text = '' } = db.teams.get(team)?.rotationDocuments?.[tab] ?? {}
    const change = (saved: { teamOpt?: object }) => {
      const played = {
        attacks: {
          Amber: [{ path: ['normal', '0'], hits, hitMode: 'avgHit' }],
        },
        rotationTime: 20 + hits,
        energyRotation: `${Text}|${hits}`,
      }
      const teamOpt = { ...saved.teamOpt } as { kqm?: object }
      saved.teamOpt =
        tab === 'kqm'
          ? { ...teamOpt, kqm: { ...teamOpt.kqm, ...played } }
          : { ...teamOpt, ...played }
    }
    if (isUsed) db.teams.set(team, (saved) => change(saved))
    else db.teams.initializeSettings(team, change)
    db.teams.setRotationFields(idOf(tab), {
      Timing: '{"rotations":1}',
      Members: `members ${hits}`,
      Played: `played ${hits}`,
    })
  }
  /** Writes another one, as the writer does; or uses one that a search found */
  const write = (
    device: FakeDevice,
    text: string,
    hits: number,
    {
      tab = 'inventory',
      isFound = false,
    }: { tab?: Tab; isFound?: boolean } = {}
  ) =>
    on(device, (db) => {
      db.teams.setRotationFields(idOf(tab), { Text: text })
      play(db, tab, hits, !isFound)
    })
  /** Opens the team: its page plays the rotation again */
  const open = (device: FakeDevice, hits: number, tab: Tab = 'inventory') =>
    on(device, (db) => play(db, tab, hits))
  const teamOn = async (device: FakeDevice) =>
    settingsOf(fieldsIn((await device.entries()).get(team)))
  const rotationOn = async (device: FakeDevice, tab: Tab = 'inventory') => {
    const settings = await teamOn(device)
    const part = tab === 'kqm' ? 'teamOpt.kqm' : 'teamOpt'
    const [attack] = (
      settings[`${part}.attacks`] as { Amber: { hits: number }[] }
    ).Amber
    return [
      settings[`rotationDocuments.${tab}.Text`],
      attack.hits,
      settings[`${part}.rotationTime`],
      settings[`${part}.energyRotation`],
      settings[`rotationDocuments.${tab}.Played`],
    ]
  }
  const written = (text: string, hits: number) => [
    text,
    hits,
    20 + hits,
    `${text}|${hits}`,
    `played ${hits}`,
  ]
  const latest = () => headsOf(versionsIn([...drive.files.values()]), 1)

  /** A team with a member that both devices have */
  const makeTeam = async (text = 'Amber E') => {
    team = await on(pc, (db) => {
      const { key } = db.chars.getWithInitWeapon('Amber')
      const teamCharId = db.teamChars.new(key)
      const id = db.teams.new({ name: 'Team' })
      db.teams.set(id, (saved) => {
        saved.loadoutData[0] = { teamCharId } as never
      })
      return id
    })
    if (text) await write(pc, text, 1)
    await settle(pc, phone)
  }

  const orders = [
    ['the writer syncs first', true],
    ['the other one syncs first', false],
  ] as const
  const sources = [
    ['written', false],
    ['found by a search', true],
  ] as const
  describe.each(orders)('where %s', (_, isWriterFirst) => {
    const settleBoth = () =>
      isWriterFirst ? settle(pc, phone) : settle(phone, pc)

    it.each(
      sources
    )('stays as %s, though another device opened the team later', async (__, isFound) => {
      await makeTeam()
      await write(pc, 'Amber Q', 5, { isFound })
      await open(phone, 2)
      await settleBoth()
      for (const device of [pc, phone])
        expect(await rotationOn(device)).toEqual(written('Amber Q', 5))
    })

    it('stays in a team that had none', async () => {
      await makeTeam('')
      await write(pc, 'Amber Q', 5)
      await on(phone, (db) =>
        db.teams.initializeSettings(team, (saved) => {
          saved.teamOpt = { attacks: {}, keep: [] } as never
        })
      )
      await settleBoth()
      for (const device of [pc, phone])
        expect(await rotationOn(device)).toEqual(written('Amber Q', 5))
    })

    it('stays with what else was set for the team on the other device', async () => {
      await makeTeam()
      await write(pc, 'Amber Q', 5)
      await open(phone, 2)
      await on(phone, (db) =>
        db.teams.set(team, (saved) => {
          saved.name = 'Renamed'
          saved.teamOpt!.optimizeWeapons = true
        })
      )
      await settleBoth()
      for (const device of [pc, phone]) {
        expect(await rotationOn(device)).toEqual(written('Amber Q', 5))
        expect(await teamOn(device)).toMatchObject({
          name: 'Renamed',
          'teamOpt.optimizeWeapons': true,
        })
      }
    })

    it('of each tab stays where each was written on another device', async () => {
      await makeTeam()
      await write(pc, 'Amber E E', 2, { tab: 'kqm' })
      await settle(pc, phone)
      await write(pc, 'Amber Q', 5)
      await write(phone, 'Amber Q Q', 6, { tab: 'kqm' })
      await open(phone, 3)
      await open(pc, 4, 'kqm')
      await settleBoth()
      for (const device of [pc, phone]) {
        expect(await rotationOn(device)).toEqual(written('Amber Q', 5))
        expect(await rotationOn(device, 'kqm')).toEqual(written('Amber Q Q', 6))
      }
    })

    it('stays beside a draft typed on the other device', async () => {
      await makeTeam()
      await write(pc, 'Amber Q', 5)
      await on(phone, (db) =>
        db.teams.setRotationField(team, 'Draft', 'Amber E Q')
      )
      await settleBoth()
      for (const device of [pc, phone]) {
        expect(await rotationOn(device)).toEqual(written('Amber Q', 5))
        expect(await teamOn(device)).toMatchObject({
          'rotationDocuments.inventory.Draft': 'Amber E Q',
        })
      }
    })

    it('gives way to a newer one, and is kept', async () => {
      await makeTeam()
      await write(pc, 'Amber Q', 5)
      await write(phone, 'Amber Q Q', 6)
      const told: unknown[] = []
      for (const device of isWriterFirst ? [pc, phone, pc] : [phone, pc, phone])
        told.push((await device.sync()).get(1))
      // (one that Drive has already is kept there without a word)
      const said = expect.objectContaining({ isReplaced: true })
      if (isWriterFirst) expect(told).not.toContainEqual(said)
      else expect(told).toContainEqual(said)
      await settleBoth()
      for (const device of [pc, phone])
        expect(await rotationOn(device)).toEqual(written('Amber Q Q', 6))
      expect(
        versionsIn([...drive.files.values()]).some((v) => v.replaces === 'some')
      ).toBe(true)
    })
  })

  it('played again by a page is nothing to save, and no news', async () => {
    await makeTeam()
    const [before] = latest()
    await open(phone, 2)
    expect((await phone.sync()).get(1)).toBe('same')
    phone.reload()
    expect((await phone.sync()).get(1)).toBe('same')
    expect(latest()).toEqual([before])
    expect(await rotationOn(phone)).toEqual(written('Amber E', 2))
    // it goes along with the next change made there
    await on(phone, (db) => db.arts.new(piece))
    expect((await phone.sync()).get(1)).toBe('sent')
    await settle(pc, phone)
    expect(await rotationOn(pc)).toEqual(written('Amber E', 2))
  })

  it('played again on both, each its own way, is not sent back and forth', async () => {
    await makeTeam()
    for (let i = 0; i < 5; i++) {
      await open(pc, 10 + i)
      await pc.sync()
      await open(phone, 20 + i)
      await phone.sync()
    }
    expect(latest()).toHaveLength(1)
    const [{ id }] = latest()
    await on(pc, (db) => db.arts.new(piece))
    await pc.sync()
    const { requests } = drive
    requests.length = 0
    const taken = (await phone.sync()).get(1)
    expect(taken).toMatchObject({ from: 'PC', isReplaced: false })
    expect(requests).not.toContain('save')
    await open(phone, 30)
    await phone.sync()
    expect(requests).not.toContain('save')
    expect(latest()).toHaveLength(1)
    expect(latest()[0].id).not.toBe(id)
    expect(await rotationOn(pc)).toEqual(written('Amber E', 14))
    expect(await rotationOn(phone)).toEqual(written('Amber E', 30))
  })

  it('played again in a database that is not in use is looked at once', async () => {
    await makeTeam()
    await open(phone, 2)
    await phone.switchTo(2)
    expect((await phone.sync()).get(1)).toBe('same')
    const read = vi.spyOn(JSON, 'parse')
    expect((await phone.sync()).get(1)).toBe('same')
    expect(
      read.mock.calls.filter(([text]) => String(text).includes('Amber E'))
    ).toHaveLength(0)
    read.mockRestore()
    await phone.switchTo(1)
    expect(await rotationOn(phone)).toEqual(written('Amber E', 2))
  })

  it('taken in from another device is news only where the player changed it', async () => {
    await makeTeam()
    await open(pc, 7)
    await on(pc, (db) => db.arts.new(piece))
    await settle(pc, phone)
    await write(pc, 'Amber Q', 5)
    await pc.sync()
    expect((await phone.sync()).get(1)).toMatchObject({ from: 'PC' })
  })

  const piece = {
    setKey: 'GladiatorsFinale',
    rarity: 5,
    level: 0,
    slotKey: 'flower',
    mainStatKey: 'hp',
    substats: [],
    location: '',
    lock: false,
  } as never
})
