import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { createLive } from './livePick'
import { RankList, type RankOption } from './RankList'

vi.mock('@genshin-optimizer/gi/db-ui', async (original) => ({
  ...(await original<object>()),
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('@genshin-optimizer/gi/ui', async (original) => ({
  ...(await original<object>()),
  CharacterName: ({ characterKey }: { characterKey: string }) => characterKey,
}))

type Weapon = RankOption['weapon']['key']
const row = (
  key: Weapon,
  total: number,
  more: Partial<RankOption> = {}
): RankOption => ({
  weapon: { key, refinement: 1 },
  sets: { BlizzardStrayer: 4 },
  total,
  ...more,
})
const swords = [
  row('MistsplitterReforged', 1000),
  row('TheBlackSword', 905),
  row('AmenomaKageuchi', 400),
]
const list = (
  props: Partial<ComponentProps<typeof RankList<RankOption, Weapon>>>
) => (
  <RankList<RankOption, Weapon>
    options={swords}
    live={createLive<Weapon>('MistsplitterReforged')}
    selected={(o, pick) => o.weapon.key === pick}
    onSelect={vi.fn()}
    disabled={false}
    label={(o) => o.weapon.key}
    {...props}
  />
)
const hiddenOf = (name: RegExp) =>
  screen
    .getByRole('button', { name })
    .querySelector<HTMLElement>('.rank-bar')!
    .style.transform.match(/translateX\(-([\d.]+)%/)?.[1]

describe('RankList', () => {
  it('draws each bar as long as its share of the best', async () => {
    render(list({}))
    // (the texts load on the first render)
    await screen.findByRole('button', { name: /Mistsplitter/ })
    expect(hiddenOf(/Mistsplitter/)).toBe('0')
    expect(hiddenOf(/BlackSword/)).toBe('9.5')
    expect(hiddenOf(/Amenoma/)).toBe('60')
  })

  it('marks a pick at once, and compares the others with it', () => {
    const live = createLive<Weapon>('MistsplitterReforged')
    const label = vi.fn((o: RankOption) => o.weapon.key)
    render(list({ live, label }))
    expect(
      screen.getByRole('button', { name: /BlackSword/ }).textContent
    ).toContain('−9.5%')
    label.mockClear()
    act(() => live.set('TheBlackSword'))
    const picked = screen.getByRole('button', { name: /BlackSword/ })
    expect(picked.getAttribute('aria-pressed')).toBe('true')
    expect(picked.textContent).toContain('Picked')
    expect(
      screen.getByRole('button', { name: /Mistsplitter/ }).textContent
    ).toContain('+10.5%')
    // (only the row picked and the one before it are drawn again)
    expect(label.mock.calls.map(([o]) => o.weapon.key).sort()).toEqual([
      'MistsplitterReforged',
      'TheBlackSword',
    ])
  })

  it('passes on the row clicked, with the handler of the last render', () => {
    const [first, second] = [vi.fn(), vi.fn()]
    const live = createLive<Weapon>('MistsplitterReforged')
    const { rerender } = render(list({ live, onSelect: first }))
    rerender(list({ live, onSelect: second }))
    fireEvent.click(screen.getByRole('button', { name: /Amenoma/ }))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(swords[2])
  })
})
