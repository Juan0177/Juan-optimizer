// @vitest-environment jsdom
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import page_weapon from '../../../../localization/assets/locales/en/page_weapon.json'
import { WeaponListEmpty } from './WeaponListEmpty'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['page_weapon'],
  defaultNS: 'page_weapon',
  resources: { en: { page_weapon } },
  initImmediate: false,
})

function renderEmpty(total: number) {
  const onAdd = vi.fn()
  const onClearFilters = vi.fn()
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <WeaponListEmpty
            total={total}
            onAdd={onAdd}
            onClearFilters={onClearFilters}
          />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  )
  return { onAdd, onClearFilters }
}

afterEach(cleanup)

describe('Weapons page with no card to show', () => {
  it('shows a new inventory how to import weapons or add one', () => {
    const { onAdd, onClearFilters } = renderEmpty(0)
    expect(screen.getByText('No weapons yet')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Import from Enka' })
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Upload a file' }).getAttribute('href')
    ).toBe('/setting')
    fireEvent.click(screen.getByRole('button', { name: 'Add by hand' }))
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Clear filters')).toBeNull()
    expect(onClearFilters).not.toHaveBeenCalled()
  })

  it('offers Clear filters, not the import steps, when weapons exist but none match', () => {
    const { onClearFilters } = renderEmpty(857)
    expect(screen.getByText('No matching weapons')).toBeTruthy()
    expect(screen.queryByText('No weapons yet')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Import from Enka' })
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })
})
