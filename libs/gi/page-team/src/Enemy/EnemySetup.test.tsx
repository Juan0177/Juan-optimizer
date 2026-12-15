// @vitest-environment jsdom

import type { FightTeam } from '@genshin-optimizer/engine/fight'
import { enemyFight, stygianBosses } from '@genshin-optimizer/engine/fight'
import type { Team } from '@genshin-optimizer/gi/db'
import { FightBreakdown } from '@genshin-optimizer/gi/ui'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EnemyFigures } from './EnemySetup'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      let text =
        typeof options === 'string'
          ? options
          : String(options?.['defaultValue'] ?? key.split('.').at(-1))
      if (typeof options === 'object')
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    },
  }),
}))

afterEach(cleanup)

const theme = createTheme({ palette: { mode: 'dark' } })
const all = (v: number) => ({
  physical: v,
  anemo: v,
  geo: v,
  electro: v,
  dendro: v,
  hydro: v,
  pyro: v,
  cryo: v,
})
/** 100K steady DPS; its first 20 s from no Energy at 20K */
const fight: FightTeam = {
  dps: { pyro: 100_000 },
  baseRes: all(0.1),
  effRes: all(0.1),
  opening: { dps: { pyro: 20_000 }, seconds: 20 },
}
/** The Lava Dragon Statue at Dire (11,183,934 HP), its mechanics not modelled */
const lavaDragon = (fullEnergy: boolean) => {
  const boss = stygianBosses.find((b) => b.id === 1001062)!
  const phase = boss.phases.find((p) => p.key === boss.main)!
  return {
    enemyOverride: {
      enemyLevel: 110,
      ...Object.fromEntries(
        Object.entries(phase.res).map(([e, v]) => [
          `${e}_enemyRes_`,
          v === 'immune' ? Number.MAX_VALUE : v,
        ])
      ),
    },
    enemyPreset: `stygian:1001062:${boss.main}`,
    fightSettings: { fullEnergy },
  } as unknown as Team
}
const custom = (fullEnergy: boolean) =>
  ({
    enemyOverride: { enemyLevel: 100 },
    enemyHp: 1_000_000,
    fightSettings: { fullEnergy },
  }) as unknown as Team

const figures = (team: Team) =>
  render(
    <ThemeProvider theme={theme}>
      <EnemyFigures team={team} fight={fight} />
    </ThemeProvider>
  )

describe('the time to defeat a boss whose mechanics are not modelled', () => {
  it('is HP ÷ DPS at full Energy', () => {
    figures(lavaDragon(true))
    expect(screen.getByText('1m 52s')).toBeTruthy()
    expect(screen.getByText('Its HP ÷ the team’s DPS')).toBeTruthy()
  })
  it('says it includes the opening rotation when the fight starts at 0 Energy', () => {
    figures(lavaDragon(false))
    // (20 s at 20K, then 10,783,934 HP at 100K: 107.8 s)
    expect(screen.getByText('2m 08s')).toBeTruthy()
    expect(
      screen.getByText('Opening rotation + remaining HP at steady DPS')
    ).toBeTruthy()
    expect(screen.queryByText('Its HP ÷ the team’s DPS')).toBeNull()
  })
  it('breaks the opener down in its tooltip', () => {
    const team = lavaDragon(false)
    render(
      <FightBreakdown estimate={enemyFight(team, fight)!} hp={11_183_934} />
    )
    expect(
      screen.getByText('• Opening rotation: 20s at 20K DPS (4% of its HP)')
    ).toBeTruthy()
    expect(
      screen.getByText('• Then the remaining HP at 100K steady DPS: 1m 48s')
    ).toBeTruthy()
    expect(screen.getByText('Its mechanics are not counted')).toBeTruthy()
  })
})

describe('the time to defeat an enemy set by hand', () => {
  it('is at the team’s DPS at full Energy', () => {
    figures(custom(true))
    expect(screen.getByText('10s')).toBeTruthy()
    expect(screen.getByText('At 100K team DPS')).toBeTruthy()
  })
  it('says it includes the opening rotation when the fight starts at 0 Energy', () => {
    figures(custom(false))
    // (20 s at 20K: 400K, then 600K at 100K: 6 s)
    expect(screen.getByText('26s')).toBeTruthy()
    expect(
      screen.getByText('Opening rotation + remaining HP at steady DPS')
    ).toBeTruthy()
    const team = custom(false)
    cleanup()
    render(
      <FightBreakdown
        estimate={enemyFight(team, fight)!}
        hp={1_000_000}
        custom
      />
    )
    expect(screen.queryByText(/its HP ÷ the team’s DPS/)).toBeNull()
    expect(
      screen.getByText('• Opening rotation: 20s at 20K DPS (40% of its HP)')
    ).toBeTruthy()
    expect(
      screen.getByText('• Then the remaining HP at 100K steady DPS: 6s')
    ).toBeTruthy()
  })
})
