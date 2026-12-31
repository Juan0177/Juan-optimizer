// @vitest-environment jsdom

import {
  type FrameData,
  frameOverrides,
  type ParsedRotation,
  type PlayerSkill,
  parseRotation,
  type RotationTimingSettings,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FrameDataPanel, type FrameTab, type FrameTeam } from './FrameDataPanel'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>()
  return {
    ...actual,
    useTranslation: () => ({
      t: (
        _key: string,
        opts?: string | { defaultValue?: string; [k: string]: unknown }
      ) => {
        if (typeof opts === 'string') return opts
        let out = opts?.defaultValue ?? _key
        if (opts)
          for (const [k, v] of Object.entries(opts))
            if (k !== 'defaultValue')
              out = out.replaceAll(`{{${k}}}`, String(v))
        return out
      },
    }),
  }
})

const theme = createTheme({ palette: { mode: 'dark' } })
const wrap = (node: ReactNode) => (
  <ThemeProvider theme={theme}>{node}</ThemeProvider>
)

afterEach(cleanup)

const theTeam: FrameTeam = {
  members: ['Anastasya', 'Vodyanitsa', 'Yelan'],
  constellations: {},
  elements: { Anastasya: 'cryo', Vodyanitsa: 'hydro', Yelan: 'hydro' },
}
const written = (text: string, { members }: FrameTeam) =>
  parseRotation(
    text,
    members.map((characterKey) => ({ characterKey, name: characterKey }))
  )
const theRotation = written('Anastasya hE Q N3 D W1', theTeam)
function Inspector({
  timeline = vi.fn(),
  close = vi.fn(),
  initial = {},
  initialTab,
  team = theTeam,
  rotation = theRotation,
  playerSkill,
  repeats = 1,
}: {
  timeline?: ReturnType<typeof vi.fn>
  close?: ReturnType<typeof vi.fn>
  initial?: FrameData
  initialTab?: FrameTab
  team?: FrameTeam
  rotation?: ParsedRotation
  playerSkill?: PlayerSkill
  repeats?: number
}) {
  const [frameData, setFrameData] = useState<FrameData>(initial)
  const [timing, setTiming] = useState<RotationTimingSettings>({ edits: {} })
  const [selectedStep, select] = useState<number>()
  const [selectedStart, startAt] = useState<number>()
  const sim = simulateRotation({
    ...team,
    rotation,
    frameData,
    frameOverrides: frameOverrides(rotation, timing.edits),
    swapFrames: timing.swapFrames,
    playerSkill,
    repeats,
    keep: 'all',
    recordFrames: true,
  })
  return (
    <FrameDataPanel
      {...{
        team,
        rotation,
        sim,
        timing,
        setTiming,
        initialTab,
        selectedStep,
        selectedStart,
        frameData,
        setFrameData,
      }}
      onSelectStep={(index, start) => {
        select(index)
        startAt(start)
      }}
      onTimeline={timeline}
      onClose={close}
      onWrite={vi.fn()}
      average={sim.frames / 60}
    />
  )
}
const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
function change(label: string, n: number) {
  const field = input(label)
  fireEvent.change(field, { target: { value: String(n) } })
  fireEvent.blur(field)
}
// (the site's decimal separator: "4,82 s avg" when the tests run in Italian)
const time = () =>
  Number(
    screen.getByText(/s avg/).textContent?.split(' ')[0]?.replace(',', '.')
  )
const expand = () =>
  fireEvent.click(screen.getByRole('button', { name: /^Anastasya N3/ }))
