/**
 * The chat this card is shown in (ChatGPT, Claude…), spoken to as MCP Apps says: JSON-RPC messages
 * to the page around it (https://github.com/modelcontextprotocol/ext-apps, version 2026-01-26)
 */
const PROTOCOL = '2026-01-26'
const UNKNOWN_METHOD = -32601

/** What the chat looks like. Its changes come with only what is different. */
export interface ChatLook {
  theme?: 'light' | 'dark'
  styles?: {
    variables?: Record<string, string | undefined>
    css?: { fonts?: string }
  }
  safeAreaInsets?: Record<'top' | 'right' | 'bottom' | 'left', number>
}
export interface ToolResult {
  _meta?: Record<string, unknown>
  isError?: boolean
}
interface Handlers {
  /** `input`: what the tool was asked with */
  onResult: (result: ToolResult, input: unknown) => void
  onLook: (look: ChatLook) => void
}
type Params = Record<string, unknown>
interface Message {
  jsonrpc?: string
  id?: number | string
  method?: string
  params?: Params
  result?: unknown
  error?: { message?: string }
}

export function connectToChat(
  name: string,
  { onResult, onLook }: Handlers,
  chat: Window = window.parent
) {
  const waiting = new Map<number | string, (answer: Message) => void>()
  const send = (message: Message) =>
    chat.postMessage({ jsonrpc: '2.0', ...message }, '*')
  const tell = (method: string, params: Params = {}) => send({ method, params })
  const ask = <Answer>(method: string, params: Params) =>
    new Promise<Answer>((resolve, reject) => {
      const id = waiting.size + 1
      waiting.set(id, ({ result, error }) =>
        error ? reject(new Error(error.message)) : resolve(result as Answer)
      )
      send({ id, method, params })
    })

  let input: unknown
  addEventListener('message', ({ source, data }: MessageEvent<Message>) => {
    if (source !== chat || data?.jsonrpc !== '2.0') return
    const { id, method, params = {} } = data
    if (method === 'ui/notifications/tool-input') input = params['arguments']
    else if (method === 'ui/notifications/tool-result') onResult(params, input)
    else if (method === 'ui/notifications/host-context-changed') onLook(params)
    else if (id === undefined) return
    else if (!method) waiting.get(id)?.(data)
    else if (method === 'ping' || method === 'ui/resource-teardown')
      send({ id, result: {} })
    else
      send({ id, error: { code: UNKNOWN_METHOD, message: 'Unknown' } as never })
  })

  let told = ''
  const tellSize = () => {
    const height = Math.ceil(
      document.documentElement.getBoundingClientRect().height
    )
    const size = `${innerWidth} ${height}`
    if (size === told) return
    told = size
    tell('ui/notifications/size-changed', { width: innerWidth, height })
  }

  void ask<{ hostContext?: ChatLook }>('ui/initialize', {
    protocolVersion: PROTOCOL,
    appInfo: { name, version: '1.0.0' },
    appCapabilities: {},
  }).then(({ hostContext }) => {
    if (hostContext) onLook(hostContext)
    tell('ui/notifications/initialized')
    new ResizeObserver(tellSize).observe(document.body)
  })

  return {
    openLink: (url: string) => ask('ui/open-link', { url }),
    /** What the model knows of the card from now on */
    tellModel: (text: string) =>
      ask('ui/update-model-context', { content: [{ type: 'text', text }] }),
  }
}
