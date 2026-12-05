import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RankPiecesButton } from './RankPieces'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => ({
    arts: { get: (id: string) => ({ id, mainStatKey: 'atk_' }) },
  }),
}))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactCardPico: ({ slotKey }: { slotKey: string }) => (
    <div data-testid="piece">{slotKey}</div>
  ),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) =>
      typeof options === 'string'
        ? options
        : String(options?.['defaultValue'] ?? key.split('.').at(-1)),
  }),
}))

const pieces = {
  flower: 'a1',
  plume: 'a2',
  sands: 'a3',
  goblet: 'a4',
  circlet: 'a5',
}

// (player idea: see a ranking row's artifacts without picking the row)
describe('a ranking row’s artifacts', () => {
  it('opens its five pieces from the button, none marked when the build shown has them', () => {
    render(<RankPiecesButton pieces={pieces} shown={pieces} />)
    expect(screen.queryAllByTestId('piece')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Its artifacts' }))
    expect(screen.getAllByTestId('piece').map((p) => p.textContent)).toEqual([
      'flower',
      'plume',
      'sands',
      'goblet',
      'circlet',
    ])
    expect(screen.queryByText('Not in the build shown now')).toBeNull()
  })

  it('says which pieces the build shown now does not have', () => {
    render(
      <RankPiecesButton
        pieces={pieces}
        shown={{ ...pieces, goblet: 'b4', circlet: 'b5' }}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Its artifacts' }))
    expect(screen.getByText('Not in the build shown now')).toBeTruthy()
  })
})
