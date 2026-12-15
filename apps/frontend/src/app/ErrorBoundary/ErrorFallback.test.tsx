import { cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import page_error from '../../../../../libs/gi/localization/assets/locales/en/page_error.json'
import { ErrorFallback } from './ErrorFallback'

vi.mock('@genshin-optimizer/gi/ui', () => ({
  currentRelease: { version: '0.0.0' },
  DatabaseCard: () => <p>Database backups</p>,
}))
vi.mock('./CrashReport', () => ({
  CrashReport: () => <p>Send this to the developer</p>,
}))
vi.mock('../updateCheck', () => ({
  applyUpdate: vi.fn(),
  currentBuild: 'test',
  newerBuild: () => false,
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

function renderAt(width: number) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches: !!max && width <= Number(max[1]),
      media: query,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }
  })
  return render(
    <I18nextProvider i18n={i18n}>
      <ErrorFallback error={new Error('boom')} />
    </I18nextProvider>
  )
}
const follows = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

afterEach(cleanup)

describe('the crash screen', () => {
  it('on a phone gives the steps the card and puts Refresh right after them, before the report', () => {
    const { container } = renderAt(400)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByText(page_error.caption)).toBeNull()
    const [refresh, lastRefresh] = screen.getAllByRole('button', {
      name: 'Refresh Page',
    })
    expect(lastRefresh).toBeTruthy()
    expect(follows(screen.getByText(page_error.report[2]), refresh)).toBe(true)
    expect(
      follows(refresh, screen.getByText('Send this to the developer'))
    ).toBe(true)
    expect(
      follows(refresh, screen.getByRole('button', { name: 'Delete ALL Data' }))
    ).toBe(true)
  })

  it('keeps the illustration beside the steps on a wide screen', () => {
    const { container } = renderAt(1440)
    expect(container.querySelector('img')).toBeTruthy()
    expect(screen.getByText(page_error.caption)).toBeTruthy()
    expect(
      screen.getAllByRole('button', { name: 'Refresh Page' })
    ).toHaveLength(1)
  })
})
