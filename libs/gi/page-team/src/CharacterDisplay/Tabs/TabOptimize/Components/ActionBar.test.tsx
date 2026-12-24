// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOTTOM_BAR_VAR } from '@genshin-optimizer/common/ui'
import { Button, createTheme, ThemeProvider } from '@mui/material'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionBar } from './ActionBar'

const theme = createTheme({ palette: { mode: 'dark' } })

const renderBar = (note?: string) =>
  render(
    <ThemeProvider theme={theme}>
      <ActionBar
        note={note && <span>{note}</span>}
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

  it('goes from the target to Generate, under what is noted', () => {
    renderBar('A tip')
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Target',
      '5 Builds',
      '15 Threads',
      'CPU',
      'Notify',
      'Generate Builds',
    ])
    expect(
      screen.getByText('A tip').compareDocumentPosition(buttons[0]) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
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
