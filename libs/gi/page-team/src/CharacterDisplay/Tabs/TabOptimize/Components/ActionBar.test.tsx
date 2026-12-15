// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOTTOM_BAR_VAR } from '@genshin-optimizer/common/ui'
import { Button, createTheme, ThemeProvider } from '@mui/material'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionBar } from './ActionBar'

const theme = createTheme({ palette: { mode: 'dark' } })

function setWidth(wide: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: wide,
    media: query,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

const renderBar = () =>
  render(
    <ThemeProvider theme={theme}>
      <ActionBar
        target={<Button>Target</Button>}
        builds={<Button>5 Builds</Button>}
        threads={<Button>15 Threads</Button>}
        gpu={<Button>CPU</Button>}
        notify={<Button>Notify</Button>}
        generate={<Button>Generate Builds</Button>}
      />
    </ThemeProvider>
  )

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('character Optimize action bar', () => {
  it('lifts the floating Feedback button above itself while stuck to the bottom', () => {
    setWidth(true)
    const height = window.innerHeight
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: height - 60,
      bottom: height - 8,
    } as DOMRect)
    const { unmount } = renderBar()
    const root = document.documentElement
    expect(root.style.getPropertyValue(BOTTOM_BAR_VAR)).toBe('60px')
    unmount()
    expect(root.style.getPropertyValue(BOTTOM_BAR_VAR)).toBe('')
  })

  it('keeps one row on a wide screen', () => {
    setWidth(true)
    renderBar()
    const [group, ...others] = screen.getAllByRole('group')
    expect(others).toHaveLength(0)
    for (const name of ['Target', '5 Builds', '15 Threads', 'Generate Builds'])
      expect(within(group).getByRole('button', { name })).toBeTruthy()
  })

  it('gives the build and thread counts a row of their own on a phone', () => {
    setWidth(false)
    renderBar()
    const groups = screen.getAllByRole('group')
    expect(groups).toHaveLength(2)
    const [counts, actions] = groups
    expect(
      within(counts)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual(['5 Builds', '15 Threads'])
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual(['CPU', 'Notify', 'Generate Builds'])
    expect(
      groups.some((g) => within(g).queryByRole('button', { name: 'Target' }))
    ).toBe(false)
  })

  it('shows the count in every language’s build and thread labels', () => {
    const dir = join(__dirname, '../../../../../../localization/assets/locales')
    for (const lang of readdirSync(dir)) {
      let strings: Record<string, string>
      try {
        strings = JSON.parse(
          readFileSync(join(dir, lang, 'page_character_optimize.json'), 'utf8')
        )
      } catch {
        continue
      }
      for (const key of ['build', 'thread'])
        for (const form of ['one', 'other']) {
          const label = strings[`${key}_${form}`]
          if (label)
            expect(label, `${lang} ${key}_${form}`).toMatch('{{count}}')
        }
    }
  })
})
