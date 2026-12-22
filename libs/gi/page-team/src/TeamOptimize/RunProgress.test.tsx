import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptStep } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRunFinish } from './motion'
import { TeamRunLine } from './RunProgress'
import type { TeamOptRunState, TeamOptStatus } from './useTeamOptRun'
import { initStatus } from './useTeamOptRun'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (
      key: string,
      fallback?: string | { defaultValue?: string; [k: string]: unknown }
    ) =>
      typeof fallback === 'string'
        ? fallback
        : Object.entries(fallback ?? {}).reduce(
            (out, [k, v]) => out.replaceAll(`{{${k}}}`, String(v)),
            fallback?.defaultValue ?? key
          ),
  }),
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@genshin-optimizer/gi/ui')>()),
  CharacterName: ({ characterKey }: { characterKey: string }) => characterKey,
}))

const members = (['HuTao', 'Yelan', 'Xingqiu'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey }) as TeamOptMember
)
const step = (extra: Partial<TeamOptStep>): TeamOptStep => ({
  round: 1,
  maxRounds: 4,
  step: 1,
  steps: 3,
  characterKey: 'HuTao',
  stage: 'find',
  progress: 0.1,
  covers: 0.05,
  done: [],
  ...extra,
})

function show(status: TeamOptStatus, initial: TeamOptRunState) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const line = (state: TeamOptRunState, finished = false) => (
    <DatabaseContext.Provider value={{ database } as never}>
      <TeamRunLine
        teamId="team_0"
        state={state}
        status={status}
        finished={finished}
        members={members}
        optimizable={members}
        poolSize={812}
        blocked={false}
      >
        3 of 3 to optimize
      </TeamRunLine>
    </DatabaseContext.Provider>
  )
  const { rerender, container } = render(line(initial))
  return {
    text: () => container.textContent ?? '',
    update: (state: TeamOptRunState, finished = false) =>
      rerender(line(state, finished)),
  }
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

