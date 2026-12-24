// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useGearTip } from './useGearTip'

vi.mock('../weapon/WeaponDetails', () => ({
  WeaponDetails: ({ weapon }: { weapon: { key: string } }) => <>{weapon.key}</>,
}))
vi.mock('../artifact/ArtifactTooltip', () => ({ ArtifactDetails: () => null }))
vi.mock('../artifact/ArtifactSetTooltip', () => ({
  ArtifactSetTooltipContent: (set: { setKey: string; numInSet: number }) => (
    <>{`${set.numInSet} of ${set.setKey}`}</>
  ),
}))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const move = (type: string, on: Element, pointerType = 'mouse') =>
  fireEvent(
    on,
    Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType })
  )
const tip = () => screen.queryByRole('tooltip')?.textContent

function renderCard() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const weapon = database.weapons.new({
    key: 'JadeVista',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: '',
    lock: false,
  })
  function Card() {
    const { on, element } = useGearTip()
    return (
      <div {...on}>
        <img alt="weapon" data-tip-weapon={weapon} />
        <b data-tip-set="NoblesseOblige:4">Noblesse Oblige</b>
        <p>Level 90</p>
        {element}
      </div>
    )
  }
  render(
    <DatabaseContext.Provider
      value={{ database, databases: [database], setDatabase: vi.fn() }}
    >
      <Card />
    </DatabaseContext.Provider>
  )
  return {
    weapon: screen.getByAltText('weapon'),
    set: screen.getByText('Noblesse Oblige'),
    beside: screen.getByText('Level 90'),
  }
}

it('tells about what the pointer rests on, and at once about the next', () => {
  const { weapon, set, beside } = renderCard()
  move('pointerover', weapon)
  wait(80)
  expect(tip()).toBeUndefined()
  wait(60)
  expect(tip()).toBe('JadeVista')
  move('pointerover', set)
  wait(0)
  expect(tip()).toBe('4 of NoblesseOblige')
  move('pointerover', beside)
  wait(500)
  expect(tip()).toBeUndefined()
})

it('says nothing to a pointer passing by, a touch or a press', () => {
  const { weapon, beside } = renderCard()
  move('pointerover', weapon)
  wait(60)
  move('pointerover', beside)
  wait(500)
  expect(tip()).toBeUndefined()
  move('pointerover', weapon, 'touch')
  wait(500)
  expect(tip()).toBeUndefined()
  move('pointerover', weapon)
  move('pointerdown', weapon)
  wait(500)
  expect(tip()).toBeUndefined()
})
