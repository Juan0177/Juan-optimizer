import { clearAppStorage } from '@genshin-optimizer/common/database'
import { forgetSync } from '@genshin-optimizer/gi/drive-sync'
import { askConfirm } from '@genshin-optimizer/gi/ui'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import page_error from '../../../../../libs/gi/localization/assets/locales/en/page_error.json'
import { applyUpdate, newerBuild } from '../updateCheck'
import { ErrorFallback } from './ErrorFallback'

vi.mock('@genshin-optimizer/common/database', () => ({
  clearAppStorage: vi.fn(async () => undefined),
}))
vi.mock('@genshin-optimizer/gi/drive-sync', () => ({
  forgetSync: vi.fn(async () => undefined),
}))
vi.mock('@genshin-optimizer/gi/ui', () => ({
  askConfirm: vi.fn(async () => false),
  ConfirmHost: () => null,
  currentRelease: { version: '0.0.0' },
  DatabaseCard: () => <p>Database backups</p>,
}))
vi.mock('./CrashReport', () => ({
  CrashReport: () => <p>Send this to the developer</p>,
}))
vi.mock('../updateCheck', () => ({
  applyUpdate: vi.fn(async () => undefined),
  currentBuild: 'test',
  newerBuild: vi.fn(() => undefined),
}))

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['page_error'],
  defaultNS: 'page_error',
  resources: { en: { page_error } },
  initImmediate: false,
})

const show = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <ErrorFallback error={new Error('boom')} componentStack="at TeamCard" />
    </I18nextProvider>
  )
const button = (name: string) => screen.getByRole('button', { name })
const follows = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('the crash screen', () => {
  it('offers the reload first, then the report, the data, and deleting them last', () => {
    show()
    const order = [
      button('Reload page'),
      button('Open the homepage'),
      screen.getByText('Send this to the developer'),
      screen.getByText('Database backups'),
      button('Delete all data'),
    ]
    for (const [i, element] of order.entries())
      if (i) expect(follows(order[i - 1], element)).toBe(true)
    expect(document.title).toBe('An unexpected error occurred')
  })

  it('updates instead of reloading when a newer version is out', () => {
    vi.mocked(newerBuild).mockReturnValueOnce('newer')
    show()
    expect(screen.queryByRole('button', { name: 'Reload page' })).toBeNull()
    fireEvent.click(button('Update and reload'))
    expect(applyUpdate).toHaveBeenCalledTimes(1)
  })

  it('shows and copies where the error happened', async () => {
    const writeText = vi.fn(async (_text: string) => undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    show()
    expect(screen.queryByText(/at TeamCard/)).toBeNull()
    fireEvent.click(button('Error details'))
    expect(screen.getByText(/at TeamCard/).textContent).toContain(
      'Version: v0.0.0 (build test)\nError: boom'
    )
    await act(async () => fireEvent.click(button('Copy')))
    expect(writeText.mock.calls[0][0]).toContain('Version: v0.0.0 (build test)')
    expect(button('Copied')).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('deletes the data only once it is confirmed', async () => {
    show()
    await act(async () => fireEvent.click(button('Delete all data')))
    expect(askConfirm).toHaveBeenCalledTimes(1)
    expect(clearAppStorage).not.toHaveBeenCalled()
    vi.mocked(askConfirm).mockResolvedValueOnce(true)
    await act(async () => fireEvent.click(button('Delete all data')))
    expect(clearAppStorage).toHaveBeenCalledTimes(1)
  })

  it('ends the sync before it deletes the data: they would come back from Drive', async () => {
    vi.mocked(askConfirm).mockResolvedValueOnce(true)
    vi.mocked(forgetSync).mockImplementationOnce(async () => {
      expect(clearAppStorage).not.toHaveBeenCalled()
    })
    show()
    await act(async () => fireEvent.click(button('Delete all data')))
    expect(forgetSync).toHaveBeenCalledTimes(1)
    expect(clearAppStorage).toHaveBeenCalledTimes(1)
  })
})