/** Numbers and lines at their value at once; on a phone or not */
const screenIs = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') || phone,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
beforeEach(() => {
  vi.useFakeTimers()
  screenIs(false)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('TeamRunLine', () => {
  const running = (): TeamOptRunState => ({
    type: 'running',
    startTime: performance.now(),
  })

  it('goes from getting ready through the run’s stages, with the best team so far', () => {
    const status = initStatus()
    const { text } = show(status, running())
    expect(screen.getByRole('status').textContent).toBe('Getting ready')
    expect(text()).toContain('812 artifacts to choose from')

    wait(600)
    const best = { total: 2_000_000, rotationTime: 20, gain: 0 }
    status.step = step({ best })
    wait(100)
    expect(screen.getByRole('status').textContent).toBe('Finding builds')
    expect(text()).toContain('Finding builds · HuTao')
    // (the team as it is: nothing gained yet)
    expect(text()).toContain('100,000DPS so far')
    expect(text()).not.toContain('+')

    wait(500)
    status.step = step({
      stage: 'swap',
      characterKey: 'Yelan',
      progress: 0.7,
      best: { total: 3_000_000, rotationTime: 20, gain: 0.5 },
    })
    wait(100)
    expect(text()).toContain('Swapping gear · Yelan')
    expect(text()).toContain('150,000DPS so far+50%')
  })

  it('has shorter labels on a phone, its figures whole', () => {
    screenIs(true)
    const status = initStatus()
    const { text } = show(status, running())
    expect(text()).toContain('812 artifacts')
    expect(text()).not.toContain('choose')
    status.step = step({
      best: { total: 3_000_000, rotationTime: 20, gain: 0.5 },
    })
    wait(600)
    expect(text()).toContain('150,000DPS+50%')
  })

  it('keeps whose turn it is up long enough to read, the progress moving meanwhile', () => {
    const status = initStatus()
    const { text } = show(status, running())
    const percent = () => Number(/(\d+)%\d+ s/.exec(text())?.[1])
    wait(600)
    status.step = step({})
    wait(100)
    const before = percent()
    status.step = step({ characterKey: 'Yelan', progress: 0.2 })
    wait(100)
    expect(text()).toContain('HuTao')
    expect(percent()).toBeGreaterThan(before)
    status.step = step({ characterKey: 'Xingqiu', progress: 0.3 })
    wait(400)
    // (the one it is at by then)
    expect(text()).toContain('Xingqiu')
  })

  it('tells the weapon it is at only in a long turn', () => {
    const status = initStatus()
    const { text } = show(status, running())
    wait(600)
    status.step = step({ weapon: 1, weapons: 7 })
    wait(200)
    expect(text()).not.toContain('weapon')
    status.step = step({ weapon: 3, weapons: 7, progress: 0.12 })
    wait(1_200)
    expect(text()).toContain('Finding builds · HuTao · weapon 3/7')
  })

  it('says it calculates when no build is searched, without a share', () => {
    const { text } = show(initStatus(), {
      type: 'running',
      startTime: performance.now(),
      evaluateOnly: true,
    })
    wait(300)
    expect(screen.getByRole('status').textContent).toBe('Calculating DPS')
    expect(text()).not.toContain('%')
    expect(text()).not.toContain('artifacts')
  })

  it('ends with what it found, then says what it did before the run', () => {
    const { text, update } = show(initStatus(), running())
    const evaluation = { members: {}, attacks: {}, unmet: {} }
    const done = (optimized: CharacterKey[]): TeamOptRunState => ({
      type: 'done',
      seconds: 3.5,
      savedAt: optimized.length,
      teamOpt: { ...initTeamOpt(), rotationTime: 20 },
      result: {
        builds: {},
        weapons: {},
        rounds: 1,
        optimized,
        before: { ...evaluation, total: 2_000_000 },
        after: { ...evaluation, total: 3_000_000 },
      },
    })
    update(done(['HuTao']), true)
    // (no build of the team's is another one here)
    expect(screen.getByRole('status').textContent).toBe('Already the best')
    expect(text()).toContain('150,000Team DPS+50%')
    update(done([]), true)
    expect(screen.getByRole('status').textContent).toBe('DPS calculated')
    update(done([]), false)
    expect(screen.queryByRole('status')).toBeNull()
    expect(text()).toContain('3 of 3 to optimize')
  })
})

describe('useRunFinish', () => {
  const follow = (foundAt?: number) =>
    renderHook(
      ({ running, foundAt }: { running: boolean; foundAt?: number }) =>
        !!useRunFinish(running, foundAt),
      { initialProps: { running: false, foundAt } }
    )

  it('tells for a moment that a run ended with its result', () => {
    const { result, rerender } = follow(1)
    expect(result.current).toBe(false)
    rerender({ running: true, foundAt: undefined })
    expect(result.current).toBe(false)
    rerender({ running: false, foundAt: 2 })
    expect(result.current).toBe(true)
    wait(10_000)
    expect(result.current).toBe(false)
  })

  it('tells it at once, with nothing else shown in between', () => {
    const shown: boolean[] = []
    const { rerender } = renderHook(
      (props: { running: boolean; foundAt?: number }) => {
        const finished = !!useRunFinish(props.running, props.foundAt)
        useLayoutEffect(() => {
          shown.push(finished)
        })
      },
      { initialProps: { running: true } }
    )
    rerender({ running: false, foundAt: 2 })
    expect(shown).toEqual([false, true])
  })

  it('says nothing of a run that was cancelled or failed', () => {
    const { result, rerender } = follow(1)
    rerender({ running: true, foundAt: undefined })
    // (cancelled: the last result again)
    rerender({ running: false, foundAt: 1 })
    expect(result.current).toBe(false)
    rerender({ running: true, foundAt: undefined })
    rerender({ running: false, foundAt: undefined })
    expect(result.current).toBe(false)
  })
})
