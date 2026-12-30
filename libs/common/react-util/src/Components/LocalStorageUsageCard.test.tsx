// @vitest-environment jsdom
import { copyKeyOf } from '@genshin-optimizer/common/database'
import { render, screen, within } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { expect, it } from 'vitest'
import common from '../../../localization/assets/locales/en/common.json'
import { LocalStorageUsageCard } from './LocalStorageUsageCard'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  ns: ['common'],
  defaultNS: 'common',
  resources: { en: { common } },
  initImmediate: false,
})

it('lists the first four databases, and what the others take', () => {
  localStorage.clear()
  localStorage.setItem('team_1', 'x'.repeat(100_000))
  localStorage.setItem(copyKeyOf(1), 'x'.repeat(200_000))
  localStorage.setItem(copyKeyOf(10), 'x'.repeat(300_000))
  localStorage.setItem(copyKeyOf(7), 'nothing much')
  render(
    <I18nextProvider i18n={i18n}>
      <LocalStorageUsageCard />
    </I18nextProvider>
  )
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
  expect(
    rows.map((row) => [...row.children].slice(0, 2).map((x) => x.textContent))
  ).toEqual([
    ['Active database', '0.10 MB'],
    ['Database 1', '0.19 MB'],
    ['Database 2', '0.00 MB'],
    ['Database 3', '0.00 MB'],
    ['Database 4', '0.00 MB'],
    ['Database 10', '0.29 MB'],
  ])
  localStorage.clear()
})
