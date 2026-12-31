// @vitest-environment jsdom

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  VersionCombo,
  VersionRotation,
} from '@genshin-optimizer/gi/team-play'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ComboList } from './ComboList'

vi.mock('@genshin-optimizer/gi/db-ui', async (original) => ({
  ...(await original<object>()),
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('./VersionFaces', () => ({
  VersionFaces: () => null,
  VersionRoster: () => null,
  RotationLines: () => null,
}))
afterEach(cleanup)

const members: CharacterKey[] = ['Mavuika', 'Bennett', 'Citlali', 'Xilonen']
const combo: VersionCombo = {
  key: 'a',
  setKey: 'a',
  members,
  swaps: [{ from: 'Rosaria', to: 'Xilonen' }],
  cons: {},
  sig: {},
}
const AUTO = { text: 'Bennett E Q -> Mavuika E N3', opener: '' }

function Rotations({ isSearched = false }) {
  const [edits, setEdits] = useState<Record<string, VersionRotation>>({})
  return (
    <ThemeProvider theme={theme}>
      <ComboList
        combos={[combo]}
        isOn={() => true}
        rootMembers={['Mavuika', 'Bennett', 'Citlali', 'Rosaria']}
        autoOf={isSearched ? undefined : () => AUTO}
        edits={edits}
        mainOf={() => undefined}
        showRotation={false}
        disabled={false}
        onToggle={vi.fn()}
        onEdit={(key, edit) => setEdits(edit ? { [key]: edit } : {})}
        onMain={vi.fn()}
      />
    </ThemeProvider>
  )
}
const box = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Rotation' })
const type = (value: string) => fireEvent.change(box(), { target: { value } })

it('says which rotations were changed by hand, until they are as they came', async () => {
  render(<Rotations />)
  // (the texts are loaded first)
  fireEvent.click(
    await screen.findByRole('button', { name: 'Edit its rotation' })
  )
  expect(box().value).toBe(AUTO.text)
  expect(screen.queryByText('Edited')).toBeNull()

  type(`${AUTO.text} Q`)
  expect(screen.getByText('Edited')).toBeTruthy()
  type(AUTO.text)
  expect(screen.queryByText('Edited')).toBeNull()

  type('Bennett E')
  fireEvent.click(screen.getByRole('button', { name: 'Undo edits' }))
  expect(box().value).toBe(AUTO.text)
  expect(screen.queryByText('Edited')).toBeNull()
})

it('has no rotation to edit where they are looked for', async () => {
  render(<Rotations isSearched />)
  expect(await screen.findByRole('checkbox')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Edit its rotation' })).toBeNull()
  expect(screen.queryByText('Edited')).toBeNull()
})
