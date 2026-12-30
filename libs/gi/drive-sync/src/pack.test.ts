import { Blob } from 'node:buffer'
import { pack, unpack } from './pack'

// (jsdom's can't be read as a stream)
Object.assign(globalThis, { Blob })

const texts = new Map([
  ['dbMeta', '{"name":"Größe 🌟 名前"}'],
  ['team_1', JSON.stringify({ notes: '🌟'.repeat(700_000) })],
  ['team_2', JSON.stringify({ notes: 'é'.repeat(300_000) })],
  ['artifact_1', '{"level":20}'],
  ['weapon_1', '{\n\t"key": "TheFlute"\n}'],
  ['empty', ''],
])

it('gives back what was packed, of any size', async () => {
  expect(await unpack(await pack(texts))).toEqual(texts)
  expect(await unpack(await pack(new Map()))).toEqual(new Map())
})

it('takes nothing of a file that is cut off or is something else', async () => {
  const packed = await pack(texts)
  await expect(unpack(packed.slice(0, -20))).rejects.toThrow()
  await expect(unpack(packed.slice(0, 200))).rejects.toThrow()
  await expect(unpack(new ArrayBuffer(50))).rejects.toThrow()
})

it('does not wait out of sight, where timers are slow', async () => {
  const timers = vi.spyOn(globalThis, 'setTimeout')
  await unpack(await pack(texts))
  expect(timers).toHaveBeenCalled()
  timers.mockClear()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await unpack(await pack(texts))
  expect(timers).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})
