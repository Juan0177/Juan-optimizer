import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
// biome-ignore lint/style/noRestrictedImports: no script of the site
import { lazy, Suspense, useState } from 'react'
import { expect, it, vi } from 'vitest'
import { Fold } from './Fold'

it('opens on content still loading, without making the page around it wait', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  let loaded = (_: { default: ComponentType }) => {}
  const Late = lazy(
    () => new Promise<{ default: ComponentType }>((done) => (loaded = done))
  )
  function Page() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setOpen((open) => !open)}>
          Builds
        </button>
        <Fold in={open} unmountOnExit loading="Loading">
          <Late />
        </Fold>
      </>
    )
  }
  render(
    <Suspense fallback="The page waits">
      <Page />
    </Suspense>
  )
  fireEvent.click(screen.getByText('Builds'))
  expect(screen.getByText('Loading')).toBeTruthy()
  expect(screen.queryByText('The page waits')).toBeNull()
  loaded({ default: () => <p>Two builds</p> })
  expect(await screen.findByText('Two builds')).toBeTruthy()
  expect(errors).not.toHaveBeenCalled()
})
