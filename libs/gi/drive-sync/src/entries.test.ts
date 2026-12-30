import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { syncedEntries } from './entries'

/** Left out on purpose: how each device shows its lists, and what runs found (`runs.ts`) */
const NOT_SYNCED = [
  'display_weapon',
  'display_artifact',
  'display_character',
  'display_tool',
  'display_archive',
  'teamOptResults',
  'teamKqmResults',
]
const isSynced = (key: string) =>
  syncedEntries([[key, '{"teamOrder":["team_1"]}']]).has(key)

it('knows every kind of entry a database has', () => {
  const { dataManagers, dataEntries } = new ArtCharDatabase(
    1,
    new SandboxStorage()
  )
  for (const manager of dataManagers) {
    const key = manager.toStorageKey('team_1' as never)
    expect({ [key]: isSynced(key) }).toEqual({ [key]: true })
  }
  const isLeftOut = ({ key }: { key: string }) => !isSynced(key)
  expect(
    dataEntries
      .filter(isLeftOut)
      .map(({ key }) => key)
      .sort()
  ).toEqual([...NOT_SYNCED].sort())
})
