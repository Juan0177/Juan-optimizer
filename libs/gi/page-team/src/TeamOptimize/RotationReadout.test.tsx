// @vitest-environment jsdom
/**
 * The rotation readout on the page shows each step's actions as the writer has them: a group, a
 * ternary, a repeat and "E!" as written, not rebuilt from what they play.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, render, waitFor } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RotationReadout } from './RotationInline'

vi.mock('./MemberAvatar', () => ({
  MemberAvatar: ({ characterKey }: { characterKey: string }) => (
    <i data-avatar={characterKey} />
  ),
}))
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => ({}),
  useDBMeta: () => ({ gender: 'F' }),
}))

const members: CharacterKey[] = ['Columbina', 'Linnea', 'Illuga', 'Zibai']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
afterEach(cleanup)

// (its translations load first: the readout suspends until then)
const readout = async (text: string, opener = '') => {
  const { container } = render(
    <ThemeProvider theme={createTheme()}>
      <Suspense fallback={null}>
        <RotationReadout
          text={text}
          opener={opener}
          counted={false}
          names={names}
        />
      </Suspense>
    </ThemeProvider>
  )
  await waitFor(() => expect(container.textContent).toBeTruthy())
  return container
}
const codes = async (text: string, opener = '') => {
  const container = await readout(text, opener)
  return [...container.querySelectorAll('span')]
    .filter((s) => !s.children.length)
    .map((s) => s.textContent ?? '')
    .filter(Boolean)
}

describe('RotationReadout', () => {
  it('shows groups, ternaries, repeats and "E!" as written', async () => {
    const shown = await codes(
      'Columbina E Q? -> Linnea tE/Q -> Illuga [Q E]?/[N2 N3] E! -> Zibai E 2[N4E] [Q? N1 E : N4 E] N4E'
    )
    for (const code of [
      'Q?',
      'tE/Q',
      '[Q E]?/[N2 N3]',
      'E!',
      '2[N4E]',
      '[Q? N1 E : N4 E]',
      'N4E',
    ])
      expect(shown).toContain(code)
    // (not rebuilt from what they play)
    for (const rebuilt of ['Q?/N2N3', 'Q?/N4E', 'E?'])
      expect(shown).not.toContain(rebuilt)
  })
  it('shows the first rotation as written too', async () => {
    expect(await codes('Zibai N4E', 'Zibai E [Q? N1 : N4]')).toContain(
      '[Q? N1 : N4]'
    )
  })
  it('shows what the saved text skips, in words, and nothing once it is fixed', async () => {
    const shown = await readout('Zibai E BAD -> Illuga Q', 'Linnea ZZ')
    const status = shown.querySelector('[role="status"]')?.textContent ?? ''
    expect(status).toMatch(/Zibai: "BAD" is not an action \(skipped\)/)
    expect(status).toMatch(/Opener: Linnea: "ZZ" is not an action/)
    cleanup()
    const fixed = await readout('Zibai E -> Illuga Q', 'Linnea E')
    expect(fixed.querySelector('[role="status"]')).toBeNull()
  })
})
