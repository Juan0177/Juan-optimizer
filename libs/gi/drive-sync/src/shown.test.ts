import { show, showOff } from './shown'

const counted = vi.hoisted((): string[] => [])
vi.mock('@genshin-optimizer/gi/usage', () => ({
  countUse: (name: string) => counted.push(name),
}))

const account = { id: 'a', email: 'a@example.com' }
beforeEach(() => {
  showOff()
  counted.length = 0
})

describe('counts', () => {
  it('that the sync is on, and nothing of whose it is', () => {
    showOff({ account })
    show({ syncedAt: 1 })
    show({ isSyncing: true })
    expect(counted).toEqual(['drive-on'])
  })

  it('a problem as it comes up, not each time it is tried again', () => {
    showOff({ account })
    for (const problem of ['offline', 'offline', 'full'] as const)
      show({ problem })
    show({ problem: undefined })
    show({ problem: 'offline' })
    expect(counted.slice(1)).toEqual([
      'drive-offline',
      'drive-full',
      'drive-offline',
    ])
  })

  it('a sync that is no longer signed in as such', () => {
    showOff({ account, problem: 'signin' })
    expect(counted).toEqual(['drive-signed-out'])
  })

  it('why a sign-in did not work', () => {
    for (const signInProblem of ['denied', 'scope', 'failed'] as const) {
      show({ signInProblem: undefined, isConnecting: true })
      show({ signInProblem, isConnecting: false })
    }
    expect(counted).toEqual([
      'drive-cancelled',
      'drive-unticked',
      'drive-not-connected',
    ])
  })

  it('what comes in, what is asked, and the earlier versions', () => {
    const news = { from: 'Phone', isMuchGone: false, isReplaced: false }
    show({ news: { id: 1, ...news } })
    show({ isSyncing: true })
    show({ news: { id: 2, ...news } })
    show({ news: undefined })
    show({ questions: [{} as never] })
    show({ questions: [{} as never, {} as never], dialog: 'questions' })
    show({ questions: [], dialog: undefined })
    show({ dialog: 'versions' })
    show({ dialog: 'versions' })
    expect(counted).toEqual([
      'drive-news',
      'drive-news',
      'drive-asked',
      'drive-versions',
    ])
  })
})
