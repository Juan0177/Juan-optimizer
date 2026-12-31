import { render, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { ChangeTip, SensitivityCell } from './TeamSensitivity'

describe('the figures behind a cell of What raises team damage', () => {
  const told = async (props: Partial<ComponentProps<typeof ChangeTip>>) => {
    const { container } = render(
      <ChangeTip value={0} total={1000} rotationTime={1} {...props} />
    )
    // (the texts load on the first render)
    await waitFor(() => expect(container.textContent).toContain('→'))
    return container.textContent
  }

  it('are the DPS there is and would be, and a difference that adds up', async () => {
    expect(
      await told({ value: 0.0116, total: 7_535_875, rotationTime: 22.2 })
    ).toBe('Team DPS339,454 → 343,391+3,937')
  })

  it('tell what a loss takes', async () => {
    expect(await told({ value: -0.03 })).toBe('Team DPS1,000 → 970−30')
  })

  it('leave out a difference too small to show', async () => {
    expect(await told({ value: 0.0004 })).toBe('Team DPS1,000 → 1,000')
  })

  it('are of a whole rotation where its length is not known', async () => {
    expect(await told({ value: 0.1, rotationTime: undefined })).toBe(
      'Rotation damage1,000 → 1,100+100'
    )
  })

  it('are what the last level of a talent brought', async () => {
    expect(
      await told({ value: null, last: 0.025, level: 10, total: 1025 })
    ).toBe(
      'At its highest: what level 10 adds over level 9Team DPS1,000 → 1,025+25'
    )
  })

  it.each([
    [{ value: 0.01 }, true],
    [{ value: -0.01 }, true],
    [{ value: null, last: 0.02, level: 10 }, true],
    [{ value: null }, false],
    [{ value: 0 }, false],
    [{ value: 0, current: true }, false],
    [{ value: undefined }, false],
  ])('are there only where something changes: %o', (props, hasTip) => {
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <SensitivityCell
              change="Danica|sub:atk_"
              max={0.02}
              highlight={false}
              {...props}
            />
          </tr>
        </tbody>
      </table>
    )
    expect(!!container.querySelector('[data-change="Danica|sub:atk_"]')).toBe(
      hasTip
    )
  })
})
