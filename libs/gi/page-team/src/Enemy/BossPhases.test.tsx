// @vitest-environment jsdom

import { stygianBosses } from '@genshin-optimizer/engine/fight'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BossPhases } from './BossPhases'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      let text =
        typeof options === 'string'
          ? options
          : String(options?.['defaultValue'] ?? key.split('.').at(-1))
      if (typeof options === 'object')
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    },
  }),
}))

afterEach(cleanup)

const theme = createTheme({
  palette: {
    mode: 'dark',
    ...Object.fromEntries(
      ['pyro', 'hydro', 'electro', 'cryo', 'geo', 'anemo', 'dendro'].map(
        (e) => [e, { main: '#888' }]
      )
    ),
  },
})
const show = (id: number) => {
  const boss = stygianBosses.find((b) => b.id === id)!
  const onPhase = vi.fn()
  render(
    <ThemeProvider theme={theme}>
      <BossPhases boss={boss} phase={boss.main} onPhase={onPhase} />
    </ThemeProvider>
  )
  return onPhase
}

describe('a boss’s phases', () => {
  it('are only shown when its whole fight is modelled', () => {
    show(1013061)
    expect(screen.getByText('Regular')).toBeTruthy()
    expect(screen.getByText('Shielded')).toBeTruthy()
    expect(screen.getByText('130%', { exact: false })).toBeTruthy()
    expect(screen.getByText('All 10%')).toBeTruthy()
    expect(screen.getByText('All 70%')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(
      screen.getByText(/^DPS and builds are for its Regular RES\./)
    ).toBeTruthy()
  })
  it('are picked when its time to defeat is its HP ÷ DPS', () => {
    const onPhase = show(1001062)
    fireEvent.click(screen.getByText('Molten Dragon'))
    expect(onPhase).toHaveBeenCalledWith('molten')
    expect(screen.queryByText(/^DPS and builds are for/)).toBeNull()
  })
})
