import { AgentError, agentTools } from '@genshin-optimizer/gi/agent/catalog'
import type { EnginePool } from '@genshin-optimizer/gi/agent/threads'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import type { McpServer, ServerContext } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentNameOf } from '../agentName'
import { createServer } from '../server'

vi.stubGlobal('__VERSION__', '1.2.3')

const LINK = 'https://stellaroptimizer.com/#/teams/import?data=z.abc'
const KQM = {
  dps: 49_000,
  rotationSeconds: 20,
  damagePerRotation: 980_000,
  members: [{ dps: 49_000, damagePerRotation: 980_000, sharePercent: 100 }],
}

/** Answers without calculating */
const pool: EnginePool = {
  run: async (name, input, { onProgress } = {}) => {
    const { rotation } = input as { rotation?: string }
    if (rotation === 'nonsense') throw new AgentError('Write it like this.')
    if (rotation === 'fault') throw new Error('x is undefined')
    onProgress?.({ progress: 0.5, message: 'Half' })
    return {
      data: { dps: 50_000 },
      text: '50,000 DPS',
      ...(name === 'simulate_team' && { link: LINK, kqm: KQM }),
    }
  },
  close: async () => {},
}

const open: { close: () => Promise<void> }[] = []
async function connected(
  app: { name: string; title?: string } = { name: 'test' }
) {
  const [near, far] = InMemoryTransport.createLinkedPair()
  const server = createServer(pool)
  const client = new Client({ version: '1', ...app })
  open.push(client, server)
  await Promise.all([server.connect(far), client.connect(near)])
  return client
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((one) => one.close()))
})

const members = [{ character: 'Raiden' }]
const simulate = (client: Client, input: object = {}) =>
  client.callTool({ name: 'simulate_team', arguments: { members, ...input } })
const textOf = ({ content }: Awaited<ReturnType<typeof simulate>>) =>
  content.map((part) => (part.type === 'text' ? part.text : '')).join('\n')

describe('the MCP server', () => {
  it('says what it is and what it can do', async () => {
    const client = await connected()
    expect(client.getServerVersion()).toMatchObject({
      name: 'stellar-optimizer',
      version: '1.2.3',
    })
    expect(client.getInstructions()).toContain('open_team')
    const { tools } = await client.listTools()
    expect(tools.map(({ name }) => name)).toEqual([
      ...Object.keys(agentTools),
      'share_picture',
      'open_team',
    ])
    for (const { name, title, description, annotations } of tools) {
      expect(title, name).toBeTruthy()
      expect(description, name).toMatch(/^Use this /)
      // (a client asks before each call of a tool that changes something: none does)
      expect(annotations, name).toMatchObject({
        // (a picture is saved as a file)
        readOnlyHint: name !== 'share_picture',
        destructiveHint: false,
      })
    }
    // (every conversation carries the list: it has to stay small)
    expect(JSON.stringify(tools).length).toBeLessThan(42_000)
  })

  it('hands the KQM tab’s own numbers on for the site’s pages, not as the answer', async () => {
    const { content, structuredContent, _meta } = await simulate(
      await connected()
    )
    expect(_meta?.['stellaroptimizer.com/kqm']).toEqual(KQM)
    expect(JSON.stringify([content, structuredContent])).not.toContain('49')
  })

  it('gives each team a name, and shows the team by it', async () => {
    const client = await connected()
    const first = await simulate(client)
    expect(textOf(first)).toBe('50,000 DPS\nName: team-1')
    expect(first.structuredContent).toEqual({ name: 'team-1', dps: 50_000 })
    await simulate(client)
    const shown = await client.callTool({
      name: 'open_team',
      arguments: { team: 'team-2', onlyLink: true },
    })
    expect(shown.structuredContent).toEqual({ isOpened: false, link: LINK })
    const unknown = await client.callTool({
      name: 'open_team',
      arguments: { team: 'team-9' },
    })
    expect(unknown.isError).toBe(true)
    expect(textOf(unknown)).toContain('There are: team-1, team-2.')
  })

  it('hands a tool that goes on from a team the team it names', async () => {
    const run = vi.spyOn(pool, 'run')
    const client = await connected()
    run.mockResolvedValueOnce({
      data: { team: { members, rotation: 'Raiden E' } },
      text: '50,000 DPS',
      link: LINK,
    })
    await simulate(client)
    const compare = (team: string) =>
      client.callTool({
        name: 'compare_bursts',
        arguments: { team, who: ['Raiden'] },
      })
    await compare('team-1')
    expect(run.mock.lastCall?.slice(0, 2)).toEqual([
      'compare_bursts',
      { members, rotation: 'Raiden E', who: ['Raiden'] },
    ])
    expect(textOf(await compare('team-9'))).toContain('There are: team-1')
  })

  it('answers a mistake with what to do about it', async () => {
    const client = await connected()
    const wrong = await simulate(client, { rotation: 'nonsense' })
    expect(wrong.isError).toBe(true)
    expect(textOf(wrong)).toBe('Write it like this.')
    const fault = await simulate(client, { rotation: 'fault' })
    expect(fault.isError).toBe(true)
    expect(textOf(fault)).toMatch(/x is undefined.*Feedback button/)
    const unread = await simulate(client, { members: [] })
    expect(unread.isError).toBe(true)
    expect(textOf(unread)).toMatch(/expected array to have >=1 items/)
  })

  it('says how far a call is, when asked to', async () => {
    const client = await connected()
    const heard: unknown[] = []
    await client.callTool(
      { name: 'simulate_team', arguments: { members } },
      { onprogress: (progress) => heard.push(progress) }
    )
    expect(heard).toEqual([{ progress: 0.5, total: 1, message: 'Half' }])
  })

  it.each([
    [{ name: 'claude-code', title: 'Claude Code' }, 'Claude Code'],
    [{ name: 'claude-ai' }, 'Claude'],
    [{ name: 'Zed' }, 'Zed'],
    [{ name: 'some-client' }, undefined],
  ])('lets a team say which app it is from: %o', async (app, agentName) => {
    const run = vi.spyOn(pool, 'run')
    await simulate(await connected(app))
    expect(run.mock.lastCall?.[2]).toMatchObject({ agentName })
  })

  it('knows the app too where each request names it', () => {
    const server = { server: { getClientVersion: () => undefined } }
    const context = {
      mcpReq: {
        envelope: {
          'io.modelcontextprotocol/clientInfo': { name: 'codex-mcp-client' },
        },
      },
    }
    expect(
      agentNameOf(
        server as unknown as McpServer,
        context as unknown as ServerContext
      )
    ).toBe('Codex')
  })
})
