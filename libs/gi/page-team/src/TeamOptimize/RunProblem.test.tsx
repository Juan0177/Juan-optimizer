// @vitest-environment jsdom

import type { TeamOptPoolCauses } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { i18n } from '@genshin-optimizer/gi/i18n'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useFailureText } from './failureText'
import { RunProblem } from './RunProblem'
import { replayTeam } from './tests/replayTeam'

afterEach(cleanup)

const { database } = replayTeam(['Furina', 'Xilonen'], '')
const wrapper = ({ children }: { children: ReactNode }) => (
  <DatabaseContext.Provider value={{ database } as never}>
    {children}
  </DatabaseContext.Provider>
)
const nothing: TeamOptPoolCauses = {
  worn: 0,
  level: 0,
  mainStat: 0,
  excluded: 0,
  several: 0,
  waysOut: [],
}

async function show(failure: RunFailure, { automaticEr = false } = {}) {
  /** The settings as each new run has them */
  const runs: TeamOpt[] = []
  const Tab = () => {
    const [teamOpt, setTeamOpt] = useState<TeamOpt>({
      ...initTeamOpt(),
      levelLow: 20,
      levelHigh: 20,
    })
    return (
      <RunProblem
        failure={failure}
        teamData={undefined}
        teamOpt={teamOpt}
        setTeamOpt={(update) => setTeamOpt((o) => update(o) ?? o)}
        automaticEr={automaticEr}
        teamId="team"
        onRetry={() => runs.push(teamOpt)}
      />
    )
  }
  render(<Tab />, { wrapper })
  // (its texts load first)
  await screen.findByRole('alert')
  return { runs, text: () => screen.getByRole('alert').textContent ?? '' }
}
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))

// juanlab: the site starts in Italian; these read the English texts (and list words)
beforeAll(() => i18n.changeLanguage('en'))

describe('why a run has no result', () => {
  const slots = {
    Furina: [{ slotKey: 'goblet' as const, levelLow: 20, levelHigh: 20 }],
  }

  it('too few artifacts: the slot, what is left out and why, and a way out that runs again', async () => {
    const { runs, text } = await show({
      type: 'slots',
      slots,
      pool: {
        ...nothing,
        worn: 43,
        level: 12,
        several: 5,
        severalFor: ['worn', 'level'],
        waysOut: [{ everyone: true }, { levelLow: 16 }],
      },
    })
    expect(text()).toContain('Not enough artifacts for the team')
    expect(text()).toContain('No Goblet at +20 for Furina.')
    expect(text()).toContain(
      'Artifacts left out: 43 worn by characters outside the team, 12 below +20, and 5 for more than one reason (worn by others, level).'
    )
    press('artifacts from +16')
    expect(runs).toHaveLength(1)
    // (run with the change, not with the settings before it)
    expect(runs[0]).toMatchObject({ levelLow: 16, levelHigh: 20 })
    expect(runs[0].useOtherChars).toBeFalsy()
  })

  it('no way out: how many pieces are missing with all of them, and what to do', async () => {
    const { text } = await show({
      type: 'slots',
      slots,
      pool: { ...nothing, missing: { goblet: 2 } },
    })
    expect(text()).toContain('the team still lacks: Goblet ×2.')
    expect(text()).toContain('Add artifacts to your inventory')
    expect(screen.queryByText('Search again with')).toBeNull()
  })

  it('main stats not ticked: the tab they are ticked on', async () => {
    await show({
      type: 'slots',
      slots: { Furina: [{ ...slots.Furina[0], mainStatKeys: ['hp_'] }] },
      pool: { ...nothing, mainStat: 2, missing: { goblet: 1 } },
    })
    expect(
      screen.getByRole('link', { name: 'Open Furina’s Optimize tab' })
    ).toBeTruthy()
  })

  it('a minimum: its figures, by name, and the tab a typed one is changed on', async () => {
    const shortfalls = {
      Furina: [{ path: ['total', 'enerRech_'], value: 1.8, min: 2.103 }],
    }
    const typed = await show({ type: 'requirements', shortfalls })
    expect(typed.text()).toContain('A minimum is out of reach')
    expect(typed.text()).toContain('180%, needs 210.3%')
    expect(typed.text()).not.toContain('enerRech_')
    expect(
      screen
        .getByRole('link', { name: 'Open Furina’s Optimize tab' })
        .getAttribute('href')
    ).toBe('#/teams/team/Furina/optimize')
    cleanup()
    // (from the ER calculator: not typed there)
    await show({ type: 'requirements', shortfalls }, { automaticEr: true })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('a setting: what to change, with the names players know', async () => {
    const { text } = await show({
      type: 'settings',
      message: 'Select at least one weapon for YumemizukiMizuki.',
    })
    expect(text()).toContain('A setting needs a change')
    expect(text()).not.toContain('went wrong')
  })

  it('an error of ours: says it is not their settings, and offers feedback', async () => {
    const asked = vi.fn()
    window.addEventListener('stellar:feedback', asked)
    const { runs, text } = await show({
      type: 'broken',
      why: 'other',
      detail: 'x is null',
    })
    expect(text()).toContain('It’s not your artifacts or settings')
    expect(text()).toContain('x is null')
    press('Send feedback')
    expect(asked).toHaveBeenCalledTimes(1)
    press('Try again')
    expect(runs).toHaveLength(1)
    window.removeEventListener('stellar:feedback', asked)
    cleanup()
    await show({ type: 'broken', why: 'load', detail: 'Failed to fetch' })
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy()
    expect(screen.queryByText('Failed to fetch')).toBeNull()
  })
})

describe('a failure in one line', () => {
  it('names who and by how much, and what to do', () => {
    const { result } = renderHook(() => useFailureText(), { wrapper })
    const text = result.current
    expect(text({ type: 'slots', slots })).toBe(
      'Not enough artifacts for the team: Furina.'
    )
    expect(
      text({
        type: 'requirements',
        shortfalls: {
          Furina: [{ path: ['total', 'enerRech_'], value: 1.5, min: 2 }],
        },
      })
    ).toMatch(/^A minimum is out of reach\. Furina: .+ 150%, needs 200%\.$/)
    expect(text({ type: 'broken', why: 'memory', detail: 'oom' })).toBe(
      'Your browser ran out of memory. Close other tabs or programs, then try again.'
    )
  })
  const slots = {
    Furina: [{ slotKey: 'goblet' as const, levelLow: 20, levelHigh: 20 }],
  }
})
