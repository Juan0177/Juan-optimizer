import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { lazy, Suspense } from 'react'
import { expect, it, vi } from 'vitest'
import { RequirementsButton } from './RunDialog'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (
      key: string,
      fallback?: string | { defaultValue?: string; [k: string]: unknown },
      options?: Record<string, unknown>
    ) => {
      let out =
        typeof fallback === 'string'
          ? fallback
          : (fallback?.defaultValue ?? key)
      for (const [k, v] of Object.entries(
        typeof fallback === 'string' ? (options ?? {}) : (fallback ?? {})
      ))
        if (k !== 'defaultValue') out = out.replaceAll(`{{${k}}}`, String(v))
      return out
    },
  }),
}))

it('keeps the run window up while a constraint’s name loads its translation', async () => {
  let finish!: () => void
  const loading = new Promise<void>((resolve) => {
    finish = resolve
  })
  // (a talent's stat: its name is in the character's own namespace, not loaded on this page)
  const TalentStat = lazy(async () => {
    await loading
    return { default: () => <>Passive DMG Bonus</> }
  })
  render(
    <Suspense fallback={<p>Loading team</p>}>
      <h1>Optimize gear</h1>
      <RequirementsButton
        characterName="Furina"
        minimums={[
          {
            key: '["passive2","member_dmg_"]:0',
            kind: 'stat',
            name: <TalentStat />,
            text: '≥ 28%',
          },
        ]}
        onClick={() => {}}
      />
    </Suspense>
  )

  fireEvent.mouseOver(
    screen.getByRole('button', { name: 'Constraints for Furina' })
  )
  const tooltip = await screen.findByRole('tooltip')
  expect(screen.getByRole('heading', { name: 'Optimize gear' })).toBeTruthy()
  expect(screen.queryByText('Loading team')).toBeNull()

  await act(async () => finish())
  expect(within(tooltip).getByText(/Passive DMG Bonus/)).toBeTruthy()
})
