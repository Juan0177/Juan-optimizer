// juanlab: find the best teams, tests of the Energy Recharge figures
import { expect, it } from 'vitest'
import { energyFigures } from './energyText'

it('shows whole percents, a shortfall with one decimal that never hides it', () => {
  expect(energyFigures({ value: 201.4, minimum: 180 })).toEqual({
    value: '201',
    needed: '180',
  })
  expect(energyFigures({ value: 164.2, minimum: 180 })).toEqual({
    value: '164.2',
    needed: '180.0',
  })
  expect(energyFigures({ value: 179.98, minimum: 180 }, 'it')).toEqual({
    value: '179,9',
    needed: '180,0',
  })
  // (a sum's noise adds nothing)
  expect(energyFigures({ value: 170, minimum: 180.1 + 0.2 }).needed).toBe(
    '180.3'
  )
})
