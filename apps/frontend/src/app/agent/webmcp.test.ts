import type { PageAgent, PageTool } from './pageAgent'
import { offerToBrowser } from './webmcp'

const tool = (name: string, over: Partial<PageTool> = {}): PageTool => ({
  name,
  title: name,
  description: `Use this to ${name}.`,
  inputSchema: { type: 'object' },
  isReading: true,
  isConsequential: false,
  ...over,
})

const agent = (call: PageAgent['call'] = vi.fn()): PageAgent => ({
  tools: [
    tool('simulate_team'),
    tool('equip_artifacts', { isReading: false, isConsequential: true }),
  ],
  call,
})

type Offered = Parameters<
  Parameters<typeof offerToBrowser>[0]['registerTool']
>[0]

/** A browser as Chrome is: a tool is there until its signal is aborted */
function browser({ refuses }: { refuses?: string } = {}) {
  const tools = new Map<string, Offered>()
  return {
    tools,
    context: {
      registerTool: async (
        offered: Offered,
        { signal }: { signal: AbortSignal }
      ) => {
        if (offered.name === refuses) throw new TypeError('not allowed')
        if (signal.aborted) return
        tools.set(offered.name, offered)
        signal.addEventListener('abort', () => tools.delete(offered.name))
      },
      waitForToolsUntil: vi.fn(),
    },
  }
}

describe('the tools offered to the browser’s agent', () => {
  it('are all there, saying what they change, until taken away', async () => {
    const { tools, context } = browser()
    const takeAway = offerToBrowser(context, async () => agent())
    await context.waitForToolsUntil.mock.calls[0]![0]
    expect([...tools.keys()]).toEqual(['simulate_team', 'equip_artifacts'])
    expect(tools.get('simulate_team')!.annotations).toMatchObject({
      readOnlyHint: true,
      consequentialHint: false,
    })
    expect(tools.get('equip_artifacts')!.annotations).toMatchObject({
      readOnlyHint: false,
      consequentialHint: true,
    })
    takeAway()
    expect(tools.size).toBe(0)
  })

  it('are none when one is refused', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { tools, context } = browser({ refuses: 'equip_artifacts' })
    offerToBrowser(context, async () => agent())
    await context.waitForToolsUntil.mock.calls[0]![0]
    expect(tools.size).toBe(0)
    expect(warned).toHaveBeenCalledOnce()
    warned.mockRestore()
  })

  it('answer in words, with the name to say it by, and say what went wrong', async () => {
    const { tools, context } = browser()
    const call = vi.fn(async (name: string) => {
      if (name === 'equip_artifacts') throw new Error('Nothing to equip.')
      return { name: 'team-3', text: '75,379 DPS', data: {} }
    })
    offerToBrowser(context, async () => agent(call))
    await context.waitForToolsUntil.mock.calls[0]![0]
    const { signal } = new AbortController()
    const input = { members: [] }
    expect(await tools.get('simulate_team')!.execute(input, { signal })).toBe(
      '75,379 DPS\nName: team-3'
    )
    expect(call).toHaveBeenCalledWith('simulate_team', input, { signal })
    // (Chrome before 153 gives no signal)
    expect(await tools.get('equip_artifacts')!.execute({})).toBe(
      'This did not work: Nothing to equip.'
    )
  })
})
