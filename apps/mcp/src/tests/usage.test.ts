import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AgentError, agentTools } from '@genshin-optimizer/gi/agent/catalog'
import type { SessionPost, ToolName } from '@genshin-optimizer/gi/usage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// biome-ignore lint/style/noRestrictedImports: the names alone, which the library keeps to itself
import names from '../../../../libs/gi/usage/src/names.json'
import { runCommand } from '../cli'
import { changeSettings, readSettings } from '../settings'
import { isInSandbox } from '../sitting'
import { createUsage, isCounting } from '../usage'

vi.stubGlobal('__VERSION__', '1.2.3')

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'stellar-usage-'))
  vi.stubEnv('XDG_CONFIG_HOME', folder)
  vi.stubEnv('CI', '')
  vi.stubEnv('DO_NOT_TRACK', '')
  vi.stubEnv('STELLAR_OPTIMIZER_USAGE', '')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true })
})

function counted(isOn = true, isCommand = false) {
  const told: SessionPost[] = []
  const usage = createUsage({
    ...{ isOn, isCommand },
    send: async (body) => {
      told.push(structuredClone(body))
    },
  })
  return { usage, told }
}

const fault = () =>
  Object.assign(new TypeError('no such file: /Users/somebody/Raiden.json'), {
    stack: `TypeError: no such file: /Users/somebody/Raiden.json
    at read (file:///Users/somebody/.npm/scripts/engine.mjs:12:345)
    at async file:///Users/somebody/.npm/scripts/data-Bt_4.mjs:1:20`,
  })

describe('what is told of a session', () => {
  it('is which tools were used and how that ended', async () => {
    vi.useFakeTimers()
    const { usage, told } = counted()
    const end = usage.begin('simulate_team', 'Claude Code')
    vi.advanceTimersByTime(1240)
    end()
    usage.begin('simulate_team', 'Claude Code')({ error: new AgentError('x') })
    usage.begin('search_rotations')({ error: 'aborted', isStopped: true })
    usage.begin('rank_builds')
    await usage.tell()
    expect(told).toEqual([
      {
        session: {
          ...{ host: isInSandbox() ? 'sandbox' : 'computer' },
          firsts: ['day', 'week', 'month', 'ever'],
          id: expect.stringMatching(/^[0-9a-f]{24}$/),
          n: 1,
          version: '1.2.3',
          app: 'Claude Code',
          os: expect.any(String),
          tools: {
            simulate_team: {
              started: 2,
              done: 1,
              seconds: [1.2],
              failed: { asked: 1 },
            },
            search_rotations: { started: 1, stopped: 1 },
            rank_builds: { started: 1 },
          },
        },
      },
    ])
    await usage.tell()
    expect(told).toHaveLength(1)
  })

  it('has of a fault its kind and place, not its words', async () => {
    const { usage, told } = counted()
    for (let i = 0; i < 2; i++)
      usage.begin('load_inventory')({ error: fault() })
    await usage.tell()
    expect(told[0]!.faults).toEqual([
      {
        tool: 'load_inventory',
        error: 'TypeError',
        places: ['engine.mjs:12:345', 'data-Bt_4.mjs:1:20'],
        times: 2,
      },
    ])
    expect(JSON.stringify(told)).not.toMatch(/somebody|Raiden/)
  })

  it('goes out soon after the first call, then every few minutes', async () => {
    vi.useFakeTimers()
    const { usage, told } = counted()
    usage.begin('simulate_team')()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(told).toHaveLength(1)
    for (let i = 0; i < 20; i++) usage.begin('simulate_team')()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(told).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(told).toHaveLength(2)
    expect(told[1]!.session).toMatchObject({
      id: told[0]!.session.id,
      n: 2,
      tools: { simulate_team: { started: 21, done: 21 } },
    })
    await vi.advanceTimersByTimeAsync(3_000_000)
    expect(told).toHaveLength(2)
  })

  it('is nothing when it is off, and a server that is away does no harm', async () => {
    const { usage, told } = counted(false)
    usage.begin('simulate_team')()
    await usage.tell()
    expect(told).toEqual([])
    const away = createUsage({
      isOn: true,
      send: () => Promise.reject(new Error('offline')),
    })
    away.begin('simulate_team')()
    await expect(away.tell()).resolves.toBeUndefined()
  })
})

