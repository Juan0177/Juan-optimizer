import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmStep } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KqmProgress } from './KqmProgress'
import { i18nStub, withMemoryLocalStorage } from './tests/replayTeam'
import { startKqmRun } from './useKqmRun'

/** The search left out: a test reports its steps and ends it */
const search = vi.hoisted(
  (): { onStep?: (step: KqmStep) => void; end?: () => void } => ({})
)
vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  runTeamKqm: ({ onStep }: { onStep: (step: KqmStep) => void }) =>
    new Promise((resolve) => {
      search.onStep = onStep
      search.end = () => resolve(undefined)
    }),
}))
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

const members: CharacterKey[] = ['HuTao', 'Yelan']
const step = (extra: Partial<KqmStep>): KqmStep => ({
  stage: 'find',
  characterKey: 'HuTao',
  progress: 0.1,
  covers: 0.1,
  tried: 0,
  ...extra,
})

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** The search says where it is, and the bar shows it */
const report = async (extra: Partial<KqmStep>, ms = 600) => {
  search.onStep?.(step(extra))
  await wait(ms)
}

/** A team's bar, and the run it follows */
function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = database.teams.new({
    loadoutData: members.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const run = () =>
    act(() => {
      void startKqmRun(database, 'F', i18nStub, teamId, initTeamOpt())
      return vi.advanceTimersByTimeAsync(300)
    })
  const { container } = render(
    <DatabaseContext.Provider value={{ database } as never}>
      <KqmProgress teamId={teamId} members={members} startTime={0} />
    </DatabaseContext.Provider>
  )
  const text = () => container.textContent ?? ''
  return {
    run,
    text,
    title: () => screen.getByRole('status').textContent,
    percent: () => Number(/(\d+)%/.exec(text())?.[1]),
  }
}

/** Numbers and lines at their value at once; on a phone or not */
const screenIs = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') || phone,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
withMemoryLocalStorage()
beforeEach(() => {
  vi.useFakeTimers()
  screenIs(false)
})
afterEach(async () => {
  cleanup()
  search.end?.()
  await vi.advanceTimersByTimeAsync(300)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('KqmProgress', () => {
  it('goes from getting ready through the run’s stages, with the best team so far', async () => {
    const { run, text, title } = setup()
    await run()
    expect(title()).toBe('Getting ready')

    await report({ tried: 12_400 })
    expect(text()).toContain('Finding builds · HuTao')
    expect(text()).toContain('12.4K builds tried')

    const best = { total: 2_000_000, rotationTime: 20 }
    await report({ characterKey: 'Yelan', tried: 20_000, best })
    expect(text()).toContain('Finding builds · Yelan')
    expect(text()).toContain('100,000DPS so far')
    expect(text()).toContain('20K builds · ')

    await report({ stage: 'improve', progress: 0.5, best })
    expect(title()).toBe('Improving builds')
    await report({ stage: 'rank', characterKey: undefined, progress: 0.7 })
    expect(title()).toBe('Ranking gear')
    await report({ stage: 'check', characterKey: undefined, progress: 0.8 })
    expect(title()).toBe('Final check')
  })

  it('says where it is within a turn only when that takes long', async () => {
    const { run, text } = setup()
    await run()
    const count = { of: 'weapons', done: 11, total: 45 } as const
    await report({ count })
    expect(text()).not.toContain('weapon')
    await report({ count }, 1_000)
    expect(text()).toContain('Finding builds · HuTao · weapon 12/45')
    await report({ count: { of: 'artifacts', done: 3, total: 10 } })
    expect(text()).toContain('HuTao · artifacts 3/10')

    const options = { of: 'options', done: 120, total: 373 } as const
    const all = { characterKey: undefined, count: options }
    await report({ ...all, stage: 'rank', progress: 0.7 }, 1_600)
    expect(text()).toContain('Ranking gear · 120/373')
    await report({ ...all, stage: 'check', progress: 0.8 }, 1_600)
    expect(text()).toContain('Final check · ranking 120/373')
  })

  it('has shorter labels on a phone', async () => {
    screenIs(true)
    const { run, text } = setup()
    await run()
    await report({ tried: 12_400 })
    expect(text()).toContain('12.4K builds')
    expect(text()).not.toContain('tried')
    await report({ best: { total: 2_000_000, rotationTime: 20 } })
    expect(text()).toContain('100,000DPS')
    expect(text()).not.toContain('so far')
  })

  it('moves on during a long step, never back, and starts over with the next run', async () => {
    const { run, title, percent } = setup()
    await run()
    const shown = [percent()]
    for (const progress of [0.2, 0.4, 0.4]) {
      await report({ progress }, 200)
      shown.push(percent())
      await wait(2_000)
      shown.push(percent())
    }
    expect(shown).toEqual([...shown].sort((a, b) => a - b))
    expect(shown[2]).toBeGreaterThan(shown[1])
    // (it goes on past what the step was taken for, ever slower)
    expect(shown.at(-1)).toBeGreaterThan(shown.at(-2)!)
    expect(shown.at(-1)).toBeLessThan(75)

    await run()
    expect(title()).toBe('Getting ready')
    expect(percent()).toBeLessThan(5)
  })
})
