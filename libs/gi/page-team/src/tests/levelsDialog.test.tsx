// @vitest-environment jsdom
/** The dialog a character's level badges open */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const NAME = /Edit level, constellation/
const badges = () => screen.getByRole('button', { name: NAME })
const mounted = () => document.querySelectorAll('[role="dialog"]').length
const shown = () => screen.queryByRole('dialog')

describe('the levels dialog', () => {
  it('is ready as the pointer comes to the badges, and goes once they are left alone', async () => {
    await openTeam(testTeam([{ key: 'Sucrose' }]), 'Sucrose/talent')
    expect(mounted()).toBe(0)
    fireEvent.pointerEnter(badges())
    await waitFor(() => expect(mounted()).toBe(1))
    expect(shown()).toBeNull()

    fireEvent.click(badges())
    expect(shown()).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /2/ }))
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: /2/ }).getAttribute('aria-checked')
      ).toBe('true')
    )
    fireEvent.keyDown(shown()!, { key: 'Escape' })
    expect(shown()).toBeNull()

    await act(() => new Promise((resolve) => setTimeout(resolve, 5500)))
    expect(mounted()).toBe(0)
    expect(badges().textContent).toContain('C2')
  })
})
