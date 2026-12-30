import { render, screen } from '@testing-library/react'
import StorageError from './StorageError'

describe('the page shown while the data are not open', () => {
  it('says that they still open, not that they failed to', async () => {
    render(<StorageError error={new Error('slow')} isWaiting />)
    expect((await screen.findByRole('heading')).textContent).toBe(
      'Opening your data takes longer than usual'
    )
    expect(screen.queryByText(/not open/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy()
  })

  it('says that they could not be opened', async () => {
    render(<StorageError error={new Error('broken')} />)
    expect((await screen.findByRole('heading')).textContent).toBe(
      'Your data could not be opened'
    )
  })
})
