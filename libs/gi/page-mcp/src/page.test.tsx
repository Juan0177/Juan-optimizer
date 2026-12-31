// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import page_mcp from '../../localization/assets/locales/en/page_mcp.json'
import PageMcp from './index'
import {
  CONNECTOR,
  claudeLink,
  commands,
  cursorLink,
  settingsJson,
  vsCodeLink,
} from './install'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  ns: ['page_mcp', 'ui', 'charNames_gen'],
  defaultNS: 'page_mcp',
  resources: { en: { page_mcp } },
  initImmediate: false,
})

/** Scrolls the demo into view */
let see = () => {}
const copied = vi.fn(async (_text: string) => {})
beforeEach(() => {
  vi.useFakeTimers()
  copied.mockClear()
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { writeText: copied },
  })
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: object[]) => void) {
        see = () => act(() => callback([{ intersectionRatio: 1 }]))
      }
      observe() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function open() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{ databases: [database], database, setDatabase: () => {} }}
        >
          <PageMcp />
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
}
const pick = (app: string) =>
  fireEvent.click(screen.getByRole('tab', { name: app, selected: false }))
const unfold = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name, expanded: false }))
const text = () => document.body.textContent
const linkTo = (name: string) =>
  screen.getByRole('link', { name }).getAttribute('href')

describe('how to add it to an app', () => {
  const say =
    'Install the npm package stellar-optimizer and calculate the team DPS of RaidenShogun, Bennett, Xingqiu, and Xiangling with it.'

  it('says what to do in each', async () => {
    open()
    expect(text()).toContain(say)
    pick('Claude')
    expect(linkTo('Download for Claude')).toBe('mcp/stellar-optimizer.mcpb')
    unfold('On the web or on your phone')
    expect(linkTo('Add to Claude')).toBe(claudeLink)
    pick('ChatGPT')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Copy: ${say}` }))
    })
    expect(copied).toHaveBeenCalledExactlyOnceWith(say)
    unfold('In the app for Mac or Windows')
    expect(text()).toContain('Command to launchnpx')
    pick('Claude Code')
    expect(text()).toContain(commands.claudeCode)
    pick('Codex')
    expect(text()).toContain(commands.codex)
    pick('Cursor')
    expect(linkTo('Add to Cursor')).toBe(cursorLink)
    pick('VS Code')
    expect(linkTo('Add to VS Code')).toBe(vsCodeLink)
    pick('Others')
    expect(text()).toContain(settingsJson.replaceAll('\n', ''))
    unfold('On the web or on your phone')
    screen.getByRole('button', { name: `Copy: ${CONNECTOR}` })
  })

  it('leaves no text out', () => {
    open()
    const keys = new RegExp(`\\b(${Object.keys(page_mcp).join('|')})\\.\\w`)
    expect(text()).not.toMatch(keys)
    for (const app of ['Claude', 'Claude Code', 'Cursor', 'Others']) {
      pick(app)
      expect(text()).not.toMatch(keys)
    }
    pick('ChatGPT')
    unfold('In the app for Mac or Windows')
    expect(text()).not.toMatch(keys)
  })
})

describe('the demo', () => {
  const again = () => screen.queryByRole('button', { name: 'Play again' })
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  const minute = 60_000

  it('plays once, when it is seen, and again when asked to', () => {
    open()
    wait(minute)
    expect(again()).toBeNull()
    see()
    wait(4000)
    expect(text()).toContain('Stellar Optimizer…')
    expect(again()).toBeNull()
    wait(minute)
    expect(text()).toContain('Calculated with Stellar Optimizer')
    fireEvent.click(again()!)
    expect(again()).toBeNull()
    expect(text()).not.toContain('Calculated with Stellar Optimizer')
    wait(minute)
    expect(again()).not.toBeNull()
  })

  it('is of the app picked, without starting again', () => {
    const demoOf = (app: string) =>
      screen.queryByRole('img', { name: new RegExp(`^${app}: `) })
    open()
    see()
    wait(minute)
    expect(demoOf('ChatGPT')).not.toBeNull()
    pick('Claude')
    expect(demoOf('Claude')).not.toBeNull()
    pick('Cursor')
    expect(demoOf('Claude')).not.toBeNull()
    expect(again()).not.toBeNull()
  })

  it('shows the answer at once where motion is not wanted', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion'),
      addListener() {},
      removeListener() {},
    }))
    open()
    expect(text()).toContain('Calculated with Stellar Optimizer')
    expect(again()).not.toBeNull()
  })
})
