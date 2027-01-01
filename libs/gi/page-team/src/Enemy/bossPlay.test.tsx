// @vitest-environment jsdom

import type { FightTeam } from '@genshin-optimizer/engine/fight'
import {
  enemyFight,
  enemyHpOf,
  stygianBosses,
} from '@genshin-optimizer/engine/fight'
import type { Team, TeamFightSettings } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { FightBreakdown } from '@genshin-optimizer/gi/ui'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { bossPlaySettings } from './bossPlaySettings'
import { EnemyFigures } from './EnemySetup'
import { FightTimeline } from './FightTimeline'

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
const saved = vi.hoisted(() => ({ team: {} as Record<string, unknown> }))
vi.mock('./enemyScope', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSetEnemy: () => (change: (team: Record<string, unknown>) => void) =>
    change(saved.team),
}))

// juanlab: numbers as the site's language writes them (9.5 in English)
beforeAll(() => i18n.changeLanguage('en'))
afterEach(cleanup)

const PRIMO_GEOVISHAP_BOSS = 1015061
const IMMORTAL_CONSTRUCT_BOSS = 1015062

const theme = createTheme({
  palette: {
    mode: 'dark',
    ...Object.fromEntries(
      ['pyro', 'hydro', 'electro', 'cryo', 'geo', 'anemo', 'dendro'].map(
        (e) => [e, { main: '#888' }]
      )
    ),
  },
})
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
const fight = (more: Partial<FightTeam> = {}): FightTeam => ({
  dps: { cryo: 250_000 },
  baseRes: all(0.1),
  effRes: all(0.1),
  ...more,
})
const enemy = (id: number, settings: TeamFightSettings = {}) => {
  const boss = stygianBosses.find((b) => b.id === id)!
  return {
    enemyOverride: {
      enemyLevel: 105,
      ...Object.fromEntries(
        Object.entries(boss.phases[0].res).map(([e, v]) => [
          `${e}_enemyRes_`,
          v,
        ])
      ),
    },
    enemyPreset: `stygian:${id}:${boss.main}`,
    fightSettings: { fullEnergy: true, ...settings },
  } as unknown as Team
}
const shown = (node: React.ReactNode) =>
  render(<ThemeProvider theme={theme}>{node}</ThemeProvider>)
const breakdown = (team: Team, of: FightTeam) => {
  shown(
    <FightBreakdown estimate={enemyFight(team, of)!} hp={enemyHpOf(team)!} />
  )
  return document.body.textContent ?? ''
}

describe('the Primo Geovishap’s fight as told', () => {
  it('says when its Geovishap falls and what each Shower into a shield takes', () => {
    const team = enemy(PRIMO_GEOVISHAP_BOSS)
    const of = fight({
      dps: { cryo: 500_000 },
      accord: true,
      shielder: 'geoElectro',
    })
    shown(<EnemyFigures team={team} fight={of} />)
    expect(screen.getByText(/^Its Geovishap defeated at \d+s$/)).toBeTruthy()
    cleanup()
    const text = breakdown(team, of)
    expect(text).toContain('an Enlightened character’s hit with Grand Accord')
    expect(text).toMatch(/1 of 1 defeated in time, at \d+s\..+: 12% of its HP/)
    expect(text).toContain('Primordial Showers')
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('{{')
  })

  it('counts both Geovishaps of a longer fight', () => {
    const team = enemy(PRIMO_GEOVISHAP_BOSS)
    const of = fight({ dps: { cryo: 150_000 }, accord: true })
    shown(<EnemyFigures team={team} fight={of} />)
    expect(screen.getByText('2 of 2 Geovishaps defeated in time')).toBeTruthy()
    cleanup()
    expect(breakdown(team, of)).toMatch(
      /2 of 2 defeated in time, at \d+s, [\dm s]+\..+: 24% of its HP/
    )
  })

  it('says the team leaves it alone when it can’t fall in time', () => {
    const team = enemy(PRIMO_GEOVISHAP_BOSS)
    const of = fight({ dps: { cryo: 60_000 } })
    shown(<EnemyFigures team={team} fight={of} />)
    expect(screen.getByText('No Geovishap defeated in time')).toBeTruthy()
    cleanup()
    expect(breakdown(team, of)).toContain('The team stays on the boss')
  })
})

