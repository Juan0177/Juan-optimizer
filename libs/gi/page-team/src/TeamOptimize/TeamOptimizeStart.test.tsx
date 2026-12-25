// @vitest-environment jsdom
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TeamOptimizeStart } from './TeamOptimizeStart'

vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./RotationTemplates', () => ({ TemplateCards: () => null }))
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => ({}),
  useTeam: () => undefined,
}))

afterEach(cleanup)

const start = (copy?: Parameters<typeof TeamOptimizeStart>[0]['copy']) =>
  render(
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <TeamOptimizeStart
        members={['Furina', 'Xianyun']}
        onWrite={vi.fn()}
        onTemplate={vi.fn()}
        onStarter={vi.fn()}
        onManual={vi.fn()}
        copy={copy}
      />
    </ThemeProvider>
  )

it("offers the other tab's rotation on the empty rotation screen", () => {
  const onClick = vi.fn()
  start({
    label: 'Copy from KQM Theorycrafting',
    tip: 'Team optimize uses its own rotation.',
    onClick,
  })
  fireEvent.click(
    screen.getByRole('button', { name: /Copy from KQM Theorycrafting/ })
  )
  expect(onClick).toHaveBeenCalledOnce()
})

it('shows no copy when the other tab has no rotation', () => {
  start()
  expect(screen.queryByRole('button', { name: /Copy from/ })).toBeNull()
})

it('finding the best rotation comes first, where the tab can search', () => {
  const open = vi.fn()
  render(
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <TeamOptimizeStart
        members={['Furina', 'Xianyun']}
        search={(tile) => tile(open)}
        onWrite={vi.fn()}
        onTemplate={vi.fn()}
        onStarter={vi.fn()}
        onManual={vi.fn()}
      />
    </ThemeProvider>
  )
  const [first] = screen.getAllByRole('button')
  expect(first.textContent).toMatch(/Find the best rotation/)
  fireEvent.click(first)
  expect(open).toHaveBeenCalledOnce()
})
