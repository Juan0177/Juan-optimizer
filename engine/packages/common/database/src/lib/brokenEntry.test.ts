import { DBCachedStorage } from './DBCachedStorage'
import { DBLocalStorage } from './DBLocalStorage'
import { SandboxStorage } from './SandboxStorage'
import { createMockStorage } from './test-utils'

afterEach(() => {
  vi.restoreAllMocks()
})

it.each([
  ['cached', new DBCachedStorage([], { write: async () => undefined })],
  ['local', new DBLocalStorage(createMockStorage())],
  ['sandbox', new SandboxStorage()],
])('%s storage: an entry that can’t be read is out of the data, its text kept', (_, storage) => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  storage.setString('build_1', '{"name":"cut o')
  storage.set('build_2', { name: 'whole' })
  expect(storage.get('build_1')).toBeUndefined()
  expect(storage.getString('build_1')).toBeUndefined()
  expect(storage.getString('broken_build_1')).toBe('{"name":"cut o')
  expect(storage.get('build_2')).toEqual({ name: 'whole' })
  expect(error).toHaveBeenCalledOnce()
})
