import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptSheetUIData,
  teamOptUIData,
} from '@genshin-optimizer/engine/optimizers/team'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { theme } from '@genshin-optimizer/gi/theme'
import { basicStats } from '@genshin-optimizer/gi/ui'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemberDetails, type ResultDetailsData } from './ResultDetails'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    i18n: {},
    t: (key: string, options?: string | Record<string, unknown>) =>
      typeof options === 'string'
        ? options
        : String(options?.['defaultValue'] ?? key.split('.').at(-1)),
  }),
}))

afterEach(cleanup)
// (juanlab: the site starts in Italian; the stat names here are the English ones)
beforeAll(() => i18n.changeLanguage('en'))

function details(): { value: ResultDetailsData; final: number; sheet: number } {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of ['Xiangling', 'Bennett'] as const)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  database.weapons.ensureEquipments()
  const ids = ['Xiangling', 'Bennett'].map((k) =>
    database.teamChars.new(k as never)
  )
  database.teamChars.set(ids[1], {
    conditional: { Bennett: { activeInArea: 'activeInArea' } },
  })
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const teamOpt = { ...initTeamOpt(), onField: 'Xiangling' as const }
  const after = teamOptUIData(database, teamId, 'F', teamOpt)!.Xiangling!
  const sheet = teamOptSheetUIData(database, teamId, 'F', teamOpt)!.Xiangling!
  return {
    value: {
      after: { Xiangling: basicStats(after) },
      now: {},
      extras: {},
      nowExtras: {},
      data: { Xiangling: after },
      sheet: { Xiangling: basicStats(sheet) },
      sheetData: { Xiangling: sheet },
      nowSheet: {},
    },
    final: after.get(uiInput.total.atk).value,
    sheet: sheet.get(uiInput.total.atk).value,
  }
}

describe("a result member's stats", () => {
  it('switch between the final stats and the unbuffed ones of the character screen', () => {
    const { value, final, sheet } = details()
    render(
      <ThemeProvider theme={theme}>
        <MemberDetails characterKey="Xiangling" details={value} />
      </ThemeProvider>
    )
    const shown = (title: string, atk: number) =>
      !!screen
        .getByRole('region', { name: title })
        .textContent?.includes(`ATK${atk.toFixed(2)}`)
    expect(screen.getByRole('region', { name: 'Final stats' })).toBeTruthy()
    expect(shown('Final stats', final)).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Unbuffed' }))
    expect(screen.queryByRole('region', { name: 'Final stats' })).toBeNull()
    expect(shown('Unbuffed stats', sheet)).toBe(true)
    expect(shown('Unbuffed stats', final)).toBe(false)
    expect(final).toBeGreaterThan(sheet * 1.2)
  })
})
