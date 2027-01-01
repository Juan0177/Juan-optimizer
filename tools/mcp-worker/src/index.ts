/**
 * Stellar Optimizer for chats on the web, as an MCP server at `/api/mcp`. It calculates nothing: it
 * answers from the numbers the site is built with, and the card it comes with calculates any other
 * team on the player's device. It keeps nothing of what it is asked, and counts only which tool
 * answered in which app.
 */
import type { McpHttpHandler, Transport } from '@modelcontextprotocol/server'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { createServer } from './server'
import { CARD_PATH, serverCard } from './serverCard'
import { createSite } from './site'

export interface Env {
  SITE: string
  /** Cloudflare's store for counts (Workers Analytics Engine), read by tools/usage-worker/viewer */
  USED?: { writeDataPoint(point: { indexes: string[]; blobs: string[] }): void }
}

/** The apps that say who they are, by how they start */
const APPS: [form: RegExp, name: string][] = [
  [/^Claude/i, 'Claude'],
  [/^openai-mcp.*Codex/i, 'Codex'],
  [/^openai/i, 'ChatGPT'],
  [/^Google\b/i, 'Gemini'],
]
const appOf = (request: Request | undefined) => {
  const agent = request?.headers.get('User-Agent') ?? ''
  return APPS.find(([form]) => form.test(agent))?.[1] ?? 'Other'
}

/** The same tools without the card, for apps that load no scripts of other sites (Gemini) */
const TEXT_PATH = '/api/mcp/text'
const MAX_BODY = 64_000
const OPEN = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, Last-Event-ID, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

/** A person who opens the address, not a program */
const isBrowser = ({ method, headers }: Request) =>
  method === 'GET' && !!headers.get('Accept')?.includes('text/html')
const pathOf = ({ url }: Request) => new URL(url).pathname

function createHandler({ SITE, USED }: Env) {
  const site = createSite(SITE)
  return createMcpHandler(
    ({ requestInfo }) =>
      createServer(
        site,
        !requestInfo || pathOf(requestInfo) !== TEXT_PATH,
        (tool, ending) => {
          const app = appOf(requestInfo)
          USED?.writeDataPoint({ indexes: [app], blobs: [app, tool, ending] })
        }
      ),
    { maxRequestBodySize: MAX_BODY }
  )
}
let handler: McpHttpHandler | undefined

/**
 * One question of each kind before the first real one: Cloudflare gives an answer 10 ms but the start
 * of a Worker a second, and most of a first answer is the libraries setting themselves up. Neither
 * HTTP nor files work this early, so the server is asked directly and what it answers is of no use.
 */
async function warmUp() {
  const questions = [
    { method: 'tools/list', params: {} },
    { method: 'resources/list', params: {} },
    {
      method: 'tools/call',
      params: {
        name: 'get_team_dps',
        arguments: { members: [{ character: 'Furina' }] },
      },
    },
  ]
  let answers = 0
  await new Promise<void>((resolve, reject) => {
    const transport: Transport = {
      start: async () => {},
      close: async () => {},
      send: async () => {
        if (++answers === questions.length) resolve()
      },
    }
    createServer(createSite(''), true)
      .connect(transport)
      .then(() => {
        for (const [id, question] of questions.entries())
          transport.onmessage?.({ jsonrpc: '2.0', id, ...question })
      })
      .catch(reject)
  })
}
await warmUp().catch(() => {})

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { SITE } = env
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: OPEN })
    if (pathOf(request) === CARD_PATH) return serverCard(SITE)
    if (isBrowser(request)) return Response.redirect(`${SITE}/mcp/`, 302)
    handler ??= createHandler(env)
    const { status, headers, body } = await handler.fetch(request)
    const open = new Headers(headers)
    for (const [name, value] of Object.entries(OPEN)) open.set(name, value)
    return new Response(body, { status, headers: open })
  },
}
