import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFeedback } from './feedback.mjs'

const [OLD, NEW] = [
  'fb:2026-12-27T10:00:00.000Z:aaaa1111',
  'fb:2026-12-28T10:00:00.000Z:bbbb2222',
]
const WEBP = `data:image/webp;base64,${Buffer.from('a picture').toString('base64')}`
const partOf = (kind, key, n) =>
  [kind, key.slice(3), n].filter((x) => x !== undefined).join(':')

const message = (key, more = {}) =>
  JSON.stringify({
    ...{ at: key.slice(3, 27), kind: 'bug', message: 'It is wrong' },
    ...{ page: '/teams/t1/optimize?x=1', site: 'www.example.com' },
    browser:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0',
    ...more,
  })

let values
let asked
let isDown
let home
/** Workers KV, as wrangler prints it */
const kv = async (what, how, name) => {
  asked.push(`${what} ${how}`)
  if (isDown) throw new Error('no connection to Cloudflare')
  if (how === 'list')
    return JSON.stringify(
      Object.keys(values)
        .filter((key) => key.startsWith('fb:'))
        .map((name) => ({ name }))
    )
  if (what === 'key') return `${values[name]}\n`
  const keys = JSON.parse(readFileSync(name, 'utf8'))
  if (how === 'get')
    return JSON.stringify(
      Object.fromEntries(keys.map((key) => [key, values[key] ?? null]))
    )
  for (const key of keys) delete values[key]
  return 'Success!'
}
const open = () => createFeedback({ where: '--remote', home, kv })
const kept = () => {
  try {
    return readdirSync(join(home, 'feedback')).filter(
      (x) => x !== 'messages.json'
    )
  } catch {
    return []
  }
}
const state = () => JSON.parse(readFileSync(join(home, 'state.json'), 'utf8'))

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'feedback-'))
  asked = []
  isDown = false
  values = {
    [OLD]: message(OLD),
    [NEW]: message(NEW, { context: true, images: 1, data: true }),
    [partOf('ctx', NEW)]: JSON.stringify({
      team: {
        name: 'My team',
        members: [{ key: 'Furina' }, { key: 'Noelle' }],
      },
    }),
    [partOf('img', NEW, 0)]: WEBP,
    [partOf('db', NEW)]: gzipSync(
      JSON.stringify({ format: 'GOOD', notes: 'x'.repeat(200) })
    ).toString('base64'),
  }
  return () => rmSync(home, { recursive: true })
})

describe('reading', () => {
  it('lists the newest first, as the page shows them', async () => {
    writeFileSync(
      join(home, 'state.json'),
      JSON.stringify({ [OLD]: { status: 'deferred' } })
    )
    const feedback = open()
    await feedback.list()
    await vi.waitFor(() => expect(kept()).toHaveLength(2))
    const { items } = await feedback.list()
    expect(items).toMatchObject([
      {
        ...{ key: NEW, id: 'bbbb2222', status: 'new' },
        ...{ pageName: 'Team optimize', site: 'example.com' },
        ...{ browser: 'Firefox 162', system: 'Windows' },
        about: { team: 'My team', members: ['Furina', 'Noelle'] },
      },
      { key: OLD, status: 'deferred', about: undefined },
    ])
  })
  it('reads each message once, and keeps it with its details and screenshots', async () => {
    await open().list()
    await vi.waitFor(() => expect(kept()).toHaveLength(2))
    asked = []
    const again = open()
    expect((await again.list('refresh')).items).toHaveLength(2)
    expect((await again.details(NEW)).team.name).toBe('My team')
    expect(await again.picture(NEW, 0)).toEqual({
      type: 'image/webp',
      bytes: Buffer.from('a picture'),
    })
    expect(asked).toEqual(['key list'])
  })
  it('keeps them for this user only', async () => {
    await open().list()
    await vi.waitFor(() => expect(kept()).toHaveLength(2))
    for (const name of [...kept(), 'messages.json'])
      expect(statSync(join(home, 'feedback', name)).mode & 0o077).toBe(0)
  })
  it('lists no longer what was removed elsewhere', async () => {
    const feedback = open()
    await feedback.list()
    delete values[OLD]
    const { items } = await feedback.list('refresh')
    expect(items.map((x) => x.key)).toEqual([NEW])
  })
  it('does not call it empty when nothing could be read', async () => {
    isDown = true
    const feedback = open()
    const { error, items } = await feedback.list()
    expect(error).toBe('no connection to Cloudflare')
    expect(items).toBeUndefined()
    isDown = false
    expect((await feedback.list('refresh')).items).toHaveLength(2)
  })
  it('shows what it kept while Cloudflare does not answer', async () => {
    await open().list()
    isDown = true
    const { error, items } = await open().list('settled')
    expect(error).toBe('no connection to Cloudflare')
    expect(items).toHaveLength(2)
  })
  it('gives out a screenshot only as a picture', async () => {
    values[partOf('img', NEW, 0)] = 'data:text/html;base64,PGI+'
    const feedback = open()
    await feedback.list()
    expect(await feedback.picture(NEW, 0)).toBeFalsy()
    expect(await feedback.picture(NEW, 1)).toBeUndefined()
    expect(await feedback.picture('fb:none', 0)).toBeUndefined()
  })
  it("gives the sender's data as the site imports it", async () => {
    const feedback = open()
    await feedback.list()
    expect(JSON.parse(await feedback.data(NEW)).format).toBe('GOOD')
    expect(await feedback.data(OLD)).toBeUndefined()
  })
})

describe('what was done', () => {
  it('is kept in state.json, which other tools read: no entry is new', async () => {
    const feedback = open()
    await feedback.list()
    feedback.mark(OLD, 'done')
    expect(state()).toEqual({
      [OLD]: { status: 'done', at: expect.any(String) },
    })
    feedback.mark(OLD, 'new')
    expect(state()).toEqual({})
    feedback.mark(OLD, 'notbug')
    expect((await feedback.list()).items[1].status).toBe('notbug')
    expect(() => feedback.mark(OLD, 'gone')).toThrow()
    expect(() => feedback.mark('fb:none', 'done')).toThrow()
  })
  it('removes a message with all that came with it, here and there', async () => {
    const feedback = open()
    await feedback.list()
    await vi.waitFor(() => expect(kept()).toHaveLength(2))
    feedback.mark(NEW, 'seen')
    await feedback.remove(NEW)
    expect(Object.keys(values)).toEqual([OLD])
    expect(kept()).toEqual([])
    expect(state()).toEqual({})
    expect((await open().list()).items.map((x) => x.key)).toEqual([OLD])
  })
  it('keeps a message that could not be removed', async () => {
    const feedback = open()
    await feedback.list()
    isDown = true
    await expect(feedback.remove(NEW)).rejects.toThrow('no connection')
    expect((await feedback.list()).items).toHaveLength(2)
  })
})
