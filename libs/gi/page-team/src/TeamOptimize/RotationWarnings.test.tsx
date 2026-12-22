// @vitest-environment jsdom
import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RotationWarnings } from './RotationWarnings'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // (Juan-optimizer: simText passes its English text as defaultValue with the values to put in)
  useTranslation: () => ({
    t: (
      _: string,
      fallback: string | ({ defaultValue: string } & Record<string, string>)
    ) =>
      typeof fallback === 'string'
        ? fallback
        : fallback.defaultValue.replace(
            /\{\{(\w+)\}\}/g,
            (_m, k: string) => fallback[k]
          ),
    i18n: { language: 'en' },
  }),
}))
afterEach(cleanup)

const members: CharacterKey[] = ['Keqing', 'Bennett', 'Diluc']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
function played(text: string, opener: string) {
  const rotation = parseRotation(text, names, true)
  if (opener) rotation.opener = parseRotation(opener, names, true).steps
  return simulateRotation({
    rotation,
    members,
    constellations: {},
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    // (counted from the start, its first rotation too)
    repeats: 1,
    keep: 'all',
  })
}

/** The warnings of what is typed, replayed as it changes */
function Writer({
  start,
  first = '',
  openerHere = true,
  disabled,
}: {
  start: string
  first?: string
  openerHere?: boolean
  disabled?: boolean
}) {
  const [text, setText] = useState(start)
  const [opener, setOpener] = useState(first)
  const sim = played(text, opener)
  return (
    <>
      <output aria-label="loop">{text}</output>
      <output aria-label="opener">{opener}</output>
      <RotationWarnings
        warnings={[...new Set(sim.warnings)]}
        unledCharges={sim.unledCharges}
        loop={{ text, setText }}
        opener={openerHere ? { text: opener, setText: setOpener } : undefined}
        disabled={disabled}
      />
    </>
  )
}
const loop = () => screen.getByLabelText('loop').textContent
const opener = () => screen.getByLabelText('opener').textContent
const buttons = () => screen.queryAllByRole('button', { name: 'Write N1 CA' })

describe('a rotation’s warnings', () => {
  it('writes the Normal Attack every Charged Attack of the member needs, in one click', () => {
    render(<Writer start="Keqing E CA CA -> Diluc CA -> Bennett E" />)
    expect(buttons()).toHaveLength(1)
    fireEvent.click(buttons()[0])
    expect(loop()).toBe('Keqing E N1 CA N1 CA -> Diluc CA -> Bennett E')
    expect(screen.queryByText(/Charged Attack/)).toBeNull()
  })

  it('leaves the other member’s for its own line', () => {
    render(<Writer start="Keqing CA -> Bennett CA" />)
    expect(buttons()).toHaveLength(2)
    fireEvent.click(buttons()[0])
    expect(loop()).toBe('Keqing N1 CA -> Bennett CA')
    expect(buttons()).toHaveLength(1)
  })

  it('in the first rotation’s text too, where it can be changed', () => {
    render(<Writer start="Keqing CA" first="Bennett E -> Keqing E CA" />)
    fireEvent.click(buttons()[0])
    expect(loop()).toBe('Keqing N1 CA')
    expect(opener()).toBe('Bennett E -> Keqing E N1 CA')
    cleanup()
    render(
      <Writer
        start="Keqing N1 CA"
        first="Bennett E -> Keqing E CA"
        openerHere={false}
      />
    )
    expect(screen.queryByText(/Charged Attack/)).toBeTruthy()
    expect(buttons()).toHaveLength(0)
  })

  it('waits for the text’s own play, and has no button for another warning', () => {
    render(<Writer start="Keqing CA" disabled />)
    expect(buttons()[0]).toHaveProperty('disabled', true)
    cleanup()
    render(
      <RotationWarnings
        warnings={['Unknown word']}
        loop={{ text: 'Keqing X', setText: vi.fn() }}
      />
    )
    expect(screen.getByText('Unknown word')).toBeTruthy()
    expect(buttons()).toHaveLength(0)
  })
})
