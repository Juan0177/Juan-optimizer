import { i18n } from '@genshin-optimizer/gi/i18n'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SlotsUnfilled } from './SlotsUnfilled'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTranslation: () => ({
    t: (
      key: string,
      options?: string | { defaultValue?: string; [k: string]: unknown }
    ) => {
      if (key.startsWith('charNames_gen:')) return key.split(':')[1]
      if (typeof options === 'string') return options
      let out = options?.defaultValue ?? key
      for (const [k, v] of Object.entries(options ?? {}))
        if (k !== 'defaultValue') out = out.replaceAll(`{{${k}}}`, String(v))
      return out
    },
  }),
}))

afterEach(cleanup)
// (juanlab: the site starts in Italian; these texts are the English ones, stat names included)
beforeAll(() => i18n.changeLanguage('en'))

// (player report: a run that left a member's sands empty)
describe('a run stopped by a slot no artifact fills', () => {
  it('names the slot, its main stats and levels, and the member', () => {
    render(
      <SlotsUnfilled
        slots={{
          Xilonen: [
            {
              slotKey: 'sands',
              mainStatKeys: ['enerRech_'],
              levelLow: 16,
              levelHigh: 20,
            },
          ],
        }}
      />
    )
    expect(
      screen.getByText('No ER Sands at +16 or above for Xilonen.')
    ).toBeTruthy()
  })

  it('says when the pieces that fill it are in another member’s build, one line per slot', () => {
    render(
      <SlotsUnfilled
        slots={{
          Xilonen: [
            { slotKey: 'flower', levelLow: 20, levelHigh: 20 },
            {
              slotKey: 'goblet',
              mainStatKeys: ['def_', 'geo_dmg_'],
              levelLow: 0,
              levelHigh: 20,
              held: true,
            },
          ],
        }}
      />
    )
    expect(screen.getByText('No Flower at +20 for Xilonen.')).toBeTruthy()
    expect(
      screen.getByText(
        'Every DEF%/Geo Goblet at any level is in another member’s build: none is left for Xilonen.'
      )
    ).toBeTruthy()
  })

  it('members who share too few pieces: how many there are, on one line', () => {
    const held = (slotKey: 'sands' | 'goblet') => ({
      slotKey,
      levelLow: 20,
      levelHigh: 20,
      held: true as const,
    })
    render(
      <SlotsUnfilled
        slots={{
          Xilonen: [{ ...held('sands'), mainStatKeys: ['enerRech_'] }],
          Furina: [held('goblet')],
          Mona: [held('goblet')],
        }}
        crowded={[
          { slotKey: 'sands', pieces: 1, members: 2 },
          { slotKey: 'goblet', pieces: 2, members: 4 },
        ]}
      />
    )
    expect(screen.getByText(/^ER Sands: only 1 at \+20 for 2/)).toBeTruthy()
    expect(screen.getByText(/^Goblet: only 2 at \+20 for 4/)).toBeTruthy()
    expect(screen.queryByText(/another member/)).toBeNull()
  })

  it('members with nothing for any slot: one short line', () => {
    const nothing = (
      ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const
    ).map((slotKey) => ({
      slotKey,
      levelLow: 20,
      levelHigh: 20,
      ...(slotKey === 'sands' && { mainStatKeys: ['enerRech_' as const] }),
    }))
    render(<SlotsUnfilled slots={{ Xilonen: nothing, Mona: nothing }} />)
    expect(
      screen.getByText('No free artifacts at +20 for Xilonen and Mona.')
    ).toBeTruthy()
  })
})
