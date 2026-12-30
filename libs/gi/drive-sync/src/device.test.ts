import { DBCachedStorage } from '@genshin-optimizer/common/database'
import { thisDevice } from './device'

const mocks = vi.hoisted(() => ({
  storage: undefined as DBCachedStorage | undefined,
  /** The page hears of what is taken in */
  onTaken: undefined as (() => void) | undefined,
}))
vi.mock('@genshin-optimizer/common/database', async (original) => {
  const all =
    await original<typeof import('@genshin-optimizer/common/database')>()
  const getAppStorage = () => mocks.storage!
  return {
    ...all,
    getAppStorage,
    flushAppStorage: () => mocks.storage!.flush(),
    readSavedEntry: async (key: string) => saved.get(key),
    takeInEntries: (changes: [string, string | null][]) => {
      for (const [key, text] of changes)
        if (text === null) mocks.storage!.remove(key)
        else mocks.storage!.setString(key, text)
      mocks.onTaken?.()
    },
  }
})

const saved = new Map<string, string>()
const team = '{"name":"Team"}'
beforeEach(() => {
  mocks.onTaken = undefined
  saved.clear()
  mocks.storage = new DBCachedStorage([['db_ver', '26']], {
    write: async ({ clear, entries }) => {
      if (clear) saved.clear()
      for (const [key, value] of entries)
        if (value === null) saved.delete(key)
        else saved.set(key, value)
    },
  })
})

it('takes in what it is given while nothing goes on, in any tab', async () => {
  let isBusy = false
  let isRunElsewhere = false
  const device = thisDevice(
    () => !isBusy,
    async () => isRunElsewhere
  )
  const take = (name: string) =>
    device.takeIn(1, device.read(1), new Map([['team_1', name]]), name)
  expect(await device.isFree()).toBe(true)
  expect(await take(team)).toBe(true)
  expect(saved.get('team_1')).toBe(team)
  isBusy = true
  expect(await device.isFree()).toBe(false)
  expect(await take('{"name":"A"}')).toBe(false)
  isBusy = false
  isRunElsewhere = true
  expect(await device.isFree()).toBe(false)
  expect(await take('{"name":"B"}')).toBe(false)
  expect(saved.get('team_1')).toBe(team)
  expect(device.taken(1)).toBe(team)
})

it('takes nothing in over a change made since it was read', async () => {
  const device = thisDevice(() => true)
  const held = device.read(1)
  mocks.storage!.setString('artifact_1', '{}')
  expect(await device.takeIn(1, held, new Map(), 'id')).toBe(false)
})

it('has another database saved as the active one before the page starts anew with it', async () => {
  const device = thisDevice(() => true)
  const heard: (string | undefined)[] = []
  mocks.onTaken = () => heard.push(saved.get('dbIndex'))
  await device.use(3)
  expect(heard).toEqual(['3'])
  expect(device.activeSlot()).toBe(3)
})

it('knows whether it has heard of the last round', async () => {
  const device = thisDevice(() => true)
  await device.sign()
  expect(await device.isCurrent()).toBe(true)
  // (one in another tab, that this one was not told of yet)
  saved.set('driveSync', 'mark.7')
  expect(await device.isCurrent()).toBe(false)
})

it('does nothing in a tab that saves nothing any longer', async () => {
  const device = thisDevice(() => true)
  await device.sign()
  await mocks.storage!.stop()
  expect(await device.isCurrent()).toBe(false)
  await expect(device.sign()).rejects.toThrow()
  await expect(
    device.takeIn(1, device.read(1), new Map([['team_1', team]]), 'id')
  ).rejects.toThrow()
  expect(saved.has('team_1')).toBe(false)
})

it('brings an older database up to date, with what it can not read', () => {
  const device = thisDevice(() => true)
  const texts = new Map([
    ['char_Newcomer', '{"key":"Newcomer","level":90}'],
    ['team_1', team],
  ])
  expect(device.upToDate(texts, 26)).toBe(texts)
  const next = device.upToDate(texts, 25)
  expect(next).toEqual(texts)
  expect(device.opened(1, texts, 25).has('char_Newcomer')).toBe(false)
})
