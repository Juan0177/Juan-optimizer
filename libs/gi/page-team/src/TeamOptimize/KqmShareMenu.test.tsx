import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KqmShareMenu } from './KqmShareMenu'

vi.mock('react-i18next', async (actual) => ({
  ...(await actual<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (_: string, text: string) => text }),
}))

const shown = (teamId: string) => {
  const page = render(
    <KqmShareMenu
      teamId={teamId}
      result={{ builds: {}, rankings: {} } as unknown as KqmResult}
      setup={initTeamOpt()}
      runSettings={initTeamOpt()}
      members={[]}
      characterKey="Furina"
    />
  )
  act(() => void vi.advanceTimersByTime(1500))
  return page
}
const tip = () => screen.queryByText('Share these builds')

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})
afterEach(() => void vi.useRealTimers())

describe('the tip that a result can be shared', () => {
  it('comes with the first result, until it was read', () => {
    const first = shown('team_1')
    expect(tip()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    first.unmount()
    shown('team_2')
    expect(tip()).toBeNull()
  })

  it('does not cover a team opened from a link, and is still to come for an own one', () => {
    shown('team_shared-furina-bennett').unmount()
    expect(tip()).toBeNull()
    shown('team_1')
    expect(tip()).not.toBeNull()
  })
})