describe('the Immortal Construct’s fight as told', () => {
  it('counts its layers, what they cost it and what it heals', () => {
    const team = enemy(IMMORTAL_CONSTRUCT_BOSS)
    shown(<EnemyFigures team={team} fight={fight()} />)
    expect(screen.getByText(/^\d+ of \d+ layers broken$/)).toBeTruthy()
    cleanup()
    const text = breakdown(team, fight())
    expect(text).toContain('Lifeflare states')
    expect(text).toContain('attacks that land')
    expect(text).toContain('Lifeflare state is assumed')
    expect(text).not.toContain('{{')
  })
})

describe('their timelines', () => {
  it.each([
    [PRIMO_GEOVISHAP_BOSS, 'On its Geovishap', 'Geovishap’s HP, in %'],
    [
      IMMORTAL_CONSTRUCT_BOSS,
      'Lifeflare: Tenacity (its layers up)',
      'Lifeflare layers',
    ],
  ])('name every state, meter and moment (%i)', (id, state, meter) => {
    const team = enemy(id)
    const of = fight({
      dps: { cryo: 400_000 },
      accord: true,
      shielder: 'other',
    })
    shown(<FightTimeline enemy={team} team={of} />)
    expect(screen.getAllByText(state).length).toBeGreaterThan(0)
    expect(screen.getAllByText(meter).length).toBeGreaterThan(0)
    const slider = screen.getByRole('slider')
    const seen = new Set<string>()
    fireEvent.keyDown(slider, { key: 'Home' })
    for (let s = 0; s < 120; s++) {
      fireEvent.keyDown(slider, { key: 'ArrowRight' })
      const text = slider.parentElement?.textContent ?? ''
      expect(text).not.toMatch(/undefined|NaN|\{\{|Horns/)
      for (const moment of text.match(
        /(Its Geovishap defeated|Primordial Shower into a shield|sets up its layers|A layer broken): −[\d.]+%/g
      ) ?? [])
        seen.add(moment)
    }
    expect([...seen].length).toBeGreaterThan(0)
  })
})

describe('how the team plays them, as set', () => {
  const settings = (id: number, set: TeamFightSettings = {}) => {
    saved.team = enemy(id, set) as unknown as Record<string, unknown>
    const Settings = bossPlaySettings[id]
    return shown(
      Settings ? (
        <Settings
          teamId="t"
          team={saved.team as unknown as Team}
          fight={fight({ dps: { cryo: 60_000 } })}
        />
      ) : null
    )
  }
  const kept = () => saved.team['fightSettings'] as TeamFightSettings

  it('sets the Geovishap defeated or left alone, and the shield up at its Shower', () => {
    settings(PRIMO_GEOVISHAP_BOSS)
    expect(screen.getByText('Not in time with this team')).toBeTruthy()
    expect(screen.getByText('None with this team')).toBeTruthy()
    fireEvent.click(screen.getByText('In time'))
    expect(kept().summonDefeated).toBe(true)
    fireEvent.click(screen.getByText('Left alone'))
    expect(kept().summonDefeated).toBe(false)
    fireEvent.click(screen.getByText('Geo or Electro'))
    expect(kept().blastShield).toBe('geoElectro')
    cleanup()
    settings(PRIMO_GEOVISHAP_BOSS, {
      summonDefeated: true,
      blastShield: 'other',
    })
    for (const auto of screen.getAllByText('Auto')) fireEvent.click(auto)
    expect(kept()).toEqual({ fullEnergy: true })
  })

  it('takes a whole number of attacks that land on the Construct’s turns', () => {
    settings(IMMORTAL_CONSTRUCT_BOSS)
    expect(screen.getByText('Assumed 3 while no shield is up')).toBeTruthy()
    const field = screen.getByRole('textbox')
    fireEvent.change(field, { target: { value: '4.6' } })
    fireEvent.blur(field)
    expect(kept().hitsTaken).toBe(5)
  })

  it('shows nothing for another boss', () => {
    expect(bossPlaySettings[1013061]).toBeUndefined()
  })
})