describe('a sitting', () => {
  const NOON = Date.parse('2027-01-01T12:00:00Z')
  const MINUTES = 60_000
  /** An agent with a shell runs one command; what is told of it */
  async function command(tool: ToolName, ...end: [{ error: unknown }?]) {
    const { usage, told } = counted(true, true)
    usage.begin(tool, 'Command line')(...end)
    await usage.tell()
    return told[0]!.session
  }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOON)
  })

  it('is all the commands that follow each other within half an hour', async () => {
    const first = await command('simulate_team')
    vi.advanceTimersByTime(29 * MINUTES)
    await command('simulate_team', { error: new AgentError('x') })
    vi.advanceTimersByTime(29 * MINUTES)
    const third = await command('load_inventory')
    expect(third).toMatchObject({ id: first.id, n: 3, firsts: first.firsts })
    expect(third.tools).toEqual({
      simulate_team: {
        ...{ started: 2, done: 1, failed: { asked: 1 }, seconds: [0] },
        stopped: undefined,
      },
      load_inventory: { started: 1, done: 1, seconds: [0] },
    })
    vi.advanceTimersByTime(31 * MINUTES)
    const next = await command('get_guide')
    expect(next).toMatchObject({ n: 1, firsts: [] })
    expect(next.id).not.toBe(first.id)
  })

  it('says what it is the first one of, and nothing that tells computers apart', async () => {
    const all: (string[] | undefined)[] = []
    for (const day of [
      '2027-01-01',
      '2027-01-01',
      '2027-01-02',
      '2027-01-04',
    ]) {
      vi.setSystemTime(Date.parse(`${day}T12:00:00Z`) + all.length * 1000)
      const { usage, told } = counted()
      usage.begin('get_guide', 'Claude Code')()
      await usage.tell()
      const { session } = told[0]!
      expect(Object.keys(session).sort()).toEqual(
        'app firsts host id n os tools version'.split(' ')
      )
      all.push(session.firsts)
    }
    expect(all).toEqual([
      ['day', 'week', 'month', 'ever'],
      [],
      ['day'],
      ['day', 'week'],
    ])
  })

  it('of a server leaves the commands that go on alone', async () => {
    const { id } = await command('simulate_team')
    const { usage, told } = counted()
    usage.begin('get_guide', 'Claude Code')()
    await usage.tell()
    expect(told[0]!.session.id).not.toBe(id)
    expect((await command('simulate_team')).id).toBe(id)
  })

  it('ends when a server that goes on running was not used for half an hour', async () => {
    const { usage, told } = counted()
    usage.begin('simulate_team', 'Claude Desktop')()
    await usage.tell()
    vi.advanceTimersByTime(20 * MINUTES)
    usage.begin('simulate_team')()
    vi.advanceTimersByTime(24 * 60 * MINUTES)
    usage.begin('get_guide')()
    await usage.tell()
    const [first, more, next] = told.map(({ session }) => session)
    expect(told).toHaveLength(3)
    expect(more).toMatchObject({ id: first!.id, n: 2 })
    expect(more!.tools.simulate_team).toMatchObject({ started: 2, done: 2 })
    expect(next).toMatchObject({ n: 1, firsts: ['day'], app: 'Claude Desktop' })
    expect(next!.id).not.toBe(first!.id)
    expect(Object.keys(next!.tools)).toEqual(['get_guide'])
  })

  it('goes on while a tool is still at work', async () => {
    const { usage, told } = counted()
    const end = usage.begin('search_rotations', 'Claude Code')
    vi.advanceTimersByTime(40 * MINUTES)
    usage.begin('get_guide')()
    end()
    await usage.tell()
    expect(Object.keys(told.at(-1)!.session.tools)).toEqual([
      'search_rotations',
      'get_guide',
    ])
  })

  it('notes nothing while counts are off', async () => {
    const { usage } = counted(false, true)
    usage.begin('get_guide', 'Command line')()
    await usage.tell()
    expect(readdirSync(folder)).toEqual([])
  })

  it('is on a computer, or in a container where somebody is nobody', () => {
    expect(isInSandbox('darwin', 0)).toBe(false)
    expect(isInSandbox('win32', undefined)).toBe(false)
  })
})

describe('the switch', () => {
  it.each([
    [{}, true],
    [{ DO_NOT_TRACK: '1' }, false],
    [{ DO_NOT_TRACK: 'true' }, false],
    [{ DO_NOT_TRACK: '0' }, true],
    [{ STELLAR_OPTIMIZER_USAGE: 'false' }, false],
    [{ STELLAR_OPTIMIZER_USAGE: 'off' }, false],
    [{ STELLAR_OPTIMIZER_USAGE: 'true' }, true],
    // (Claude Desktop, where the extension's settings were never opened)
    // biome-ignore lint/suspicious/noTemplateCurlyInString: as it hands it over
    [{ STELLAR_OPTIMIZER_USAGE: '${user_config.usage}' }, true],
    [{ CI: 'true' }, false],
  ])('reads %o', (env, isOn) => {
    expect(isCounting(env, {})).toBe(isOn)
    expect(isCounting(env, { usage: false })).toBe(false)
  })

  it('is kept for every app by the command', async () => {
    const said: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
      said.push(String(text))
      return true
    })
    const pool = { run: vi.fn(), close: async () => {} }
    expect(readSettings()).toEqual({})
    expect(await runCommand(['usage'], pool)).toBe(0)
    expect(said.at(-1)).toMatch(/^Usage counts are on\./)
    expect(await runCommand(['usage', 'off'], pool)).toBe(0)
    expect(said.at(-1)).toMatch(/^Usage counts are off\. Saved in /)
    expect(isCounting()).toBe(false)
    vi.stubEnv('DO_NOT_TRACK', '1')
    expect(await runCommand(['usage', 'on'], pool)).toBe(0)
    expect(said.at(-1)).toContain('An environment variable keeps them off')
    changeSettings({ usage: true })
    expect(readSettings()).toEqual({ usage: true })
    expect(pool.run).not.toHaveBeenCalled()
  })
})

it('every tool has a name in the counts, which take no other', () => {
  expect(Object.keys(names.tools)).toEqual([
    ...Object.keys(agentTools),
    'share_picture',
    'open_team',
  ])
})