describe('Frame inspector', () => {
  it('defaults to character editing with just two tabs and follows the app theme', () => {
    render(wrap(<Inspector />))
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(
      screen
        .getByRole('radio', { name: 'Characters' })
        .getAttribute('aria-checked')
    ).toBe('true')
    expect(screen.queryByText('Settings')).toBeNull()
    expect(screen.queryByLabelText(/frame view/)).toBeNull()
    expect(screen.getByLabelText('Filter by action')).toBeTruthy()
    const actions = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
    const n5 = actions.findIndex((label) => label?.startsWith('N5'))
    expect(actions[n5 + 1]).toMatch(/^N6/)
    fireEvent.click(screen.getByText('This rotation'))
    expect(input('N3 Frames').value).toBe('65')
  })
  it('compares the two N4 releases and impacts for Yelan without a paragraph of rules', () => {
    render(wrap(<Inspector />))
    fireEvent.click(screen.getByRole('button', { name: 'Yelan' }))
    fireEvent.click(screen.getByRole('button', { name: /^N4 / }))
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Timing details' }))
    expect(
      screen.getAllByRole('columnheader').map((h) => h.textContent)
    ).toEqual(['Hit', 'Release', 'Flight', 'Impact'])
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(6)
    expect(rows[4].textContent).toBe('N4+8910 f+99 f')
    expect(rows[5].textContent).toBe('N4+10310 f+113 f')
    expect(screen.getByText('W +103 · WK +141 f')).toBeTruthy()
    expect(screen.getByText('gcsim · yelan')).toBeTruthy()
  })
  it('opens a standalone dialog with sources tucked away and returns to the writer', () => {
    const close = vi.fn()
    render(wrap(<Inspector initialTab="steps" close={close} />))
    expect(screen.getByRole('dialog', { name: 'Frame data' })).toBeTruthy()
    expand()
    const summary = screen.getByRole('button', { name: 'Timing details' })
    expect(summary.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(summary)
    expect(summary.getAttribute('aria-expanded')).toBe('true')
    expect(document.body.textContent).toContain('47a6bc7')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(close).toHaveBeenCalledOnce()
  })
  it('replays the step, shows the original cancel and restores its timing', () => {
    const timeline = vi.fn()
    render(wrap(<Inspector initialTab="steps" timeline={timeline} />))
    const before = time()
    expect(input('N3 Frames').value).toBe('65')
    expand()
    expect(document.body.textContent).toContain('16 + 32 + 15 + 2')
    expect(screen.getByText('N3 → Dash at 65 f')).toBeTruthy()
    change('N3 Frames', 125)
    expect(time()).toBeCloseTo(before + 1)
    expect(screen.getByText('N3 → Dash at 125 f')).toBeTruthy()
    expect(document.body.textContent).not.toContain('16 + 32 + 15 + 2')
    fireEvent.click(screen.getByText('Reset to 65 frames'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByText('View on timeline'))
    expect(timeline).toHaveBeenCalledOnce()
  })
  it('discards an unfinished value before Escape closes the dialog', () => {
    const close = vi.fn()
    render(wrap(<Inspector initialTab="steps" close={close} />))
    expand()
    const duration = input('Step duration')
    fireEvent.change(duration, { target: { value: '109' } })
    fireEvent.keyDown(duration, { key: 'Escape' })
    expect(duration.value).toBe('65')
    expect(close).not.toHaveBeenCalled()
    fireEvent.keyDown(duration, { key: 'Escape' })
    expect(close).toHaveBeenCalledOnce()
  })
  it('links to the actual state and back, with separate cancel and pause resets', () => {
    render(wrap(<Inspector initialTab="steps" />))
    const before = time()
    expand()
    fireEvent.click(screen.getByText('Character frames'))
    expect(input('N3 · Dash').value).toBe('65')
    change('N3 · Dash', 125)
    expect(time()).toBeCloseTo(before + 1)
    fireEvent.click(screen.getByText('Reset Dash to 65 f'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByText('Hitlag per hit'))
    change('N3 · N3 · hit 1', 5)
    expect(time()).toBeCloseTo(before + 0.05)
    fireEvent.click(screen.getByText('Reset this character'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByRole('button', { name: /^[\d.,]+ s$/ }))
    expect(screen.getByText('View on timeline')).toBeTruthy()
  })
  it('can use the kit value on an inherited dash and restore the original shared edit', () => {
    render(
      wrap(
        <Inspector
          initialTab="steps"
          initial={{ Anastasya: { dash: { frames: 24 } } }}
        />
      )
    )
    expect(input('D Frames').value).toBe('10')
    fireEvent.click(screen.getByRole('button', { name: /^Anastasya D/ }))
    expect(document.body.textContent).toContain('Full length24 f')
    expect(document.body.textContent).toContain('Kit length16 f')
    fireEvent.click(screen.getByText('Character frames'))
    fireEvent.click(screen.getByText('Use 16 f for this variant'))
    expect(input('D · Full length').value).toBe('16')
    fireEvent.click(screen.getByText('Reset D'))
    expect(input('D · Full length').value).toBe('24')
  })
  it('finds unplayed windups, limits to charged attacks and resets a flight edit', () => {
    render(wrap(<Inspector />))
    fireEvent.click(screen.getByRole('button', { name: 'Vodyanitsa' }))
    fireEvent.click(screen.getByText('Variants'))
    fireEvent.change(screen.getByLabelText('Filter by action'), {
      target: { value: 'charged' },
    })
    fireEvent.click(screen.getByRole('button', { name: /After E/ }))
    expect(document.body.textContent).toContain('Windup 17 f')
    change('CA · Projectile travel', 4)
    fireEvent.click(screen.getByText('Reset Projectile travel to 10 f'))
    expect(input('CA · Projectile travel').value).toBe('10')
  })
  it('explains waits and changes ping in place without losing the step', () => {
    render(wrap(<Inspector initialTab="steps" />))
    fireEvent.click(screen.getByRole('button', { name: /^Anastasya W1/ }))
    expect(document.body.textContent).toContain('W1 waits for 60 frames')
    fireEvent.click(screen.getByRole('button', { name: /Ping.*100 ms/ }))
    change('Ping', 200)
    expect(input('Swap time').value).toBe('24')
    fireEvent.click(screen.getByText(/KQM default/))
    expect(input('Swap time').value).toBe('12')
    fireEvent.keyDown(input('Ping'), { key: 'Escape' })
    expect(document.body.textContent).toContain('W1 waits for 60 frames')
  })

  describe('at a player skill', () => {
    const team: FrameTeam = {
      members: ['HuTao', 'Yelan'],
      constellations: { HuTao: 1 },
      elements: { HuTao: 'pyro', Yelan: 'hydro' },
    }
    const steps = (text: string, playerSkill?: PlayerSkill, repeats = 1) =>
      render(
        wrap(
          <Inspector
            initialTab="steps"
            team={team}
            rotation={written(text, team)}
            playerSkill={playerSkill}
            repeats={repeats}
          />
        )
      )

    it('says how late each button was pressed, and why for the one looked at', () => {
      const text = 'HuTao E 2[N2 CA D] Q -> Yelan E -> HuTao N1'
      const locks = () => screen.queryAllByText(/^Remaining animation/).length
      steps(text)
      const before = locks()
      expect(screen.queryByText(/f late/)).toBeNull()
      cleanup()
      steps(text, 'casual')
      expect(locks()).toBe(before)
      expect(screen.getAllByText('10 f late')).toHaveLength(1)
      expect(screen.getAllByText('15 f late')).toHaveLength(1)
      expect(screen.getByText('Swap → Yelan · 4 f late')).toBeTruthy()
      fireEvent.click(
        screen.getAllByRole('button', { name: /^HuTao D · \d+ f$/ })[1]
      )
      expect(
        screen.getByText(
          'Pressed 15 f late: going back and forth between two buttons.'
        )
      ).toBeTruthy()
    })

    it('lists what came too late where it was to be pressed', () => {
      steps('HuTao E 8[N2 CA J] N2 CA Q', 'casual')
      expect(
        screen.getByText(
          'HuTao: N2 CA J N2 CA skipped, Paramita Papilio ends first'
        )
      ).toBeTruthy()
    })

    it.each(['1', '2'])('…at the end of its own rotation: %s of 2', (nth) => {
      steps('Yelan E -> HuTao E 9[N2 CA J]', 'casual', 2)
      fireEvent.click(screen.getByRole('button', { name: nth }))
      const out = screen.getByText(/skipped, Paramita Papilio ends first$/)
      const jump = screen
        .getAllByRole('button', { name: /^HuTao J · \d+ f$/ })
        .at(-1)!
      expect(
        jump.compareDocumentPosition(out) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })
  })
})

describe('Particle travel time', () => {
  // (the page behind an open popover is hidden from roles)
  const chip = () => screen.getByText('Particles')
  const panel = (initial?: FrameData) => {
    render(wrap(<Inspector initial={initial} />))
    fireEvent.click(chip())
  }

  it('sets it for everyone, or one member, and goes back to the default', () => {
    panel()
    expect(chip().textContent).toBe('Particles100 f')
    change('Particles · Everyone', 77)
    expect(chip().textContent).toBe('Particles77 f')
    expect(input('Particles · Yelan').value).toBe('77')
    change('Particles · Yelan', 90)
    expect(chip().textContent).toBe('Particles77–90 f')
    expect(input('Particles · Everyone').value).toBe('')
    fireEvent.click(screen.getByText('Reset to default'))
    expect(chip().textContent).toBe('Particles100 f')
    expect(input('Particles · Yelan').value).toBe('100')
  })

  it('is no edited action, and resetting a character’s actions keeps it', () => {
    panel({
      Anastasya: { particles: { travel: 70 }, normal1: { frames: 51 } },
    })
    expect(screen.queryByText(/Reset unavailable edit/)).toBeNull()
    fireEvent.click(screen.getByText('Reset this character'))
    expect(screen.queryByText('Reset this character')).toBeNull()
    expect(input('Particles · Anastasya').value).toBe('70')
  })
})
