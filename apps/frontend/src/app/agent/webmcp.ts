import type { PageAgent, PageAnswer, PageTool } from './pageAgent'

/** What browsers give a page for its tools (https://developer.chrome.com/docs/ai/webmcp) */
interface ModelContext {
  registerTool: (
    tool: {
      name: string
      title: string
      description: string
      inputSchema: object
      annotations: {
        readOnlyHint: boolean
        consequentialHint: boolean
        untrustedContentHint: boolean
      }
      execute: (
        input: unknown,
        options?: { signal?: AbortSignal }
      ) => Promise<string>
    },
    options: { signal: AbortSignal }
  ) => Promise<unknown> | undefined
  /** From Chrome 160 on */
  waitForToolsUntil?: (ready: Promise<unknown>) => void
}

export const modelContext = () =>
  (document as { modelContext?: ModelContext }).modelContext

const shown = ({ name, text }: PageAnswer) =>
  name ? `${text}\nName: ${name}` : text

/**
 * Offers the site's tools to the browser's own agent: all of them, or none when one is refused.
 * What comes back takes them away.
 */
export function offerToBrowser(
  context: ModelContext,
  load: () => Promise<PageAgent>
) {
  const offered = new AbortController()
  const register = (agent: PageAgent, tool: PageTool) =>
    context.registerTool(
      {
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          readOnlyHint: tool.isReading,
          consequentialHint: tool.isConsequential,
          // (names of teams and builds may be other people's: a team link brings them)
          untrustedContentHint: true,
        },
        execute: async (input, { signal } = {}) => {
          try {
            return shown(await agent.call(tool.name, input, { signal }))
          } catch (error) {
            // (said as an answer: what a refused promise says does not reach every agent)
            return `This did not work: ${error instanceof Error ? error.message : String(error)}`
          }
        },
      },
      { signal: offered.signal }
    )
  const ready = load()
    .then((agent) =>
      Promise.all(agent.tools.map((tool) => register(agent, tool)))
    )
    .catch((error: unknown) => {
      if (offered.signal.aborted) return
      console.warn('The tools for AI agents are not available', error)
      offered.abort()
    })
  context.waitForToolsUntil?.(ready)
  return () => offered.abort()
}
