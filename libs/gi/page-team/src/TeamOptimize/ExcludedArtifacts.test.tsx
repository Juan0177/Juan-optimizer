// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExcludedArtsTile } from './ExcludedArtifacts'
import { excludeArts, restoreExcludedArts } from './excludedArts'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      if (typeof options === 'string') return options
      let text = String(
        (options?.['count'] === 1 && options?.['defaultValue_one']) ||
          (options?.['defaultValue'] ?? options?.['defaultValue_other'] ?? key)
      )
      for (const [k, v] of Object.entries(options ?? {}))
        text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    },
  }),
}))

afterEach(cleanup)

const setUp = (
  change: (teamOpt: TeamOpt, ids: string[]) => void,
  ownExcluded: (ids: string[]) => string[] = () => []
) => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const ids = [0, 1, 2].map(() =>
    database.arts.new(randomizeArtifact({ slotKey: 'flower' }))
  )
  const optConfigId = database.optConfigs.new({
    artExclusion: ownExcluded(ids),
  })
  const members = [
    { characterKey: 'Furina', teamChar: { optConfigId } },
  ] as unknown as TeamOptMember[]
  const start = initTeamOpt()
  change(start, ids)
  const now = { teamOpt: start }
  function Tile() {
    const [teamOpt, set] = useState(start)
    now.teamOpt = teamOpt
    return (
      <ExcludedArtsTile
        members={members}
        teamOpt={teamOpt}
        setTeamOpt={(update) =>
          set((before) => {
            const next = structuredClone(before)
            return (typeof update === 'function' && update(next)) || next
          })
        }
      />
    )
  }
  render(
    <DatabaseContext.Provider
      value={{ database, databases: [database], setDatabase: vi.fn() }}
    >
      <ThemeProvider theme={theme}>
        <Tile />
      </ThemeProvider>
    </DatabaseContext.Provider>
  )
  return { now, ids }
}

describe('the Excluded artifacts tile', () => {
  it('has a switch that stops leaving them out, keeping the list', () => {
    const { now, ids } = setUp(
      (o, ids) => {
        o.excludedArts = [ids[0]]
      },
      (ids) => [ids[1]]
    )
    const toggle = screen.getByRole('checkbox', { name: /Excluded artifacts/ })
    expect((toggle as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText('2 artifacts')).toBeTruthy()

    fireEvent.click(toggle)
    expect((toggle as HTMLInputElement).checked).toBe(false)
    expect(now.teamOpt).toMatchObject({
      excludedArts: [ids[0]],
      excludedArtsOff: true,
    })
    expect(toggle.closest('label')!.textContent).toContain('Off · 2 artifacts')

    fireEvent.click(toggle)
    expect((toggle as HTMLInputElement).checked).toBe(true)
    // (as before the switch was touched: a saved result still belongs to these settings)
    expect('excludedArtsOff' in now.teamOpt).toBe(false)
  })

  it('opens the list from its count without switching it off', () => {
    const { now } = setUp((o, ids) => {
      o.excludedArts = [ids[0]]
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit excluded artifacts: 1' })
    )
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(now.teamOpt.excludedArtsOff).toBeUndefined()
  })

  it('has no switch with nothing to leave out: a click finds some', () => {
    setUp((o) => {
      o.excludedArts = ['deleted']
    })
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Excluded artifacts/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('excluding an artifact', () => {
  it('puts a list that was off to use again, and Undo gives back what was there', () => {
    const before = {
      ...initTeamOpt(),
      excludedArts: ['a'],
      excludedArtsOff: true,
    }
    const teamOpt = structuredClone(before)
    excludeArts(teamOpt, ['b', 'a'])
    expect(teamOpt.excludedArts).toEqual(['a', 'b'])
    expect('excludedArtsOff' in teamOpt).toBe(false)
    restoreExcludedArts(teamOpt, before)
    expect(teamOpt).toEqual(before)
  })

  it('leaves a list in use as it is', () => {
    const before = initTeamOpt()
    const teamOpt = structuredClone(before)
    excludeArts(teamOpt, ['b'])
    restoreExcludedArts(teamOpt, before)
    expect(teamOpt).toEqual(before)
    expect('excludedArtsOff' in teamOpt).toBe(false)
  })
})
