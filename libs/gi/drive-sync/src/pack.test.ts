import type { Changes } from './entries'
import { isSameText, unescaped } from './json'
import { changesIn, hasNone, pack, packedChanges, unpack } from './pack'
import { escaped } from './testKit'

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

describe('a text with its letters escaped', () => {
  it.each([
    { name: '夢見月 🌟 Größe', notes: 'C:\\u5922 \\ "\\"' },
    { name: 'no letters', notes: '\n\t\u0001\u001f \ud83c \udf1f' },
    { name: '\\', notes: '\\\\u5922\u5922' },
  ])('is the same as one without: %o', (value) => {
    const text = JSON.stringify(value)
    expect(JSON.parse(escaped(text))).toEqual(value)
    expect(unescaped(escaped(text))).toBe(text)
    expect(unescaped(text)).toBe(text)
    expect(isSameText(text, escaped(text))).toBe(true)
    expect(isSameText(escaped(text), escaped(text))).toBe(true)
    expect(isSameText(escaped(text), JSON.stringify({ ...value, a: 1 }))).toBe(
      false
    )
  })

  it('is packed as one without, and is the text that is known here', async () => {
    const here = new Map([...texts].map(([key, text]) => [key, escaped(text)]))
    expect(await pack(here)).toEqual(await pack(texts))
    const known = await unpack(await pack(texts), here)
    expect(known).toEqual(here)
  })
})

describe('what is otherwise', () => {
  const few: Changes = [
    ['team_9', null],
    ['team_1', '{"name":"Größe 🌟 名前"}'],
  ]

  it('stays the list that older versions of the site read, unless it is much', async () => {
    const more: Changes = [...few, ['team_8', 'x'.repeat(9_000_000)]]
    expect(await packedChanges(more)).toBe(more)
    expect(await changesIn(more)).toBe(more)
    expect([hasNone(few), hasNone([])]).toEqual([false, true])
  })

  it('is packed where it is much, with what is gone', async () => {
    const team = JSON.stringify({ name: 'Team '.repeat(2_100_000) })
    const much: Changes = [...few, ['team_8', team]]
    const packed = await packedChanges(much)
    expect(packed).toHaveProperty('gone', ['team_9'])
    expect(hasNone(packed)).toBe(false)
    const known = new Map([['team_8', team]])
    expect(new Map(await changesIn(packed, known))).toEqual(new Map(much))
  })
})
