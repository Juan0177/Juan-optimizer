import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AgentAccess } from './AgentAccess'
import { agentWork } from './work'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => ({}),
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (
      _key: string,
      said: string | { defaultValue: string; percent?: number }
    ) =>
      typeof said === 'string'
        ? said
        : said.defaultValue.replace('{{percent}}', String(said.percent)),
  }),
}))
afterEach(cleanup)

describe('the note that an agent is calculating', () => {
  it('shows how far it is; Stop stops all of it, closing only hides it', () => {
    render(<AgentAccess />)
    expect(screen.queryByRole('status')).toBeNull()
    const stop = vi.fn()
    let work!: ReturnType<typeof agentWork.start>
    act(() => {
      work = agentWork.start(stop)
      work.progress(0.424)
    })
    expect(screen.getByRole('status').textContent).toContain(
      'An AI agent is calculating… 42%'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(stop).not.toHaveBeenCalled()
    act(() => work.end())
    // the next one shows again
    act(() => {
      work = agentWork.start(stop)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(stop).toHaveBeenCalledOnce()
    act(() => work.end())
  })

  it('leaves the tools where scripts on the page find them', () => {
    render(<AgentAccess />)
    expect(window.stellarOptimizer).toMatchObject({
      tools: expect.any(Function),
      call: expect.any(Function),
    })
  })
})
