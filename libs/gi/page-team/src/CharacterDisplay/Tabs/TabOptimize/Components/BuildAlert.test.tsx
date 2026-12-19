// @vitest-environment jsdom
import { createTheme, ThemeProvider } from '@mui/material'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import en from '../../../../../../localization/assets/locales/en/page_character_optimize.json'
import type { BuildStatus, BuildStatusStore } from './BuildAlert'
import BuildAlert from './BuildAlert'
import { BuildsHeader } from './BuildsHeader'

vi.mock('@genshin-optimizer/gi/ui', () => ({
  HitModeToggle: () => null,
  ReactionToggle: () => null,
}))
vi.mock('../../../CompareBtn', () => ({ default: () => null }))
vi.mock('../ScalesWith', () => ({ default: () => null }))

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['page_character_optimize'],
  defaultNS: 'page_character_optimize',
  resources: { en: { page_character_optimize: en } },
  initImmediate: false,
})

const theme = createTheme({ palette: { mode: 'dark' } })

const neverRun: BuildStatus = {
  type: 'inactive',
  tested: 0,
  failed: 0,
  skipped: 0,
  total: 0,
  testedPerSecond: 0,
  skippedPerSecond: 0,
}
function statusStore(): BuildStatusStore {
  let current = neverRun
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set: (status) => {
      current = status
      listeners.forEach((l) => l())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
const finished = (status: Partial<BuildStatus>): BuildStatus => ({
  ...neverRun,
  startTime: 0,
  finishTime: 1500,
  ...status,
})

afterEach(cleanup)

function renderRun() {
  const store = statusStore()
  const onEdit = vi.fn()
  const header = { canClear: false, onClear: () => {} }
  const view = (props: Partial<Parameters<typeof BuildsHeader>[0]>) => (
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <BuildAlert
          store={store}
          characterName="Mona"
          onEditConstraints={onEdit}
        />
        <BuildsHeader count={0} {...header} {...props} />
      </I18nextProvider>
    </ThemeProvider>
  )
  const { rerender } = render(view({}))
  expect(screen.getByText('None yet')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()

  const buildDate = Date.UTC(2026, 11, 15)
  act(() =>
    store.set(finished({ tested: 1200, failed: 200, total: 1200, found: 5 }))
  )
  rerender(view({ count: 5, buildDate, canClear: true }))
  expect(screen.getByRole('status').textContent).toBe(
    'Checked 1,200 combinations for Mona'
  )
  expect(screen.getByText(/^5 builds · generated /)).toBeTruthy()

  const next = (
    status: Partial<BuildStatus>,
    props: Partial<Parameters<typeof BuildsHeader>[0]>
  ) => {
    act(() => store.set(finished(status)))
    rerender(view(props))
  }
  return { next, onEdit, buildDate }
}

describe('the Optimize tab after a run', () => {
  it('says when the equipped build is already the best, or what leaves it out of the results', () => {
    const { next, buildDate } = renderRun()
    const equipped = {
      value: 1000,
      best: 1000,
      unmet: [],
      outside: 0,
      sets: false,
    }
    next(
      { tested: 1200, total: 1200, found: 5, equipped },
      { count: 5, buildDate }
    )
    expect(
      screen.getByText(
        'Your equipped build is already the best for this target'
      )
    ).toBeTruthy()
    next(
      {
        tested: 1200,
        total: 1200,
        found: 5,
        equipped: {
          ...equipped,
          best: 960,
          unmet: [{ key: '0', name: 'Energy Recharge', minimum: '150%' }],
          outside: 2,
          sets: true,
        },
      },
      { count: 5, buildDate }
    )
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'P' &&
          el.textContent ===
            'Your equipped build scores 4.2% more, but these settings leave it out: it misses Energy Recharge ≥ 150% · 2 of its artifacts are excluded or filtered out (main stat, level) · its sets go against the set rules'
      )
    ).toBeTruthy()
  })

  it('says a run whose combinations all fail found no build, and labels the kept builds as an earlier run', () => {
    const { next, onEdit, buildDate } = renderRun()
    next(
      { tested: 1200, failed: 1200, total: 1200, found: 0 },
      { count: 5, buildDate, canClear: true, earlierRun: true }
    )
    expect(screen.getByRole('status').textContent).toBe(
      'No build meets your constraints'
    )
    expect(
      screen.getByText(/1,200 combinations checked · none meet/)
    ).toBeTruthy()
    expect(
      screen.getByText(/^5 builds from an earlier run · generated /)
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Edit constraints' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('says a run that checked nothing (999% Energy Recharge) found no build and names the minimum, never "None yet"', () => {
    const { next, onEdit, buildDate } = renderRun()
    next(
      {
        found: 0,
        unmet: [{ key: '0', name: 'Energy Recharge', minimum: '999%' }],
      },
      { count: 0, buildDate }
    )
    expect(screen.getByRole('status').textContent).toBe(
      'No build meets your constraints'
    )
    expect(screen.getByText('Energy Recharge ≥ 999%')).toBeTruthy()
    expect(screen.queryByText('None yet')).toBeNull()
    expect(screen.getAllByText('No build meets your constraints')).toHaveLength(
      2
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit constraints' }))
    expect(onEdit).toHaveBeenCalledTimes(1)

    // a cancelled run leaves no outcome behind
    next({}, { count: 0 })
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByText('None yet')).toBeTruthy()
  })
})
