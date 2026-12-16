// @vitest-environment jsdom

import {
  type FrameData,
  frameOverrides,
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

const team: FrameTeam = {
  members: ['Anastasya', 'Vodyanitsa'],
  constellations: {},
  elements: { Anastasya: 'cryo', Vodyanitsa: 'hydro' },
}
const rotation = parseRotation(
  'Anastasya hE Q N3 D W1',
  team.members.map((characterKey) => ({ characterKey, name: characterKey }))
)
function Inspector({
  timeline = vi.fn(),
  initial = {},
}: {
  timeline?: ReturnType<typeof vi.fn>
  initial?: FrameData
}) {
  const [frameData, setFrameData] = useState<FrameData>(initial)
  const [timing, setTiming] = useState<RotationTimingSettings>({ edits: {} })
  const [tab, setTab] = useState<FrameTab>('steps')
  const [selectedStep, select] = useState<number>()
  const [selectedStart, startAt] = useState<number>()
  const sim = simulateRotation({
    ...team,
    rotation,
    frameData,
    frameOverrides: frameOverrides(rotation, timing.edits),
    swapFrames: timing.swapFrames,
    repeats: 1,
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
        tab,
        setTab,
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
const time = () =>
  Number(screen.getByText(/s avg/).textContent?.split(' · ')[1].split(' ')[0])
const expand = () =>
  fireEvent.click(screen.getByRole('button', { name: /Anastasya N3/ }))
describe('Frame inspector', () => {
  it('replays the step, shows the original cancel and restores its timing', () => {
    const timeline = vi.fn()
    render(wrap(<Inspector timeline={timeline} />))
    const before = time()
    expect(input('N3 Frames').value).toBe('64')
    expand()
    expect(document.body.textContent).toContain('16 + 32 + 14 + 2')
    change('N3 Frames', 124)
    expect(time()).toBeCloseTo(before + 1)
    fireEvent.click(screen.getByText('Reset to 64 frames'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByText('View on timeline'))
    expect(timeline).toHaveBeenCalledOnce()
  })
  it('links to the actual state and back, with separate cancel and pause resets', () => {
    render(wrap(<Inspector />))
    const before = time()
    expand()
    fireEvent.click(screen.getByText('Character frames'))
    expect(input('N3 · Dash').value).toBe('64')
    change('N3 · Dash', 124)
    expect(time()).toBeCloseTo(before + 1)
    fireEvent.click(screen.getByText('Reset Dash to 64 f'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByText('Adjust hitlag per hit'))
    change('N3 · N3 · hit 1', 5)
    expect(time()).toBeCloseTo(before + 0.05)
    fireEvent.click(screen.getByText('Reset this character'))
    expect(time()).toBe(before)
    fireEvent.click(screen.getByRole('button', { name: /^[\d.]+ s$/ }))
    expect(screen.getByText('View on timeline')).toBeTruthy()
  })
  it('can use the kit value on an inherited dash and restore the original shared edit', () => {
    render(
      wrap(<Inspector initial={{ Anastasya: { dash: { frames: 24 } } }} />)
    )
    expect(input('D Frames').value).toBe('12')
    fireEvent.click(screen.getByRole('button', { name: /Anastasya D/ }))
    expect(document.body.textContent).toContain('Full length 24 f')
    expect(document.body.textContent).toContain('Kit length 14 f')
    fireEvent.click(screen.getByText('Character frames'))
    fireEvent.click(screen.getByText('Use 14 f for this variant'))
    expect(input('D · Full length').value).toBe('14')
    fireEvent.click(screen.getByText('Reset D'))
    expect(input('D · Full length').value).toBe('24')
  })
  it('finds unplayed windups, limits to charged attacks and resets a flight edit', () => {
    render(wrap(<Inspector />))
    fireEvent.click(screen.getByText('Characters'))
    fireEvent.click(screen.getByRole('button', { name: 'Vodyanitsa' }))
    fireEvent.click(screen.getByText(/^Variants /))
    fireEvent.change(screen.getByLabelText('Filter by action'), {
      target: { value: 'charged' },
    })
    fireEvent.click(screen.getByRole('button', { name: /After E/ }))
    expect(document.body.textContent).toContain('17 f before release')
    change('CA · Projectile travel', 4)
    fireEvent.click(screen.getByText('Reset Projectile travel to 10 f'))
    expect(input('CA · Projectile travel').value).toBe('10')
  })
  it('explains waits and links ping and swap settings in both color modes', () => {
    render(wrap(<Inspector />))
    fireEvent.click(screen.getByRole('button', { name: /Anastasya W1/ }))
    expect(document.body.textContent).toContain('W1 waits for 60 frames')
    fireEvent.click(screen.getByLabelText('Use light frame view'))
    fireEvent.click(screen.getByText('Settings'))
    change('Ping', 200)
    expect(input('Swap time').value).toBe('24')
    fireEvent.click(screen.getByText(/Use KQM standard/))
    expect(input('Swap time').value).toBe('12')
    fireEvent.click(screen.getByLabelText('Use dark frame view'))
  })
})
