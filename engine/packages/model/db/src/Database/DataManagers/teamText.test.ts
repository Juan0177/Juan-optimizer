import {
  DBCachedStorage,
  type KVBatch,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import van from '../Van_2025-07-16_19-59-13.json'
import { initialCharacter } from './CharacterDataManager'
import type { Team } from './Team'
import { initTeamOpt } from './TeamOpt'
import { splitTeamText } from './teamText'

const attack = (path: string[], hits: number) => ({ path, hits })
const settings = () => ({
  ...initTeamOpt(),
  attacks: {
    Bennett: [attack(['skill', 'press'], 2), attack(['burst', 'dmg'], 1)],
    Xiangling: [attack(['burst', 'dmg'], 9)],
  },
})

/** A database with a team of two and its settings, plus a team without any */
function saved(name = 'Vape') {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const loadoutData = (['Bennett', 'Xiangling'] as const).map((key) => {
    database.chars.set(key, initialCharacter(key))
    return { teamCharId: database.teamChars.new(key) }
  })
  database.weapons.ensureEquipments()
  const id = database.teams.new({
    name,
    loadoutData,
    enemyHp: 1000,
    teamOpt: settings(),
  } as unknown as Partial<Team>)
  const plain = database.teams.new({ name: 'No settings' })
  return { database, id, plain, entries: database.storage.entries }
}
/** The storage as an older version left it: every entry the JSON it keeps after reading it */
const asOlderVersion = (entries: [string, string][]) =>
  entries.map(([key, text]): [string, string] => {
    if (!key.startsWith('team_')) return [key, text]
    const { teamOptFrom, teamOptTo, teamOpt, lastEdit, ...rest } =
      JSON.parse(text)
    const { name, description, enemyOverride, conditional, loadoutData } = rest
    const first = { name, description, enemyOverride, conditional, loadoutData }
    return [
      key,
      JSON.stringify({
        ...first,
        lastEdit,
        ...(teamOpt && { teamOpt }),
        ...rest,
      }),
    ]
  })

/** A storage that keeps what it is told in `store`, as IndexedDB does */
function cachedStorage(entries: [string, string][]) {
  const store = new Map(entries)
  const writes: KVBatch[] = []
  const storage = new DBCachedStorage(entries, {
    write: async (batch) => {
      writes.push(batch)
      for (const [key, value] of batch.entries)
        if (value === null) store.delete(key)
        else store.set(key, value)
    },
    replace: async (key, from, to) => {
      if (store.get(key) === from) store.set(key, to)
    },
  })
  return { storage, store, writes }
}
const isUnread = (team: Team | undefined) =>
  !!Object.getOwnPropertyDescriptor(team, 'teamOpt')?.get
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))
/** What the storage's JSON says, to any reader of it */
const content = (text: string | undefined) => {
  const { teamOptFrom, teamOptTo, ...team } = JSON.parse(text!)
  return team
}

