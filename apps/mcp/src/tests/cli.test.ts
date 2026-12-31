import { AgentError } from '@genshin-optimizer/gi/agent/catalog'
import type { EnginePool } from '@genshin-optimizer/gi/agent/threads'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCommand } from '../cli'

vi.stubGlobal('__VERSION__', '1.2.3')

let out = ''
let errors = ''
let calls: [string, unknown][] = []
const pool: EnginePool = {
  run: async (name, input) => {
    calls.push([name, input])
    if (name === 'find_teams') throw new AgentError('Nobody is called that.')
    return { data: { dps: 1 }, text: '1 DPS', link: 'https://a.link' }
  },
  close: async () => {},
}

beforeEach(() => {
  out = ''
  errors = ''
  calls = []
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    out += text
    return true
  })
  vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
    errors += text
    return true
  })
})
afterEach(() => vi.restoreAllMocks())

describe('the command line', () => {
  it('runs one tool, as text or JSON', async () => {
    expect(await runCommand(['simulate_team', '{"members": []}'], pool)).toBe(0)
    expect(out).toBe('1 DPS\nLink: https://a.link\n')
    out = ''
    await runCommand(['get_guide', '--json'], pool)
    expect(JSON.parse(out)).toEqual({ dps: 1, link: 'https://a.link' })
    expect(calls).toEqual([
      ['simulate_team', { members: [] }],
      ['get_guide', {}],
    ])
  })

  it('loads a UID or a file first', async () => {
    await runCommand(['list_inventory', '--inventory', '100000001'], pool)
    await runCommand(['list_inventory', '--inventory', '~/good.json'], pool)
    expect(calls.map(([, input]) => input)).toEqual([
      { uid: '100000001' },
      {},
      { file: '~/good.json' },
      {},
    ])
  })

  it('explains itself and each tool', async () => {
    await runCommand(['--version'], pool)
    expect(out).toBe('1.2.3\n')
    out = ''
    await runCommand(['help'], pool)
    expect(out).toContain('simulate_team: Use this when')
    out = ''
    await runCommand(['help', 'simulate_team'], pool)
    expect(out).toContain('"rotation"')
    expect(calls).toEqual([])
  })

  it('fails with a reason', async () => {
    for (const [args, reason] of [
      [['find_teams'], 'Nobody is called that.'],
      [['simulate_team', 'Raiden'], 'The input is not JSON'],
      [['help', 'nothing'], 'There is no tool "nothing"'],
      [['simulate_team', '--fast'], '--fast'],
    ] as const) {
      errors = ''
      expect(await runCommand([...args], pool)).toBe(1)
      expect(errors).toContain(reason)
    }
  })
})
