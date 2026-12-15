import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { lazy, Suspense } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { MinErField, RequirementsButton } from './RunDialog'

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

afterEach(cleanup)

it('says an Automatic Min ER assumes no Sacrificial Skill resets, with the time the rotation plays in with them, only when the two differ', async () => {
  const minEr = (sacrificialTimes?: { seconds: number; withResets: number }) =>
    render(
      <MinErField
        characterName="Faruzan"
        optConfigId="optConfig_0"
        statFilters={{}}
        calculated={194.6}
        sacrificialTimes={sacrificialTimes}
      />
    )
  const tip = async () => {
    fireEvent.mouseOver(
      screen.getByLabelText('Faruzan minimum ER (%)', { selector: 'span' })
    )
    return (await screen.findByRole('tooltip')).textContent
  }
  minEr({ seconds: 29, withResets: 19.1 })
  expect(await tip()).toContain(
    'ER assumes no Sacrificial Skill resets: a 29.0 s rotation (it plays in 19.1 s with them).'
  )
  cleanup()
  minEr()
  expect(await tip()).not.toContain('Sacrificial')
  cleanup()
  minEr({ seconds: 29, withResets: 29 })
  expect(await tip()).not.toContain('Sacrificial')
})