describe('a team’s settings in the storage', () => {
  it('are last in its text, which is its plain JSON to any other reader', () => {
    const { database, id, entries } = saved()
    const text = Object.fromEntries(entries)[id]
    const { fields, settings, isMarked } = splitTeamText(text)
    expect(isMarked).toBe(true)
    const { teamOpt, ...others } = database.teams.get(id)!
    expect(JSON.parse(settings!)).toEqual(teamOpt)
    const asJson = (team: object) => JSON.parse(JSON.stringify(team))
    expect({ ...JSON.parse(fields), id }).toEqual(asJson(others))
    expect({ ...content(text), id }).toEqual(asJson(database.teams.get(id)!))
  })

  it('are read when they are asked for, not as the database opens', async () => {
    const { database, id, plain, entries } = saved()
    const { storage, writes } = cachedStorage(entries)
    const opened = new ArtCharDatabase(1, storage)
    const team = opened.teams.get(id)!
    expect(isUnread(team)).toBe(true)
    expect(isUnread(opened.teams.get(plain))).toBe(false)
    expect('teamOpt' in opened.teams.get(plain)!).toBe(false)
    expect(team.teamOpt).toEqual(database.teams.get(id)!.teamOpt)
    expect(team.teamOpt).toBe(team.teamOpt)
    expect(Object.isFrozen(team)).toBe(true)
    expect(Object.isFrozen(team.teamOpt!.attacks.Bennett![0])).toBe(true)
    expect({ ...team }).toEqual({ ...database.teams.get(id)! })
    await settled()
    expect(writes).toEqual([])
  })

  it('open from an older version’s text the same, saving nothing', async () => {
    const { database, id, entries } = saved()
    const older = asOlderVersion(entries)
    expect(Object.fromEntries(older)[id]).not.toContain('teamOptTo')
    const { storage, writes } = cachedStorage(older)
    const opened = new ArtCharDatabase(1, storage)
    expect(isUnread(opened.teams.get(id))).toBe(true)
    expect(opened.exportGOOD()).toEqual(database.exportGOOD())
    await settled()
    expect(writes).toEqual([])
  })

  it('get their marks in an older version’s text when the page is idle, saying the same', async () => {
    const { database, id, plain, entries } = saved()
    const older = asOlderVersion(entries)
    const { storage, store, writes } = cachedStorage(older)
    const opened = new ArtCharDatabase(1, storage)
    expect(opened.tidy()).toBe(true)
    expect(opened.tidy()).toBe(false)
    await settled()
    expect(splitTeamText(store.get(id)!).isMarked).toBe(true)
    expect(content(store.get(id))).toEqual(
      JSON.parse(Object.fromEntries(older)[id])
    )
    expect(store.get(plain)).toBe(Object.fromEntries(older)[plain])
    expect(storage.getString(id)).toBe(store.get(id))
    // (no change of the data: nothing told to the other tabs)
    expect(writes).toEqual([])
    const again = new ArtCharDatabase(1, cachedStorage([...store]).storage)
    expect(again.tidy()).toBe(false)
    expect(again.exportGOOD()).toEqual(database.exportGOOD())
  })

  it('leave a team alone that another tab changed since', async () => {
    const { id, entries } = saved()
    const { storage, store } = cachedStorage(asOlderVersion(entries))
    const opened = new ArtCharDatabase(1, storage)
    const theirs = JSON.stringify({ ...content(store.get(id)), name: 'Theirs' })
    store.set(id, theirs)
    opened.tidy()
    await settled()
    expect(store.get(id)).toBe(theirs)
  })

  it('stay as they were when the team is renamed before they were read', () => {
    const { database, id, entries } = saved()
    const { storage } = cachedStorage(entries)
    const opened = new ArtCharDatabase(1, storage)
    opened.teams.set(id, { name: 'Renamed' })
    const { teamOpt } = database.teams.get(id)!
    expect(opened.teams.get(id)!.teamOpt).toEqual(teamOpt)
    expect(content(storage.getString(id)).teamOpt).toEqual(teamOpt)
    expect(content(storage.getString(id)).name).toBe('Renamed')
  })

  it('go with the members who left the team', () => {
    const { id, entries } = saved()
    const opened = new ArtCharDatabase(1, cachedStorage(entries).storage)
    const [bennett] = opened.teams.get(id)!.loadoutData
    opened.teams.set(id, { loadoutData: [bennett] })
    expect(Object.keys(opened.teams.get(id)!.teamOpt!.attacks)).toEqual([
      'Bennett',
    ])
    expect(
      Object.keys(content(opened.storage.getString(id)).teamOpt.attacks)
    ).toEqual(['Bennett'])
  })

  it('are saved with the text they came from when only the other fields needed cleaning up', async () => {
    const { id, entries } = saved()
    const dirty = entries.map(([key, text]): [string, string] => [
      key,
      key === id ? text.replace('"enemyHp":1000', '"enemyHp":-5') : text,
    ])
    const { storage, writes } = cachedStorage(dirty)
    const opened = new ArtCharDatabase(1, storage)
    expect(isUnread(opened.teams.get(id))).toBe(true)
    await settled()
    expect(writes.flatMap((w) => w.entries.map(([key]) => key))).toEqual([id])
    expect('enemyHp' in content(storage.getString(id))).toBe(false)
    expect(splitTeamText(storage.getString(id)!).settings).toBe(
      splitTeamText(Object.fromEntries(entries)[id]).settings
    )
  })

  it.each([
    'He said "hi" \\',
    '}{][,"teamOpt":{"a":1}',
    ',"teamOptFrom":1,"teamOpt":{},"teamOptTo":1}',
    'Команда 隊伍',
    '',
  ])('are found whatever the team is called: %s', (name) => {
    const { database, id, entries } = saved(name)
    for (const kept of [entries, asOlderVersion(entries)]) {
      const opened = new ArtCharDatabase(1, cachedStorage(kept).storage)
      expect(isUnread(opened.teams.get(id))).toBe(true)
      expect(opened.exportGOOD()).toEqual(database.exportGOOD())
    }
  })

  it('are found after something was added behind the marks', () => {
    const { database, id, entries } = saved()
    const later = entries.map(([key, text]): [string, string] => [
      key,
      key === id ? `${text.slice(0, -1)},"later":{"teamOpt":{"x":1}}}` : text,
    ])
    const opened = new ArtCharDatabase(1, cachedStorage(later).storage)
    expect(opened.exportGOOD()).toEqual(database.exportGOOD())
  })

  it('that are no settings, or not whole, open as before', () => {
    const { id, entries } = saved()
    const text = Object.fromEntries(entries)[id]
    const { fields } = splitTeamText(text)
    const open = (text: string) =>
      new ArtCharDatabase(
        1,
        cachedStorage(entries.map(([k, t]) => [k, k === id ? text : t])).storage
      ).teams.get(id)
    for (const value of ['null', '3', '"x"', '[1]', '{"attacks":7}'])
      expect(open(`${fields.slice(0, -1)},"teamOpt":${value}}`)?.name).toBe(
        'Vape'
      )
    // (cut off: read as an empty team, its members gone, as it always was)
    expect(open(text.slice(0, -30))?.loadoutData.filter(Boolean)).toEqual([])
  })
})

it('a whole imported database opens again as it was, on every kind of storage', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.importGOOD(
    structuredClone(van) as unknown as IGOOD & IGO,
    false,
    false,
    false
  )
  for (const id of database.teams.keys)
    database.teams.set(id, { teamOpt: initTeamOpt() })
  const { entries } = database.storage
  for (const storage of [
    new SandboxStorage(Object.fromEntries(entries)),
    cachedStorage(entries).storage,
    cachedStorage(asOlderVersion(entries)).storage,
  ])
    expect(new ArtCharDatabase(1, storage).exportGOOD()).toEqual(
      database.exportGOOD()
    )
})
