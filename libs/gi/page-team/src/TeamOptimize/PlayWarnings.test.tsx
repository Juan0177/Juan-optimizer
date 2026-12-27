// @vitest-environment jsdom
import {
  type PlayerSkill,
  parseRotation,
  type SimulationResult,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LeftOutWarning, WaitsWarning } from './PlayWarnings'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) =>
      typeof options === 'string'
        ? options
        : Object.entries(options ?? {}).reduce(
            (out, [k, v]) => out.replaceAll(`{{${k}}}`, String(v)),
            String(
              options?.['defaultValue'] ??
                options?.[
                  options['count'] === 1
                    ? 'defaultValue_one'
                    : 'defaultValue_other'
                ] ??
                key
            )
          ),
  }),
}))
vi.mock('./MemberAvatar', () => ({
  MemberAvatar: ({ characterKey }: { characterKey: string }) => (
    <i>{characterKey}</i>
  ),
}))

afterEach(cleanup)

const play = (text: string, playerSkill?: PlayerSkill) => {
  const members: CharacterKey[] = ['HuTao', 'Clorinde']
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: {},
    elements: { HuTao: 'pyro', Clorinde: 'electro' },
    playerSkill,
    repeats: 1,
  })
}
const warn = (text: string, playerSkill?: PlayerSkill) =>
  render(
    <ThemeProvider theme={createTheme()}>
      <LeftOutWarning sim={play(text, playerSkill)} />
    </ThemeProvider>
  )

describe('what is left out at a player skill', () => {
  it('is told above the timeline: how many actions, which, and for what', () => {
    warn('HuTao E 9[N2 CA J]', 'casual')
    expect(screen.getByText('6 actions don’t fit')).toBeTruthy()
    expect(screen.getByText('N2 CA J N2 CA J')).toBeTruthy()
    expect(
      screen.getByText('Skipped: Paramita Papilio ends first')
    ).toBeTruthy()
  })

  it('is told of one alone too', () => {
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <LeftOutWarning
          sim={
            {
              leftOut: [
                {
                  characterKey: 'HuTao',
                  stance: 'Paramita Papilio',
                  actions: [{ text: 'N1', index: 3 }],
                  t: 0,
                  rotation: 0,
                },
              ],
            } as unknown as SimulationResult
          }
        />
      </ThemeProvider>
    )
    expect(container.textContent).toContain('1 action doesn’t fit')
  })

  it('names no stance where it is about several', () => {
    warn('HuTao E 9[N2 CA J] -> Clorinde E 6[N3 E] N3 E', 'casual')
    expect(
      screen.getByText('Skipped: their stance or Burst ends first')
    ).toBeTruthy()
  })

  it('is nothing at Pro, or where all is in time', () => {
    expect(warn('HuTao E 9[N2 CA J]').container.textContent).toBe('')
    expect(warn('HuTao E 5[N2 CA J]', 'casual').container.textContent).toBe('')
  })
})

describe('what a rotation waits for', () => {
  it('is told with its time, a swap and Stamina by name', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <WaitsWarning
          waited={{
            seconds: 3.25,
            waits: [
              {
                label: 'HuTao E',
                characterKey: 'HuTao',
                action: 'E',
                seconds: 2,
              },
              {
                label: 'HuTao CA',
                characterKey: 'HuTao',
                action: 'CA',
                seconds: 1,
                stamina: true,
              },
              {
                label: 'swap Clorinde',
                characterKey: 'Clorinde',
                action: undefined,
                seconds: 0.25,
              },
            ],
          }}
        />
      </ThemeProvider>
    )
    expect(screen.getByText('Waits 3.3 s per rotation')).toBeTruthy()
    expect(screen.getByText('swap')).toBeTruthy()
    expect(screen.getByText('Stamina')).toBeTruthy()
    expect(screen.getByText('Not ready in time')).toBeTruthy()
  })
})
