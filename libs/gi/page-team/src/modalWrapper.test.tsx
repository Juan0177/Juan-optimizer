import { ModalWrapper } from '@genshin-optimizer/common/ui'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('ModalWrapper', () => {
  it('rises in its content, not the container it focuses: a dialog taller than the screen opens at its top', () => {
    render(
      <ModalWrapper open>
        <div data-testid="card">tall</div>
      </ModalWrapper>
    )
    const dialog = screen.getByRole('dialog')
    expect(document.activeElement).toBe(dialog)
    expect(getComputedStyle(dialog).animation).not.toMatch(/modalWrapperIn/)
    expect(getComputedStyle(screen.getByTestId('card')).animation).toMatch(
      /modalWrapperIn/
    )
  })
})
