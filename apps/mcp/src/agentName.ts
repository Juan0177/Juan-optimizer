import type { McpServer, ServerContext } from '@modelcontextprotocol/server'
import { CLIENT_INFO_META_KEY } from '@modelcontextprotocol/server'

/** Apps that only give the name they have in code */
const NAMES: Record<string, string> = {
  'claude-ai': 'Claude',
  'claude-code': 'Claude Code',
  'codex-mcp-client': 'Codex',
  'cursor-vscode': 'Cursor',
  'openai-mcp': 'ChatGPT',
}

const isWritten = (name: string) => /\p{Lu}/u.test(name)

/** What a player knows the app by that asks ("Claude Code"): absent where it does not say */
export function agentNameOf(
  { server }: McpServer,
  { mcpReq }: ServerContext
): string | undefined {
  // (newer clients say it with each request, the others once, when they connect)
  const envelope: Record<string, unknown> = mcpReq.envelope ?? {}
  const app = (envelope[CLIENT_INFO_META_KEY] ?? server.getClientVersion()) as
    | { name?: string; title?: string }
    | undefined
  const name = app?.name ?? ''
  return app?.title || NAMES[name] || (isWritten(name) ? name : undefined)
}
