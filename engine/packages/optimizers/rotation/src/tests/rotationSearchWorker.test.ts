import { SandboxStorage } from '@genshin-optimizer/common/database'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest'
import type {
  RotationSearchCommand,
  RotationSearchReply,
} from '../rotationSearchPool'
import type { RotationSearchSetup } from '../rotationSearchScore'

const player = vi.hoisted(() => ({
  prepare: () => {},
  play: (_text: string): object | undefined => undefined,
}))
vi.mock('../rotationSearchScore', async (original) => ({
  ...(await original<object>()),
  rotationScorer: () => {
    player.prepare()
    return player.play
  },
}))

const worker = {
  postMessage: vi.fn<(reply: RotationSearchReply) => void>(),
  onmessage: (_: { data: RotationSearchCommand }) => {},
}
beforeAll(async () => {
  vi.stubGlobal('self', worker)
  vi.resetModules()
  await import('../rotationSearch.worker.js')
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

const snapshot = databaseSnapshot(
  new ArtCharDatabase(1, new SandboxStorage()),
  { teamId: 'team', artifacts: 'none' }
)
const setUp = () => {
  const setup = {} as RotationSearchSetup
  worker.onmessage({ data: { type: 'data', ...snapshot } })
  worker.onmessage({ data: { type: 'setup', key: 'builds', setup } })
}
const play = (...texts: string[]) => {
  const plays = texts.map((text) => ({ text }))
  const sent = { id: 1, key: 'builds', dataKey: snapshot.key, plays }
  worker.onmessage({ data: { type: 'play', ...sent } })
  return worker.postMessage.mock.lastCall?.[0]
}
beforeEach(() => {
  player.prepare = () => {}
  player.play = (text) => {
    if (text === 'nonsense') throw new Error('It can’t be played')
    // (Firefox throws a plain text)
    if (text === 'long') throw 'out of memory'
    return { text }
  }
})
afterEach(() => worker.postMessage.mockClear())

it('tells of a rotation that can’t be played', () => {
  setUp()
  expect(play('one', 'nonsense', 'two')).toEqual({
    type: 'played',
    id: 1,
    scores: [{ text: 'one' }, undefined, { text: 'two' }],
  })
})

it('fails as a whole where it has no memory left to play one, which says nothing about that', () => {
  setUp()
  expect(() => play('one', 'long')).toThrow('out of memory')
  player.prepare = () => {
    throw new Error('out of memory')
  }
  expect(setUp).toThrow('out of memory')
  expect(worker.postMessage).not.toHaveBeenCalled()
})
