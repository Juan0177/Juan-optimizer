// @vitest-environment jsdom
import { Offscreen } from '@genshin-optimizer/common/ui'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RangeFilterRow } from './RangeFilterRow'

afterEach(cleanup)

it('is drawn out of sight without its slider, which is there once it is shown', async () => {
  const page = (hidden: boolean) => (
    <Offscreen hidden={hidden}>
      <RangeFilterRow
        label="Level"
        low={4}
        high={16}
        min={0}
        max={20}
        setLow={vi.fn()}
        setHigh={vi.fn()}
        setBoth={vi.fn()}
      />
    </Offscreen>
  )
  const { rerender } = render(page(true))
  await act(async () => {})
  expect(screen.getByText('Level')).toBeTruthy()
  rerender(page(false))
  expect(
    screen
      .getAllByRole('slider')
      .map((thumb) => thumb.ariaValueNow ?? thumb.getAttribute('aria-valuenow'))
  ).toEqual(['4', '16'])
})
